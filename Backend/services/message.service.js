// src/services/message.service.js — shared by REST + Socket.io.
const { Message, Conversation, Game, Server } = require("../models");
const AppError = require("../utils/AppError");
const realtime = require("./realtime");
const push = require("./push.service");

const preview = (m) =>
  m.messageType === "SCREENSHOT" ? "📸 Screenshot"
  : m.messageType === "COIN_OFFER" ? `💰 Stake offer: ${m.offer?.amount} coins`
  : (m.content || "").slice(0, 120);

exports.assertConversationMember = async (conversationId, userId, { staff = false } = {}) => {
  const convo = await Conversation.findById(conversationId);
  if (!convo) throw new AppError("Conversation not found.", 404);
  const member = convo.participants.some((p) => String(p) === String(userId));
  if (!member && !staff) throw new AppError("You are not part of this conversation.", 403);
  return convo;
};

exports.assertGameParticipant = async (gameId, userId, { staff = false } = {}) => {
  const game = await Game.findById(gameId);
  if (!game) throw new AppError("Game not found.", 404);
  const ok = [game.player1, game.player2].some((p) => p && String(p) === String(userId));
  if (!ok && !staff) throw new AppError("You are not a participant in this game.", 403);
  return game;
};

exports.assertServerMember = async (serverId, userId) => {
  const server = await Server.findById(serverId).select("members name");
  if (!server) throw new AppError("Server not found.", 404);
  if (!server.members.some((m) => String(m) === String(userId))) throw new AppError("You are not a member of this server.", 403);
  return server;
};

/**
 * Create + persist + broadcast a message. Exactly one of conversationId / gameId / serverId.
 */
exports.create = async ({ senderId, conversationId, gameId, serverId, content, messageType = "TEXT", screenshotUrl, offer, metadata }) => {
  if (messageType === "TEXT" && !String(content || "").trim()) throw new AppError("Message content is required.", 400);

  let convo = null;
  if (conversationId) convo = await exports.assertConversationMember(conversationId, senderId);
  else if (gameId) await exports.assertGameParticipant(gameId, senderId);
  else if (serverId) await exports.assertServerMember(serverId, senderId);
  else throw new AppError("conversationId, gameId or serverId is required.", 400);

  const message = await Message.create({
    sender: senderId, conversation: conversationId || null, game: gameId || null, server: serverId || null,
    content: content ? String(content).trim() : null, messageType, screenshotUrl: screenshotUrl || null,
    offer: offer || undefined, metadata: metadata || null,
  });
  await message.populate("sender", "username photoUrl");

  const room = conversationId ? `conversation:${conversationId}` : gameId ? `game:${gameId}` : `server:${serverId}`;
  realtime.toRoom(room, "message:new", message.toJSON());

  if (convo) {
    convo.lastMessage = { text: preview(message), type: message.messageType, sender: senderId, at: new Date() };
    const mine = convo.reads.find((r) => String(r.user) === String(senderId));
    if (mine) mine.at = new Date(); else convo.reads.push({ user: senderId, at: new Date() });
    await convo.save();
    convo.participants.forEach((p) => realtime.toUser(p, "conversation:update", { conversationId: String(convo._id) }));
    // Background alert for everyone else (coin offers already raise their own notification)
    if (message.messageType !== "COIN_OFFER") {
      const title = message.sender?.username || "New message";
      const body = convo.name ? `${convo.name}: ${preview(message)}` : preview(message);
      convo.participants.filter((p) => String(p) !== String(senderId))
        .forEach((p) => push.sendToUser(p, { title, body, data: { type: "MESSAGE", conversationId: String(convo._id) } }));
    }
  }
  return message;
};

exports.preview = preview;
