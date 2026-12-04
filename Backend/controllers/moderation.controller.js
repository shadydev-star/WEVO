// src/controllers/moderation.controller.js
const { Game, Report, Post, User, AuditLog } = require("../models");
const AppError = require("../utils/AppError");
const coinService = require("../services/coin.service");
const notifService = require("../services/notification.service");
const badgeService = require("../services/badge.service");
const { systemMessage } = require("./game.controller");
const { audit } = require("../utils/audit");

// POST /api/moderation/decide  { gameId, winnerId?, decision, note? }
// winnerId present → winner gets the pot. Omitted → draw/void: both stakes refunded.
exports.decide = async (req, res, next) => {
  try {
    const { gameId, winnerId, decision, note } = req.body;
    if (!gameId || !decision) throw new AppError("gameId and decision are required.", 400);

    const game = await Game.findById(gameId).populate("player1", "username").populate("player2", "username");
    if (!game) throw new AppError("Game not found.", 404);
    if (!["AWAITING_VERIFICATION", "DISPUTED"].includes(game.status)) {
      throw new AppError("Game is not pending a moderation decision.", 400);
    }

    const p1 = game.player1._id.toString();
    const p2 = game.player2?._id.toString();
    if (winnerId && winnerId !== p1 && winnerId !== p2) throw new AppError("Winner must be one of the game's players.", 400);
    if ([p1, p2].includes(req.user._id.toString())) throw new AppError("You cannot moderate your own match.", 403);

    let payout = null;
    if (game.stakeAmount > 0) {
      if (winnerId) payout = await coinService.settleStake(game._id, winnerId);
      else await coinService.refundStake(game._id);
    }

    game.status = "COMPLETED";
    game.winner = winnerId || null;
    game.result = decision;
    game.completedAt = new Date();
    await game.save();

    if (winnerId) {
      const prize = payout?.prize || 0;
      await Post.create({
        user: winnerId,
        content: `Won a ${game.gameType.replace(/_/g, " ")} match${prize > 0 ? ` and earned ${prize} coins` : ""}! 🏆`,
        game: game._id,
      });
    }

    const loserId = winnerId ? (winnerId === p1 ? p2 : p1) : null;
    const notes = [];
    if (winnerId) {
      notes.push(notifService.send(winnerId, {
        type: "GAME_RESULT", title: "You won! 🏆",
        body: `A moderator confirmed your ${game.gameType.replace(/_/g, " ")} win.${payout ? ` +${payout.prize} coins added.` : ""}`,
        data: { gameId },
      }));
      notes.push(notifService.send(loserId, {
        type: "GAME_RESULT", title: "Match result declared",
        body: `A moderator declared the result of your ${game.gameType.replace(/_/g, " ")} match.`, data: { gameId },
      }));
    } else {
      for (const id of [p1, p2]) notes.push(notifService.send(id, {
        type: "GAME_RESULT", title: "Match voided",
        body: `The match ended without a winner.${game.stakeAmount ? " Your stake was refunded." : ""}`, data: { gameId },
      }));
    }
    await Promise.all(notes);

    await systemMessage(game._id, req.user._id, winnerId
      ? `Moderator decision: ${winnerId === p1 ? game.player1.username : game.player2.username} wins.${note ? ` Note: ${note}` : ""}`
      : `Moderator decision: no winner — stakes refunded.${note ? ` Note: ${note}` : ""}`);
    notifService.emit(`game:${game._id}`, "game:update", game.toJSON());

    await Report.updateMany({ game: game._id, status: { $in: ["OPEN", "UNDER_REVIEW"] } },
      { status: "RESOLVED", moderator: req.user._id, decision, decisionNote: note || null, resolvedAt: new Date() });
    await audit(req.user._id, "GAME_DECISION", { target: game._id, targetType: "Game", meta: { winnerId: winnerId || null, decision, note: note || null, payout } });
    if (winnerId) badgeService.evaluate(winnerId).catch(() => {});

    const out = await Game.findById(game._id).populate("player1 player2 winner", "username photoUrl");
    res.status(200).json({ status: "success", data: { game: out } });
  } catch (err) { next(err); }
};

// POST /api/moderation/report  { reportedId, gameId?, reason }
exports.createReport = async (req, res, next) => {
  try {
    const { reportedId, gameId, reason } = req.body;
    if (!reportedId || !reason) throw new AppError("reportedId and reason are required.", 400);
    if (reportedId === req.user._id.toString()) throw new AppError("You cannot report yourself.", 400);
    if (!(await User.exists({ _id: reportedId }))) throw new AppError("Reported user not found.", 404);

    const report = await Report.create({ reporter: req.user._id, reported: reportedId, game: gameId || null, reason: String(reason).slice(0, 1000) });
    res.status(201).json({ status: "success", data: { report } });
  } catch (err) { next(err); }
};

// GET /api/moderation/reports
exports.getReports = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const filter = req.query.status ? { status: req.query.status } : {};
    const [reports, total] = await Promise.all([
      Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate("reporter", "username photoUrl").populate("reported", "username photoUrl")
        .populate("game", "gameType status stakeAmount"),
      Report.countDocuments(filter),
    ]);
    res.status(200).json({ status: "success", data: { reports, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
  } catch (err) { next(err); }
};

// PATCH /api/moderation/reports/:reportId
exports.resolveReport = async (req, res, next) => {
  try {
    const { status, decision, decisionNote } = req.body;
    if (!["UNDER_REVIEW", "RESOLVED", "DISMISSED"].includes(status)) throw new AppError("Invalid status.", 400);
    const isResolved = ["RESOLVED", "DISMISSED"].includes(status);
    const report = await Report.findByIdAndUpdate(
      req.params.reportId,
      { status, decision: decision || null, decisionNote: decisionNote || null, moderator: req.user._id, resolvedAt: isResolved ? new Date() : null },
      { new: true }
    );
    if (!report) throw new AppError("Report not found.", 404);
    await audit(req.user._id, `REPORT_${status}`, { target: report._id, targetType: "Report", meta: { decision, decisionNote } });
    if (isResolved) {
      await notifService.send(report.reporter, {
        type: "MODERATION", title: "Report reviewed",
        body: status === "RESOLVED" ? "A moderator acted on your report. Thank you." : "A moderator reviewed your report and took no action.",
        data: { reportId: report._id },
      });
    }
    res.status(200).json({ status: "success", data: { report } });
  } catch (err) { next(err); }
};

// GET /api/moderation/pending-games
exports.getPendingGames = async (req, res, next) => {
  try {
    const games = await Game.find({ status: { $in: ["AWAITING_VERIFICATION", "DISPUTED"] } })
      .sort({ updatedAt: 1 })
      .populate("player1", "username photoUrl").populate("player2", "username photoUrl")
      .populate("submittedBy", "username").populate("claimedWinner", "username")
      .populate("server", "name gameType");
    res.status(200).json({ status: "success", data: { games, total: games.length } });
  } catch (err) { next(err); }
};

// GET /api/moderation/stats
exports.getStats = async (req, res, next) => {
  try {
    const [openReports, pendingGames, disputedGames] = await Promise.all([
      Report.countDocuments({ status: "OPEN" }),
      Game.countDocuments({ status: "AWAITING_VERIFICATION" }),
      Game.countDocuments({ status: "DISPUTED" }),
    ]);
    res.status(200).json({ status: "success", data: { openReports, pendingGames, disputedGames } });
  } catch (err) { next(err); }
};

// POST /api/moderation/ban  { userId, banned, reason }   (ADMIN)
exports.setBan = async (req, res, next) => {
  try {
    const { userId, banned = true, reason } = req.body;
    if (!userId) throw new AppError("userId is required.", 400);
    if (userId === req.user._id.toString()) throw new AppError("You cannot ban yourself.", 400);
    const target = await User.findById(userId).select("role");
    if (!target) throw new AppError("User not found.", 404);
    if (target.role === "ADMIN") throw new AppError("Admins cannot be banned.", 403);

    const user = await User.findByIdAndUpdate(
      userId,
      { isBanned: !!banned, banReason: banned ? reason || "Violation of rules" : null, $inc: { tokenVersion: 1 } },
      { new: true }
    );
    await audit(req.user._id, banned ? "USER_BAN" : "USER_UNBAN", { target: user._id, targetType: "User", meta: { reason } });
    res.status(200).json({ status: "success", data: { user } });
  } catch (err) { next(err); }
};

// GET /api/moderation/audit   (ADMIN)
exports.getAudit = async (req, res, next) => {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).populate("actor", "username role");
    res.status(200).json({ status: "success", data: { logs } });
  } catch (err) { next(err); }
};
