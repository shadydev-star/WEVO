// Expo push notifications (works for Expo Go and standalone builds). No extra dependency: uses Node's fetch.
const { PushToken } = require("../models");
const logger = require("../utils/logger");

const ENDPOINT = process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send";
const isExpoToken = (t) => /^(Expo|Exponent)PushToken\[.+\]$/.test(t || "");

/** Fire-and-forget: never throws, never blocks the caller. */
exports.sendToUser = async (userId, { title, body, data = {} }) => {
  if (process.env.PUSH_ENABLED === "false") return;
  try {
    const rows = await PushToken.find({ user: userId }).select("token");
    const tokens = rows.map((r) => r.token).filter(isExpoToken);
    if (!tokens.length) return;

    const messages = tokens.map((to) => ({ to, title, body, data, sound: "default", priority: "high", channelId: "default" }));
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const headers = { "Content-Type": "application/json", Accept: "application/json" };
      if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
      const res = await fetch(ENDPOINT, { method: "POST", headers, body: JSON.stringify(chunk), signal: AbortSignal.timeout(10000) });
      const json = await res.json().catch(() => ({}));
      const tickets = Array.isArray(json.data) ? json.data : [];
      // drop tokens Expo says are dead
      const dead = tickets.map((t, idx) => (t?.details?.error === "DeviceNotRegistered" ? chunk[idx].to : null)).filter(Boolean);
      if (dead.length) await PushToken.deleteMany({ token: { $in: dead } });
    }
  } catch (err) {
    logger.warn(`Push send failed for ${userId}: ${err.message}`);
  }
};
