// src/controllers/settings.controller.js — Settings menu: preferences, security (PIN / 2FA), blocking.
const bcrypt = require("bcryptjs");
const { User, PushToken } = require("../models");
const AppError = require("../utils/AppError");
const totp = require("../utils/totp");
const { ok } = require("../utils/respond");

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj && obj[k] !== undefined).map((k) => [k, obj[k]]));

exports.get = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate("blocked", "username photoUrl");
    ok(res, { settings: user.settings, twoFAEnabled: user.twoFAEnabled, hasPin: !!(await User.findById(user._id).select("+pin")).pin, blocked: user.blocked });
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    const { theme, notifications, privacy, serverPrefs } = req.body;
    const set = {};
    if (theme) {
      if (!["dark", "light", "gold", "system"].includes(theme)) throw new AppError("Invalid theme", 400);
      set["settings.theme"] = theme;
    }
    const groups = {
      notifications: ["matchInvites", "playerReady", "coinAlerts", "social", "serverEvents", "results"],
      serverPrefs: ["autoJoinPublic", "showReadyAlerts"],
    };
    for (const [g, body] of [["notifications", notifications], ["serverPrefs", serverPrefs]]) {
      for (const [k, v] of Object.entries(pick(body, groups[g]))) set[`settings.${g}.${k}`] = !!v;
    }
    if (privacy) {
      const p = pick(privacy, ["profileVisibility", "showCoinBalance", "showGameHistory", "allowChallengesFrom"]);
      if (p.profileVisibility && !["PUBLIC", "FOLLOWERS", "PRIVATE"].includes(p.profileVisibility)) throw new AppError("Invalid visibility", 400);
      if (p.allowChallengesFrom && !["EVERYONE", "FOLLOWING", "NOBODY"].includes(p.allowChallengesFrom)) throw new AppError("Invalid challenge setting", 400);
      for (const [k, v] of Object.entries(p)) set[`settings.privacy.${k}`] = typeof v === "boolean" ? v : String(v);
    }
    await User.updateOne({ _id: req.user._id }, { $set: set }, { runValidators: true });
    const user = await User.findById(req.user._id);
    ok(res, { settings: user.settings });
  } catch (e) { next(e); }
};

// ── PIN ──────────────────────────────────────────────────────────────────────
exports.setPin = async (req, res, next) => {
  try {
    const { pin, currentPin } = req.body;
    if (!/^\d{4,6}$/.test(String(pin || ""))) throw new AppError("PIN must be 4–6 digits", 400);
    const user = await User.findById(req.user._id).select("+pin");
    if (user.pin && !(await bcrypt.compare(String(currentPin || ""), user.pin))) throw new AppError("Current PIN is incorrect", 400);
    user.pin = await bcrypt.hash(String(pin), 10);
    await user.save();
    ok(res, { message: "PIN saved", hasPin: true });
  } catch (e) { next(e); }
};

exports.removePin = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+pin");
    if (!user.pin) throw new AppError("No PIN is set", 400);
    if (!(await bcrypt.compare(String(req.body.pin || ""), user.pin))) throw new AppError("PIN is incorrect", 400);
    user.pin = null;
    await user.save();
    ok(res, { message: "PIN removed", hasPin: false });
  } catch (e) { next(e); }
};

exports.verifyPin = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+pin");
    if (!user.pin) return ok(res, { valid: true, hasPin: false });
    ok(res, { valid: await bcrypt.compare(String(req.body.pin || ""), user.pin), hasPin: true });
  } catch (e) { next(e); }
};

// ── 2FA (TOTP) ───────────────────────────────────────────────────────────────
exports.setup2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+twoFAPending");
    if (user.twoFAEnabled) throw new AppError("Two-factor authentication is already enabled", 400);
    const secret = totp.generateSecret();
    user.twoFAPending = secret;
    await user.save();
    ok(res, { secret, otpauthUrl: totp.otpauthUrl(secret, user.email) });
  } catch (e) { next(e); }
};

exports.enable2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+twoFAPending +twoFASecret");
    if (!user.twoFAPending) throw new AppError("Start setup first", 400);
    if (!totp.verify(user.twoFAPending, req.body.code)) throw new AppError("Invalid code", 400);
    user.twoFASecret = user.twoFAPending;
    user.twoFAPending = null;
    user.twoFAEnabled = true;
    await user.save();
    ok(res, { message: "Two-factor authentication enabled", twoFAEnabled: true });
  } catch (e) { next(e); }
};

exports.disable2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+twoFASecret +passwordHash");
    if (!user.twoFAEnabled) throw new AppError("Two-factor authentication is not enabled", 400);
    if (!totp.verify(user.twoFASecret, req.body.code)) throw new AppError("Invalid code", 400);
    user.twoFASecret = null;
    user.twoFAEnabled = false;
    await user.save();
    ok(res, { message: "Two-factor authentication disabled", twoFAEnabled: false });
  } catch (e) { next(e); }
};

// ── Blocking ─────────────────────────────────────────────────────────────────
exports.block = async (req, res, next) => {
  try {
    if (req.params.userId === String(req.user._id)) throw new AppError("You cannot block yourself", 400);
    const target = await User.findById(req.params.userId).select("_id");
    if (!target) throw new AppError("User not found", 404);
    await User.updateOne({ _id: req.user._id }, { $addToSet: { blocked: target._id } });
    ok(res, { message: "User blocked" });
  } catch (e) { next(e); }
};

exports.unblock = async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $pull: { blocked: req.params.userId } });
    ok(res, { message: "User unblocked" });
  } catch (e) { next(e); }
};

exports.deleteAccount = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!(await user.comparePassword(req.body.password || ""))) throw new AppError("Password is incorrect", 400);
    if (user.coinBalance > 0) throw new AppError("Withdraw your remaining coins before deleting your account", 400);
    user.isBanned = true;           // soft-delete keeps game/transaction history intact
    user.email = `deleted+${user._id}@deleted.local`;
    user.username = `deleted_${String(user._id).slice(-8)}`;
    await user.save();
    await PushToken.deleteMany({ user: user._id });
    ok(res, { message: "Account deleted" });
  } catch (e) { next(e); }
};

// ── Push tokens ──────────────────────────────────────────────────────────────
exports.registerPushToken = async (req, res, next) => {
  try {
    const { token, platform } = req.body || {};
    if (!/^(Expo|Exponent)PushToken\[.+\]$/.test(token || "")) throw new AppError("Invalid push token", 400);
    // a device belongs to whoever is signed in on it right now
    await PushToken.updateOne({ token }, { $set: { user: req.user._id, platform: platform || "unknown" } }, { upsert: true });
    ok(res, { message: "Push token saved" });
  } catch (e) { next(e); }
};

exports.removePushToken = async (req, res, next) => {
  try {
    const { token } = req.body || {};
    if (token) await PushToken.deleteOne({ token, user: req.user._id });
    ok(res, { message: "Push token removed" });
  } catch (e) { next(e); }
};
