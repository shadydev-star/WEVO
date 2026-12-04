// One row per device. The unique token index makes registration idempotent.
const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    user:     { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    token:    { type: String, required: true, unique: true },
    platform: { type: String, default: "unknown" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PushToken", schema);
