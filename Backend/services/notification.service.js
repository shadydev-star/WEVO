// src/services/notification.service.js
const { Notification, User } = require("../models");
const realtime = require("./realtime");
const logger = require("../utils/logger");
const push = require("./push.service");

// Which user preference gates which notification type
const PREF_KEY = {
  MATCH_INVITE: "matchInvites",
  PLAYER_READY: "playerReady",
  COIN_RECEIVED: "coinAlerts",
  COMMENT: "social",
  LIKE: "social",
  FOLLOW: "social",
  SHARE: "social",
  SERVER_EVENT: "serverEvents",
  GAME_RESULT: "results",
};

// kept for backwards compatibility with sockets/index.js
exports.setIO = (io) => realtime.setIO(io);

/**
 * Persist a notification and push it to the user's socket room.
 * Respects the user's notification preferences (MODERATION/SYSTEM always go through).
 */
exports.send = async (userId, { type, title, body, data = {} }) => {
  try {
    const key = PREF_KEY[type];
    if (key) {
      const u = await User.findById(userId).select("settings.notifications blocked");
      if (!u) return null;
      if (u.settings?.notifications?.[key] === false) return null;
      if (data.fromUserId && u.blocked?.some((b) => String(b) === String(data.fromUserId))) return null;
    }
    const notification = await Notification.create({ user: userId, type, title, body, data });
    realtime.toUser(userId, "notification", notification.toJSON());
    push.sendToUser(userId, { title, body, data: { ...data, type, notificationId: String(notification._id) } });
    return notification;
  } catch (err) {
    logger.error(`Notification send failed for user ${userId}: ${err.message}`);
    return null;
  }
};

exports.sendMany = (userIds, payload) => Promise.all(userIds.map((id) => exports.send(id, payload)));
