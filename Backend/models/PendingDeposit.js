const mongoose = require("mongoose");

const pendingDepositSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    reference: { type: String, required: true, unique: true, index: true },
    coins: { type: Number, required: true, min: 1 },
    amountKobo: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ["pending", "completed", "failed"], default: "pending", index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PendingDeposit", pendingDepositSchema);