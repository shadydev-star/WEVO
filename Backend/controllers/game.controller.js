// src/controllers/game.controller.js
const crypto = require("crypto");
const { Game, User, Server, Message, Report, Follow } = require("../models");
const AppError = require("../utils/AppError");
const coinService = require("../services/coin.service");
const notifService = require("../services/notification.service");
const antiCheat = require("../services/antiCheat.service");
const { broadcastConversationUpdate } = require("../services/conversation.service");
const { uploadBuffer } = require("../utils/cloudinaryUpload");

const GAME_TYPES = ["PUBG_MOBILE", "EIGHT_BALL", "FIFA_PS5", "ONLINE_BROWSER", "OTHER"];
const MAX_STAKE = Number(process.env.MAX_STAKE || 1000000);

const isParticipant = (game, userId) =>
  game.player1.toString() === userId.toString() ||
  (game.player2 && game.player2.toString() === userId.toString());

const otherPlayer = (game, userId) =>
  game.player1.toString() === userId.toString() ? game.player2 : game.player1;

const populateGame = (q) =>
  q.populate("player1", "username photoUrl")
   .populate("player2", "username photoUrl")
   .populate("server", "name gameType")
   .populate("winner", "username photoUrl")
   .populate("submittedBy", "username")
   .populate("claimedWinner", "username");

const send = (res, status, game, extra = {}) =>
  res.status(status).json({ status: "success", data: { game, ...extra } });

/** Post a SYSTEM/COIN_OFFER message into the match chat and push it live. */
const systemMessage = async (gameId, senderId, content, messageType = "SYSTEM", metadata = null) => {
  const msg = await Message.create({ sender: senderId, game: gameId, content, messageType, metadata });
  await msg.populate("sender", "username photoUrl");
  notifService.emit(`game:${gameId}`, "message:new", msg.toJSON());
  const g = await Game.findById(gameId).select("status stakeAmount");
  await broadcastConversationUpdate("game", gameId, msg, {
    status: g?.status,
    stakeAmount: g?.stakeAmount,
  });
  return msg;
};
exports.systemMessage = systemMessage;

const pushUpdate = async (gameId) => {
  const g = await populateGame(Game.findById(gameId));
  notifService.emit(`game:${gameId}`, "game:update", g.toJSON());
  return g;
};

// POST /api/game/start  { serverId?, opponentId?, gameType, stakeAmount? }
exports.startGame = async (req, res, next) => {
  try {
    const { serverId, opponentId, gameType } = req.body;
    const stakeAmount = Number(req.body.stakeAmount || 0);
    if (!gameType || !GAME_TYPES.includes(gameType)) throw new AppError("A valid gameType is required.", 400);
    if (!Number.isInteger(stakeAmount) || stakeAmount < 0 || stakeAmount > MAX_STAKE) {
      throw new AppError(`Stake must be a whole number between 0 and ${MAX_STAKE}.`, 400);
    }

    if (serverId) {
      const server = await Server.findById(serverId).select("members");
      if (!server) throw new AppError("Server not found.", 404);
      if (!server.members.some((m) => m.toString() === req.user._id.toString())) throw new AppError("Join the server first.", 403);
    }

    if (opponentId) {
      if (opponentId === req.user._id.toString()) throw new AppError("You cannot challenge yourself.", 400);
      const opp = await User.findById(opponentId).select("blockedUsers isBanned settings.privacy");
      if (!opp || opp.isBanned) throw new AppError("Opponent not found.", 404);
      if (opp.blockedUsers.some((b) => b.toString() === req.user._id.toString())) {
        throw new AppError("This player is not accepting challenges from you.", 403);
      }
      const pref = opp.settings?.privacy?.challengeFrom || "everyone";
      if (pref === "nobody") throw new AppError("This player is not accepting challenges.", 403);
      if (pref === "followers" && !(await Follow.exists({ follower: opponentId, following: req.user._id }))) {
        throw new AppError("This player only accepts challenges from people they follow.", 403);
      }
    }

    if (stakeAmount > 0) {
      const me = await User.findById(req.user._id).select("coinBalance");
      if (me.coinBalance < stakeAmount) throw new AppError("Insufficient coins for this stake amount.", 400);
    }

    const game = await Game.create({
      server: serverId || null, player1: req.user._id, player2: opponentId || null,
      gameType, stakeAmount, status: "PENDING",
    });

    await systemMessage(game._id, req.user._id, `${req.user.username} opened a ${gameType.replace(/_/g, " ")} match for ${stakeAmount} coins.`);

    // Ensure the new conversation appears in ChatScreen even if the system-message broadcast was the first event.
    await broadcastConversationUpdate("game", game._id, null, {
      status: "PENDING",
      stakeAmount,
      lastAt: new Date().toISOString(),
    });

    if (opponentId) {
      await notifService.send(opponentId, {
        type: "MATCH_INVITE", title: "You've been challenged! 🎮",
        body: `${req.user.username} challenged you to ${gameType.replace(/_/g, " ")} for ${stakeAmount} coins.`,
        data: { gameId: game._id, stakeAmount, from: req.user.username },
      });
    }
    send(res, 201, await populateGame(Game.findById(game._id)));
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/accept
exports.acceptGame = async (req, res, next) => {
  try {
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (game.status !== "PENDING") throw new AppError("This game is no longer pending.", 400);
    if (game.player1.toString() === req.user._id.toString()) throw new AppError("You cannot accept your own challenge.", 400);
    if (game.player2 && game.player2.toString() !== req.user._id.toString()) throw new AppError("This challenge was not sent to you.", 403);

    if (game.stakeAmount > 0) {
      await coinService.escrowStake(game.player1, req.user._id, game.stakeAmount, game._id);
    }

    game.player2 = req.user._id;
    game.status = "IN_PROGRESS";
    game.startedAt = new Date();
    game.pendingOffer = { amount: null, by: null };
    await game.save();

    await systemMessage(game._id, req.user._id, `${req.user.username} accepted. ${game.stakeAmount * 2} coins are locked until a moderator confirms the winner. Good luck!`);
    await broadcastConversationUpdate("game", game._id, null, {
      status: game.status,
      stakeAmount: game.stakeAmount,
      lastAt: new Date().toISOString(),
    });
    await notifService.send(game.player1, {
      type: "MATCH_INVITE", title: "Challenge accepted! 🏁",
      body: `${req.user.username} accepted your challenge. Game on!`, data: { gameId: game._id },
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/decline
exports.declineGame = async (req, res, next) => {
  try {
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (game.status !== "PENDING") throw new AppError("This game is no longer pending.", 400);
    if (!game.player2 || game.player2.toString() !== req.user._id.toString()) throw new AppError("This challenge was not sent to you.", 403);

    game.status = "CANCELLED";
    await game.save();
    await systemMessage(game._id, req.user._id, `${req.user.username} declined the challenge.`);
    await broadcastConversationUpdate("game", game._id, null, {
      status: game.status,
      stakeAmount: game.stakeAmount,
      lastAt: new Date().toISOString(),
    });
    await notifService.send(game.player1, {
      type: "MATCH_INVITE", title: "Challenge declined",
      body: `${req.user.username} declined your challenge.`, data: { gameId: game._id },
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/offer  { amount } — negotiate the stake while PENDING
exports.offerStake = async (req, res, next) => {
  try {
    const amount = Number(req.body.amount);
    if (!Number.isInteger(amount) || amount < 0 || amount > MAX_STAKE) throw new AppError("Enter a valid coin amount.", 400);
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (!isParticipant(game, req.user._id)) throw new AppError("You are not a participant in this game.", 403);
    if (game.status !== "PENDING") throw new AppError("The stake is locked once the match has started.", 400);
    if (!game.player2) throw new AppError("Wait for an opponent before negotiating.", 400);

    const me = await User.findById(req.user._id).select("coinBalance");
    if (me.coinBalance < amount) throw new AppError("You do not have enough coins for that offer.", 400);

    game.pendingOffer = { amount, by: req.user._id };
    await game.save();
    // systemMessage already broadcasts the COIN_OFFER preview (💰 Stake offer: N coins)
    await systemMessage(game._id, req.user._id, JSON.stringify({ amount }), "COIN_OFFER", { amount, status: "PENDING" });
    await notifService.send(otherPlayer(game, req.user._id), {
      type: "MATCH_INVITE", title: "New stake offer 💰",
      body: `${req.user.username} offered ${amount} coins.`, data: { gameId: game._id },
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/offer/respond  { accept: boolean }
exports.respondOffer = async (req, res, next) => {
  try {
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (!isParticipant(game, req.user._id)) throw new AppError("You are not a participant in this game.", 403);
    if (game.status !== "PENDING" || game.pendingOffer?.amount == null) throw new AppError("There is no open offer.", 400);
    if (game.pendingOffer.by.toString() === req.user._id.toString()) throw new AppError("Waiting for your opponent to respond.", 400);

    const accept = req.body.accept === true || req.body.accept === "true";
    const amount = game.pendingOffer.amount;
    if (accept) {
      const me = await User.findById(req.user._id).select("coinBalance");
      if (me.coinBalance < amount) throw new AppError("You do not have enough coins for that stake.", 400);
      game.stakeAmount = amount;
    }
    game.pendingOffer = { amount: null, by: null };
    await game.save();

    await systemMessage(game._id, req.user._id, accept ? `Stake agreed at ${amount} coins each.` : `Offer of ${amount} coins declined.`);
    await broadcastConversationUpdate("game", game._id, null, {
      status: game.status,
      stakeAmount: game.stakeAmount,
      lastAt: new Date().toISOString(),
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// POST /api/game/submit_screenshot  (multipart: screenshot) { gameId, claim: "WIN" | "LOSS" }
exports.submitScreenshot = async (req, res, next) => {
  try {
    const { gameId } = req.body;
    if (!gameId) throw new AppError("gameId is required.", 400);

    const game = await Game.findById(gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (game.status !== "IN_PROGRESS") throw new AppError("Game is not currently in progress.", 400);
    if (!isParticipant(game, req.user._id)) throw new AppError("You are not a participant in this game.", 403);

    // 1. Hash the buffer (memoryStorage) + upload to Cloudinary
    let screenshotUrl = req.body.screenshotUrl || null;
    let hash = null;
    if (req.file) {
      if (!req.file.buffer) throw new AppError("Uploaded file is invalid.", 400);
      hash = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
      screenshotUrl = await uploadBuffer(req.file.buffer, "wevo/results");
    }
    if (!screenshotUrl) throw new AppError("A screenshot file or URL is required.", 400);

    // 2. Update the game
    game.screenshotUrl = screenshotUrl;
    game.screenshotHash = hash;
    game.submittedBy = req.user._id;
    game.claimedWinner = req.body.claim === "LOSS" ? otherPlayer(game, req.user._id) : req.user._id;
    game.status = "AWAITING_VERIFICATION";
    game.flags = await antiCheat.evaluate(game, { screenshotHash: hash, submitterId: req.user._id });
    await game.save();

    // 3. Post the screenshot into the match chat
    const shotMsg = await Message.create({
      sender: req.user._id, game: game._id, messageType: "SCREENSHOT", screenshotUrl,
      content: req.body.claim === "LOSS" ? "Admitted defeat — result screenshot attached." : "Claims the win — result screenshot attached.",
    });
    await shotMsg.populate("sender", "username photoUrl");
    notifService.emit(`game:${game._id}`, "message:new", shotMsg.toJSON());
    await broadcastConversationUpdate("game", game._id, shotMsg, {
      status: game.status,
      stakeAmount: game.stakeAmount,
    });

    // 4. Notify the opponent
    await notifService.send(otherPlayer(game, req.user._id), {
      type: "GAME_RESULT", title: "Result submitted 📸",
      body: `${req.user.username} submitted a result. A moderator will verify it — you can dispute it.`, data: { gameId: game._id },
    });
    send(res, 200, await pushUpdate(game._id), { message: "Screenshot submitted for verification." });
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/dispute  { reason? }
exports.disputeGame = async (req, res, next) => {
  try {
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (game.status !== "AWAITING_VERIFICATION") throw new AppError("Only games awaiting verification can be disputed.", 400);
    if (!isParticipant(game, req.user._id)) throw new AppError("You are not a participant in this game.", 403);

    game.status = "DISPUTED";
    await game.save();
    await Report.create({
      reporter: req.user._id, reported: otherPlayer(game, req.user._id), game: game._id,
      reason: (req.body.reason || "Disputed match result").slice(0, 1000),
    });
    await systemMessage(game._id, req.user._id, `${req.user.username} disputed the result. Moderators have been notified.`);
    await broadcastConversationUpdate("game", game._id, null, {
      status: game.status,
      stakeAmount: game.stakeAmount,
      lastAt: new Date().toISOString(),
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// POST /api/game/:gameId/cancel
exports.cancelGame = async (req, res, next) => {
  try {
    const game = await Game.findById(req.params.gameId);
    if (!game) throw new AppError("Game not found.", 404);

    const isPlayer1 = game.player1.toString() === req.user._id.toString();
    if (!isPlayer1 && req.user.role === "PLAYER") throw new AppError("Only the challenger can cancel a game.", 403);
    if (!["PENDING", "IN_PROGRESS"].includes(game.status)) throw new AppError("This game cannot be cancelled.", 400);

    if (game.status === "IN_PROGRESS") await coinService.refundStake(game._id);
    game.status = "CANCELLED";
    await game.save();

    if (game.player2) {
      await notifService.send(otherPlayer(game, req.user._id), {
        type: "MATCH_INVITE", title: "Match cancelled", body: `${req.user.username} cancelled the match. Stakes were refunded.`, data: { gameId: game._id },
      });
    }
    await systemMessage(game._id, req.user._id, `${req.user.username} cancelled the match.`);
    await broadcastConversationUpdate("game", game._id, null, {
      status: game.status,
      stakeAmount: game.stakeAmount,
      lastAt: new Date().toISOString(),
    });
    send(res, 200, await pushUpdate(game._id));
  } catch (err) { next(err); }
};

// GET /api/game/active — my unfinished matches
exports.getActiveGames = async (req, res, next) => {
  try {
    const games = await populateGame(Game.find({
      $or: [{ player1: req.user._id }, { player2: req.user._id }],
      status: { $in: ["PENDING", "IN_PROGRESS", "AWAITING_VERIFICATION", "DISPUTED"] },
    }).sort({ updatedAt: -1 }).limit(50));
    res.status(200).json({ status: "success", data: { games } });
  } catch (err) { next(err); }
};

// GET /api/game/:gameId
exports.getGame = async (req, res, next) => {
  try {
    const game = await populateGame(Game.findById(req.params.gameId));
    if (!game) throw new AppError("Game not found.", 404);
    const mine = isParticipant({ player1: game.player1._id, player2: game.player2?._id }, req.user._id);
    if (!mine && req.user.role === "PLAYER") throw new AppError("You are not a participant in this game.", 403);
    send(res, 200, game);
  } catch (err) { next(err); }
};

// GET /api/game/history
exports.getGameHistory = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const skip = (page - 1) * limit;
    const { status, gameType } = req.query;
    const filter = {
      $or: [{ player1: req.user._id }, { player2: req.user._id }],
      ...(status && { status }),
      ...(gameType && { gameType }),
    };
    const [games, total] = await Promise.all([
      populateGame(Game.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)),
      Game.countDocuments(filter),
    ]);
    res.status(200).json({ status: "success", data: { games, pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
  } catch (err) { next(err); }
};