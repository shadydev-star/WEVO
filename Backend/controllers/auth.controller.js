// src/controllers/auth.controller.js
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");
const AppError = require("../utils/AppError");
const totp = require("../utils/totp");
const { sendMail } = require("../utils/mailer");

const signTokens = (user) => {
  const payload = { userId: user._id, tv: user.tokenVersion || 0 };
  return {
    accessToken: jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "15m" }),
    refreshToken: jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: "7d" }),
  };
};

const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const RESET_TTL_MIN = 15;
const hashCode = (code) => crypto.createHash("sha256").update(String(code)).digest("hex");

const ok = (res, status, user, extra = {}) =>
  res.status(status).json({ success: true, status: "success", user, ...extra });

// POST /api/auth/register  { username, email, password }
exports.register = async (req, res, next) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) throw new AppError("username, email and password are required", 400);
    if (!USERNAME_RE.test(username)) throw new AppError("Username must be 3–30 letters, numbers or underscores", 400);
    if (!EMAIL_RE.test(email)) throw new AppError("Enter a valid email address", 400);
    if (password.length < 8) throw new AppError("Password must be at least 8 characters", 400);

    const existing = await User.findOne({ $or: [{ email: email.toLowerCase() }, { username }] });
    if (existing) throw new AppError("Username or email is already taken", 409);

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, email, passwordHash });

    ok(res, 201, user, signTokens(user));
  } catch (err) { next(err); }
};

// POST /api/auth/login  { email | identifier, password, otp? }
exports.login = async (req, res, next) => {
  try {
    const identifier = req.body.identifier || req.body.email;
    const { password, otp } = req.body;
    if (!identifier || !password) throw new AppError("email and password are required", 400);

    const user = await User.findByCredentials(identifier, password);
    if (!user) throw new AppError("Invalid email or password", 401);
    if (user.isBanned) throw new AppError(`Account suspended${user.banReason ? `: ${user.banReason}` : ""}`, 403);

    if (user.twoFAEnabled) {
      if (!otp) return res.status(200).json({ success: true, status: "2fa_required", requires2FA: true });
      if (!totp.verify(user.twoFASecret, otp)) throw new AppError("Invalid authentication code", 401);
    }

    user.lastSeenAt = new Date();
    await user.save();
    const fresh = await User.findById(user._id);
    ok(res, 200, fresh, signTokens(user));
  } catch (err) { next(err); }
};

// POST /api/auth/refresh  { refreshToken }
exports.refresh = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) throw new AppError("refreshToken is required", 400);

    let payload;
    try { payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET); }
    catch { throw new AppError("Invalid or expired refresh token", 401); }

    const user = await User.findById(payload.userId).select("_id tokenVersion isBanned");
    if (!user) throw new AppError("User not found", 401);
    if ((payload.tv || 0) !== (user.tokenVersion || 0)) throw new AppError("Session expired", 401);
    if (user.isBanned) throw new AppError("Account suspended", 403);

    res.json({ success: true, status: "success", ...signTokens(user) });
  } catch (err) { next(err); }
};

// GET /api/auth/me
exports.me = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+pin").populate("badges");
    ok(res, 200, user);
  } catch (err) { next(err); }
};

// POST /api/auth/logout  — revokes every refresh token for this account
exports.logout = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
    res.json({ success: true, status: "success", message: "Logged out" });
  } catch (err) { next(err); }
};

// POST /api/auth/change-password  { currentPassword, newPassword }
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) throw new AppError("currentPassword and newPassword are required", 400);
    if (newPassword.length < 8) throw new AppError("New password must be at least 8 characters", 400);

    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!(await user.comparePassword(currentPassword))) throw new AppError("Current password is incorrect", 400);

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // sign out other devices
    await user.save();

    res.json({ success: true, status: "success", message: "Password updated", ...signTokens(user) });
  } catch (err) { next(err); }
};

// POST /api/auth/pin  { password, pin }  (pin = null/"" removes it)
exports.setPin = async (req, res, next) => {
  try {
    const { password, pin } = req.body;
    if (!password) throw new AppError("Password is required", 400);
    const user = await User.findById(req.user._id).select("+passwordHash +pin");
    if (!(await user.comparePassword(password))) throw new AppError("Password is incorrect", 400);

    if (!pin) {
      user.pin = null;
    } else {
      if (!/^\d{4,6}$/.test(String(pin))) throw new AppError("PIN must be 4–6 digits", 400);
      user.pin = await bcrypt.hash(String(pin), 10);
    }
    await user.save();
    res.json({ success: true, status: "success", hasPin: Boolean(user.pin) });
  } catch (err) { next(err); }
};

// POST /api/auth/2fa/setup  → { secret, otpauthUrl }
exports.setup2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+twoFASecret email");
    if (user.twoFAEnabled) throw new AppError("Two-factor authentication is already enabled", 400);
    user.twoFASecret = totp.generateSecret();
    await user.save();
    res.json({
      success: true, status: "success",
      secret: user.twoFASecret,
      otpauthUrl: totp.otpauthUrl(user.twoFASecret, user.email),
    });
  } catch (err) { next(err); }
};

// POST /api/auth/2fa/enable  { otp }
exports.enable2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+twoFASecret");
    if (!user.twoFASecret) throw new AppError("Run 2FA setup first", 400);
    if (!totp.verify(user.twoFASecret, req.body.otp)) throw new AppError("Invalid authentication code", 400);
    user.twoFAEnabled = true;
    await user.save();
    res.json({ success: true, status: "success", twoFAEnabled: true });
  } catch (err) { next(err); }
};

// POST /api/auth/2fa/disable  { password, otp }
exports.disable2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+passwordHash +twoFASecret");
    if (!(await user.comparePassword(req.body.password || ""))) throw new AppError("Password is incorrect", 400);
    if (!totp.verify(user.twoFASecret, req.body.otp)) throw new AppError("Invalid authentication code", 400);
    user.twoFAEnabled = false;
    user.twoFASecret = null;
    await user.save();
    res.json({ success: true, status: "success", twoFAEnabled: false });
  } catch (err) { next(err); }
};

// POST /api/auth/forgot-password  { email }
exports.forgotPassword = async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!email) throw new AppError("Email is required", 400);

    const user = await User.findOne({ email });
    // Always respond success — don't reveal whether the email exists.
    if (user) {
      const code = String(Math.floor(100000 + Math.random() * 900000)); // 6 digits
      user.resetCodeHash = hashCode(code);
      user.resetCodeExpires = new Date(Date.now() + RESET_TTL_MIN * 60000);
      await user.save();

      await sendMail({
        to: email,
        subject: "Your WEVO password reset code",
        text: `Your WEVO reset code is ${code}. It expires in ${RESET_TTL_MIN} minutes.\n\nIf you didn't request this, ignore this email.`,
        html: `<p>Your WEVO reset code is <b style="font-size:20px;letter-spacing:2px">${code}</b>.</p><p>It expires in ${RESET_TTL_MIN} minutes.</p><p>If you didn't request this, ignore this email.</p>`,
      });

      if (process.env.NODE_ENV !== "production") {
        console.log(`[auth] forgot-password code for ${email}: ${code}`);
      }
    }

    res.json({ success: true, status: "success", message: "If that email exists, a reset code was sent." });
  } catch (err) { next(err); }
};

// POST /api/auth/reset-password  { email, code, newPassword }
exports.resetPassword = async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const { code, newPassword } = req.body;
    if (!email || !code || !newPassword) throw new AppError("email, code and newPassword are required", 400);
    if (newPassword.length < 8) throw new AppError("New password must be at least 8 characters", 400);

    const user = await User.findOne({ email }).select("+resetCodeHash +resetCodeExpires +passwordHash");
    if (!user || !user.resetCodeHash || !user.resetCodeExpires || user.resetCodeExpires < new Date()) {
      throw new AppError("Invalid or expired reset code", 400);
    }
    if (hashCode(code) !== user.resetCodeHash) throw new AppError("Invalid or expired reset code", 400);

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.resetCodeHash = null;
    user.resetCodeExpires = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // sign out all devices
    await user.save();

    res.json({ success: true, status: "success", message: "Password reset. Sign in with your new password." });
  } catch (err) { next(err); }
};