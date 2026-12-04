// src/services/badge.service.js
const { Badge, User, Game } = require("../models");
const notifService = require("./notification.service");

/**
 * Award milestone badges. Badges are matched by their `condition` key
 * (seed script creates them). Safe to call after every completed game.
 */
exports.evaluate = async (userId) => {
  const [wins, bigWin, user] = await Promise.all([
    Game.countDocuments({ winner: userId, status: "COMPLETED" }),
    Game.exists({ winner: userId, status: "COMPLETED", stakeAmount: { $gte: 5000 } }),
    User.findById(userId).select("badges"),
  ]);
  if (!user) return;

  const earned = [];
  if (wins >= 1) earned.push("FIRST_WIN");
  if (wins >= 10) earned.push("WIN_10");
  if (wins >= 50) earned.push("WIN_50");
  if (wins >= 100) earned.push("WIN_100");
  if (bigWin) earned.push("HIGH_ROLLER");
  if (!earned.length) return;

  const badges = await Badge.find({ condition: { $in: earned } });
  const owned = new Set(user.badges.map(String));
  const fresh = badges.filter((b) => !owned.has(String(b._id)));
  if (!fresh.length) return;

  await User.findByIdAndUpdate(userId, { $addToSet: { badges: { $each: fresh.map((b) => b._id) } } });
  for (const b of fresh) {
    await notifService.send(userId, {
      type: "BADGE",
      title: "Badge unlocked 🏅",
      body: `You earned “${b.name}” — ${b.description}`,
      data: { badgeId: b._id },
    });
  }
};
