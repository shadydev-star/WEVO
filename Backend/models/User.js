// src/models/User.js
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const settingsSchema = new mongoose.Schema(
  {
    notifications: {
      push:         { type: Boolean, default: true },
      sound:        { type: Boolean, default: true },
      matchInvites: { type: Boolean, default: true },
      coinAlerts:   { type: Boolean, default: true },
      social:       { type: Boolean, default: true },
      serverEvents: { type: Boolean, default: true },
      winner:       { type: Boolean, default: true },
    },
    privacy: {
      showBalance:   { type: Boolean, default: true },
      challengeFrom: { type: String, enum: ["everyone", "followers", "nobody"], default: "everyone" },
    },
    region: { type: String, default: "Africa - West" },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    username:     { type: String, required: true, unique: true, trim: true, minlength: 3, maxlength: 30 },
    email:        { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    photoUrl:     { type: String, default: null },
    bio:          { type: String, default: null, maxlength: 300 },
    coinBalance:  { type: Number, default: 0, min: 0 },
    isPremium:    { type: Boolean, default: false },
    premiumUntil: { type: Date, default: null },
    isVerified:   { type: Boolean, default: false },
    role:         { type: String, enum: ["PLAYER", "MODERATOR", "ADMIN"], default: "PLAYER" },
    pin:          { type: String, default: null, select: false },
    pinFailCount: { type: Number, default: 0, select: false },
    pinLockedUntil: { type: Date, default: null, select: false },
    twoFASecret:  { type: String, default: null, select: false },
    twoFAEnabled: { type: Boolean, default: false },
    resetCodeHash:    { type: String, default: null, select: false },
    resetCodeExpires: { type: Date, default: null, select: false },
    tokenVersion: { type: Number, default: 0 },
    isBanned:     { type: Boolean, default: false },
    banReason:    { type: String, default: null },
    blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    badges:       [{ type: mongoose.Schema.Types.ObjectId, ref: "Badge" }],
    settings:     { type: settingsSchema, default: () => ({}) },
    lastSeenAt:   { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.id = ret._id;
        ret.hasPin = ret.pin !== undefined ? Boolean(ret.pin) : undefined;
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.pin;
        delete ret.pinFailCount;
        delete ret.pinLockedUntil;
        delete ret.twoFASecret;
        delete ret.resetCodeHash;
        delete ret.resetCodeExpires;
        delete ret.tokenVersion;
        return ret;
      },
    },
  }
);

userSchema.methods.comparePassword = async function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.findByCredentials = async function (identifier, password) {
  const id = String(identifier).trim();
  const user = await this.findOne({
    $or: [{ email: id.toLowerCase() }, { username: id }],
  }).select("+passwordHash +twoFASecret");
  if (!user) return null;
  const match = await user.comparePassword(password);
  return match ? user : null;
};

module.exports = mongoose.model("User", userSchema);