// src/models/ReadReceipt.js
const mongoose = require("mongoose");

const readReceiptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["game", "server"], required: true },
    ref:  { type: mongoose.Schema.Types.ObjectId, required: true },
    lastReadAt: { type: Date, default: new Date() },
  },
  { timestamps: true }
);

readReceiptSchema.index({ user: 1, kind: 1, ref: 1 }, { unique: true });

module.exports = mongoose.model("ReadReceipt", readReceiptSchema);