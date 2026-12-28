// src/services/antiCheat.service.js
// Lightweight, rule-based suspicious-behaviour checks. Flags are shown to
// moderators in the review queue — they never auto-punish anyone.
const crypto = require("crypto");
const { Game, User } = require("../models");

/** Hash a Buffer (from multer memoryStorage) — no disk I/O needed. */
exports.hashBuffer = (buffer) => {
  if (!buffer) return null;
  return crypto.createHash("sha256").update(buffer).digest("hex");
};

/**
 * @returns {Promise<string[]>} list of flag codes for this game
 */
exports.evaluate = async (game, { screenshotHash, submitterId }) => {
  const flags = [];

  // 1. Same screenshot already used in another match
  if (screenshotHash) {
    const dupe = await Game.exists({ _id: { $ne: game._id }, screenshotHash });
    if (dupe) flags.push("DUPLICATE_SCREENSHOT");
  }

  // 2. The same two players farming each other (win-trading)
  if (game.player2) {
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const pairCount = await Game.countDocuments({
      status: "COMPLETED",
      completedAt: { $gte: since },
      $or: [
        { player1: game.player1, player2: game.player2 },
        { player1: game.player2, player2: game.player1 },
      ],
    });
    if (pairCount >= 4) flags.push("REPEATED_OPPONENT");
  }

  // 3. Very new account with a high stake
  const submitter = await User.findById(submitterId).select("createdAt");
  if (submitter && game.stakeAmount >= 5000 && Date.now() - submitter.createdAt.getTime() < 24 * 3600 * 1000) {
    flags.push("NEW_ACCOUNT_HIGH_STAKE");
  }

  return [...new Set([...(game.flags || []), ...flags])];
};