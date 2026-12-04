// src/services/security.service.js — transaction PIN verification with lockout
const bcrypt = require("bcryptjs");
const { User } = require("../models");
const AppError = require("../utils/AppError");

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/** Throws unless the user has no PIN set, or the supplied PIN is correct. */
exports.requirePin = async (userId, pin) => {
  const user = await User.findById(userId).select("+pin +pinFailCount +pinLockedUntil");
  if (!user || !user.pin) return; // no PIN configured → nothing to verify

  if (user.pinLockedUntil && user.pinLockedUntil > new Date()) {
    throw new AppError("Too many wrong PIN attempts. Try again in a few minutes.", 429);
  }
  if (!pin) throw new AppError("Transaction PIN required.", 403);

  const ok = await bcrypt.compare(String(pin), user.pin);
  if (!ok) {
    user.pinFailCount = (user.pinFailCount || 0) + 1;
    if (user.pinFailCount >= MAX_FAILS) {
      user.pinLockedUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
      user.pinFailCount = 0;
    }
    await user.save();
    throw new AppError("Incorrect PIN.", 403);
  }
  if (user.pinFailCount) {
    user.pinFailCount = 0;
    user.pinLockedUntil = null;
    await user.save();
  }
};
