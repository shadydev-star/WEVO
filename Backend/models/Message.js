// src/models/Message.js
const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    sender:        { type: mongoose.Schema.Types.ObjectId, ref: "User",   required: true },
    game:          { type: mongoose.Schema.Types.ObjectId, ref: "Game",   default: null },
    server:        { type: mongoose.Schema.Types.ObjectId, ref: "Server", default: null },
    content:       { type: String, default: null, maxlength: 2000 },
    screenshotUrl: { type: String, default: null },
    messageType:   { type: String, enum: ["TEXT", "COIN_OFFER", "SCREENSHOT", "SYSTEM"], default: "TEXT" },
    metadata:      { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, toJSON: { virtuals: true, transform(doc, ret) { ret.id = ret._id; delete ret._id; delete ret.__v; } } }
);

// One of game or server must be set (Mongoose 9: no "next" callback — just throw)
messageSchema.pre("validate", function () {
  if (!this.game && !this.server) {
    throw new Error("Message must belong to a game or a server");
  }
});

messageSchema.index({ game:   1, createdAt: 1 });
messageSchema.index({ server: 1, createdAt: 1 });

module.exports = mongoose.model("Message", messageSchema);
