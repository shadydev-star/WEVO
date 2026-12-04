// src/models/AuditLog.js
const mongoose = require("mongoose");

const auditSchema = new mongoose.Schema(
  {
    actor:      { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    action:     { type: String, required: true },
    target:     { type: mongoose.Schema.Types.ObjectId, default: null },
    targetType: { type: String, default: null },
    meta:       { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, toJSON: { virtuals: true, transform(doc, ret) { ret.id = ret._id; delete ret._id; delete ret.__v; } } }
);

auditSchema.index({ createdAt: -1 });
auditSchema.index({ target: 1 });

module.exports = mongoose.model("AuditLog", auditSchema);
