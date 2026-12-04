// Marks that a reminder was already sent; the unique index makes the scheduler safe to run on several instances.
const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, required: true },
    kind:  { type: String, required: true },          // "15M"
  },
  { timestamps: true }
);
schema.index({ event: 1, kind: 1 }, { unique: true });
// housekeeping: forget markers after 7 days
schema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });

module.exports = mongoose.model("EventReminder", schema);
