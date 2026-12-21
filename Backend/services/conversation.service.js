// src/services/conversation.service.js
const { Game, Server } = require("../models");
const notifService = require("./notification.service");

/** Human-readable preview for a message. Single source of truth. */
const previewOf = (m) => {
  if (!m) return null;
  if (m.messageType === "SCREENSHOT") return "📸 Result screenshot";
  if (m.messageType === "COIN_OFFER") {
    let amount = m.metadata?.amount;
    if (amount == null) {
      try { amount = JSON.parse(m.content).amount; } catch { amount = "?"; }
    }
    return `💰 Stake offer: ${amount} coins`;
  }
  return m.content;
};

/**
 * Push a lightweight conversation preview update to the relevant user rooms.
 * kind: "game" | "server"
 * If `message` is null, only `extra` fields (status/stakeAmount) are sent —
 * the client keeps its existing preview.
 */
const broadcastConversationUpdate = async (kind, id, message, extra = {}) => {
  const payload = {
    kind,
    id: String(id),
    ...(message ? {
      lastMessage: previewOf(message),
      lastAt: message.createdAt,
      senderId: message.sender?._id || message.sender || null,
    } : {}),
    ...extra,
  };
  try {
    if (kind === "game") {
      const g = await Game.findById(id).select("player1 player2");
      for (const uid of [g?.player1, g?.player2].filter(Boolean)) {
        notifService.emit(`user:${uid}`, "conversation:update", payload);
      }
    } else {
      const s = await Server.findById(id).select("members");
      for (const uid of s?.members || []) {
        notifService.emit(`user:${uid}`, "conversation:update", payload);
      }
    }
  } catch {
    /* non-critical: ChatScreen will refresh on next load */
  }
};

/** Tell clients to refetch a conversation (e.g. after deleting the last message). */
const broadcastConversationRefetch = async (kind, id) => {
  const payload = { kind, id: String(id), refetch: true };
  try {
    if (kind === "game") {
      const g = await Game.findById(id).select("player1 player2");
      for (const uid of [g?.player1, g?.player2].filter(Boolean)) {
        notifService.emit(`user:${uid}`, "conversation:update", payload);
      }
    } else {
      const s = await Server.findById(id).select("members");
      for (const uid of s?.members || []) {
        notifService.emit(`user:${uid}`, "conversation:update", payload);
      }
    }
  } catch { /* non-critical */ }
};

module.exports = { previewOf, broadcastConversationUpdate, broadcastConversationRefetch };