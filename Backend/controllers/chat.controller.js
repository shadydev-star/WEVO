// src/controllers/chat.controller.js
const { Message, Game, Server, ReadReceipt } = require("../models");
const AppError = require("../utils/AppError");
const notifService = require("../services/notification.service");
const { previewOf, broadcastConversationUpdate, broadcastConversationRefetch } = require("../services/conversation.service");
const { fileUrl } = require("../middleware/upload");

const isStaff = (user) => ["MODERATOR", "ADMIN"].includes(user.role);
const isGamePlayer = (game, userId) =>
  game.player1.toString() === userId.toString() ||
  (game.player2 && game.player2.toString() === userId.toString());

const readMap = async (userId, kind, refIds) => {
  if (!refIds.length) return {};
  const rows = await ReadReceipt.find({ user: userId, kind, ref: { $in: refIds } }).select("ref lastReadAt");
  return Object.fromEntries(rows.map((r) => [r.ref.toString(), r.lastReadAt]));
};

// GET /api/chat/conversations — my match chats + my server chats, newest first
exports.getConversations = async (req, res, next) => {
  try {
    const [games, servers] = await Promise.all([
      Game.find({ $or: [{ player1: req.user._id }, { player2: req.user._id }], player2: { $ne: null } })
        .sort({ updatedAt: -1 }).limit(40)
        .populate("player1", "username photoUrl").populate("player2", "username photoUrl"),
      Server.find({ members: req.user._id }).select("name gameType logoUrl members").sort({ updatedAt: -1 }).limit(20),
    ]);

    const gameIds = games.map((g) => g._id);
    const serverIds = servers.map((s) => s._id);
    const [gameLast, serverLast, gameRead, serverRead] = await Promise.all([
      Message.aggregate([{ $match: { game: { $in: gameIds } } }, { $sort: { createdAt: -1 } }, { $group: { _id: "$game", doc: { $first: "$$ROOT" } } }]),
      Message.aggregate([{ $match: { server: { $in: serverIds } } }, { $sort: { createdAt: -1 } }, { $group: { _id: "$server", doc: { $first: "$$ROOT" } } }]),
      readMap(req.user._id, "game", gameIds),
      readMap(req.user._id, "server", serverIds),
    ]);
    const lastBy = (arr) => Object.fromEntries(arr.map((x) => [x._id.toString(), x.doc]));
    const gl = lastBy(gameLast), sl = lastBy(serverLast);

    const unreadFor = async (field, refId, lastReadAt) => {
      const since = lastReadAt || new Date(0);
      return Message.countDocuments({ [field]: refId, createdAt: { $gt: since }, sender: { $ne: req.user._id } });
    };

    const conversations = await Promise.all([
      ...games.map(async (g) => {
        const other = g.player1._id.toString() === req.user._id.toString() ? g.player2 : g.player1;
        const last = gl[g._id.toString()];
        const unread = await unreadFor("game", g._id, gameRead[g._id.toString()]);
        return {
          id: g._id, kind: "game", title: other.username, avatar: other.photoUrl, otherUserId: other._id,
          status: g.status, stakeAmount: g.stakeAmount, gameType: g.gameType,
          lastMessage: previewOf(last), lastAt: last?.createdAt || g.updatedAt,
          unread,
        };
      }),
      ...servers.map(async (s) => {
        const last = sl[s._id.toString()];
        const unread = await unreadFor("server", s._id, serverRead[s._id.toString()]);
        return {
          id: s._id, kind: "server", title: s.name, avatar: s.logoUrl, gameType: s.gameType,
          memberCount: s.members.length, lastMessage: previewOf(last), lastAt: last?.createdAt || s.updatedAt,
          unread,
        };
      }),
    ]);
    conversations.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));

    res.status(200).json({ status: "success", data: { conversations } });
  } catch (err) { next(err); }
};

// GET /api/chat/game/:gameId   (players + moderators as evidence)
exports.getGameMessages = async (req, res, next) => {
  try {
    const { gameId } = req.params;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(200, Number(req.query.limit || 100));
    const skip = (page - 1) * limit;

    const game = await Game.findById(gameId);
    if (!game) throw new AppError("Game not found.", 404);
    if (!isGamePlayer(game, req.user._id) && !isStaff(req.user)) throw new AppError("You are not a participant in this game.", 403);

    const [messages, total] = await Promise.all([
      Message.find({ game: gameId }).sort({ createdAt: 1 }).skip(skip).limit(limit).populate("sender", "username photoUrl"),
      Message.countDocuments({ game: gameId }),
    ]);
    res.status(200).json({ status: "success", data: { messages, pagination: { page, limit, total } } });
  } catch (err) { next(err); }
};

// GET /api/chat/server/:serverId
exports.getServerMessages = async (req, res, next) => {
  try {
    const { serverId } = req.params;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Number(req.query.limit || 50));
    const server = await Server.findById(serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (!server.members.some((m) => m.toString() === req.user._id.toString()) && !isStaff(req.user)) {
      throw new AppError("You are not a member of this server.", 403);
    }
    const [rows, total] = await Promise.all([
      Message.find({ server: serverId }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("sender", "username photoUrl"),
      Message.countDocuments({ server: serverId }),
    ]);
    res.status(200).json({ status: "success", data: { messages: rows.reverse(), pagination: { page, limit, total } } });
  } catch (err) { next(err); }
};

// POST /api/chat/send  (REST; socket message:send is the preferred text path)
exports.sendMessage = async (req, res, next) => {
  try {
    const { gameId, serverId } = req.body;
    const content = (req.body.content || "").trim();
    const messageType = req.file ? "SCREENSHOT" : req.body.messageType === "SCREENSHOT" ? "SCREENSHOT" : "TEXT";
    if (!gameId && !serverId) throw new AppError("gameId or serverId is required.", 400);
    if (!content && !req.file && !req.body.screenshotUrl) throw new AppError("Message content is required.", 400);

    if (gameId) {
      const game = await Game.findById(gameId);
      if (!game) throw new AppError("Game not found.", 404);
      if (!isGamePlayer(game, req.user._id)) throw new AppError("You are not a participant in this game.", 403);
      if (["COMPLETED", "CANCELLED"].includes(game.status)) throw new AppError("This match chat is closed.", 400);
    } else {
      const server = await Server.findById(serverId).select("members");
      if (!server) throw new AppError("Server not found.", 404);
      if (!server.members.some((m) => m.toString() === req.user._id.toString())) throw new AppError("You are not a member of this server.", 403);
    }

    const message = await Message.create({
      sender: req.user._id, game: gameId || null, server: serverId || null,
      content: content || null,
      screenshotUrl: req.file ? fileUrl(req.file) : req.body.screenshotUrl || null,
      messageType,
    });
    await message.populate("sender", "username photoUrl");

    // Room broadcast for people currently inside the chat
    notifService.emit(gameId ? `game:${gameId}` : `server:${serverId}`, "message:new", message.toJSON());

    // Preview update for everyone's ChatScreen (even if not in the room)
    await broadcastConversationUpdate(gameId ? "game" : "server", gameId || serverId, message);

    res.status(201).json({ status: "success", data: { message } });
  } catch (err) { next(err); }
};

// DELETE /api/chat/message/:messageId
exports.deleteMessage = async (req, res, next) => {
  try {
    const message = await Message.findById(req.params.messageId);
    if (!message) throw new AppError("Message not found.", 404);
    if (message.sender.toString() !== req.user._id.toString() && !isStaff(req.user)) {
      throw new AppError("You cannot delete this message.", 403);
    }
    const room = message.game ? `game:${message.game}` : `server:${message.server}`;
    const kind = message.game ? "game" : "server";
    const id = message.game || message.server;

    await message.deleteOne();
    notifService.emit(room, "message:deleted", { id: message._id });

    // The deleted message may have been the conversation preview — tell clients to refetch.
    await broadcastConversationRefetch(kind, id);

    res.status(200).json({ status: "success", data: { message: "Message deleted." } });
  } catch (err) { next(err); }
};

// POST /api/chat/read  { gameId? , serverId? }
exports.markRead = async (req, res, next) => {
  try {
    const { gameId, serverId } = req.body;
    if (!gameId && !serverId) throw new AppError("gameId or serverId is required.", 400);
    const kind = gameId ? "game" : "server";
    const ref = gameId || serverId;
    await ReadReceipt.findOneAndUpdate(
      { user: req.user._id, kind, ref },
      { lastReadAt: new Date() },
      { upsert: true }
    );
    res.status(200).json({ status: "success", data: { ok: true } });
  } catch (err) { next(err); }
};