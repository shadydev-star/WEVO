// src/models/Ad.js — coin-funded game advertisements / sponsored games
const mongoose = require("mongoose");

const adSchema = new mongoose.Schema(
  {
    user:        { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title:       { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: null, maxlength: 300 },
    gameType:    { type: String, required: true },
    stakeAmount: { type: Number, default: 0, min: 0 },
    server:      { type: mongoose.Schema.Types.ObjectId, ref: "Server", default: null },
    sponsored:   { type: Boolean, default: false },   // premium placement
    cost:        { type: Number, required: true, min: 0 },
    expiresAt:   { type: Date, required: true },
    impressions: { type: Number, default: 0 },
    clicks:      { type: Number, default: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true, transform(doc, ret) { ret.id = ret._id; delete ret._id; delete ret.__v; } } }
);

adSchema.index({ expiresAt: 1, sponsored: -1, createdAt: -1 });

module.exports = mongoose.model("Ad", adSchema);
