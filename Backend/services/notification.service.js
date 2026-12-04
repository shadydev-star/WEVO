// src/services/notification.service.js
const { Notification, User } = require("../models");
const logger = require("../utils/logger");

let _io = null;
exports.setIO = (io) => { _io = io; };

/** Emit an arbitrary socket event to a room (no-op before sockets boot). */
exports.emit = (room, event, payload) => {
  if (_io) _io.to(room).emit(event, payload);
};

// Which user preference gates which notification type
const PREF_BY_TYPE = {
  MATCH_INVITE: "matchInvites",
  PLAYER_READY: "matchInvites",
  COIN_RECEIVED: "coinAlerts",
  COMMENT: "social",
  LIKE: "social",
  FOLLOW: "social",
  SERVER_EVENT: "serverEvents",
  GAME_RESULT: "winner",
  BADGE: "winner",
  // MODERATION is always delivered
};

/**
 * Persist a notification in MongoDB and push it to the user's socket room.
 * Respects the recipient's notification preferences.
 */
exports.send = async (userId, { type, title, body, data = {} }) => {
  try {
    const pref = PREF_BY_TYPE[type];
    if (pref) {
      const u = await User.findById(userId).select("settings.notifications");
      if (u && u.settings?.notifications?.[pref] === false) return null;
    }

    const notification = await Notification.create({ user: userId, type, title, body, data });
    if (_io) {
      _io.to(`user:${userId}`).emit("notification", notification.toJSON());
    }
    return notification;
  } catch (err) {
    logger.error(`Notification send failed for user ${userId}: ${err.message}`);
    return null;
  }
};
