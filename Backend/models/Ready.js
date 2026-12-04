// src/models/Ready.js — "Ready to Contest" presence (auto-expires)
const mongoose = require("mongoose");

const readySchema = new mongoose.Schema(
  {
    user:        { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    server:      { type: mongoose.Schema.Types.ObjectId, ref: "Server", default: null },
    gameType:    { type: String, required: true },
    stakeAmount: { type: Number, default: 0, min: 0 },
    expiresAt:   { type: Date, required: true },
  },
  { timestamps: true, toJSON: { virtuals: true, transform(doc, ret) { ret.id = ret._id; delete ret._id; delete ret.__v; } } }
);

readySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("Ready", readySchema);
