const express = require("express");
const router = express.Router();
const ctrl = require("../controllers/coin.controller");
const paystack = require("../controllers/paystack.controller");
const { authenticate, requireRole } = require("../middleware/auth");

// ⚠️ Paystack webhook — RAW body, must be registered before any json() middleware
router.post(
  "/paystack/webhook",
  express.raw({ type: "application/json" }),
  paystack.webhook
);

router.use(authenticate);

router.post("/paystack/init", paystack.initialize);   // ← new: init from app
router.get("/balance", ctrl.getBalance);
router.get("/summary", ctrl.getSummary);
router.get("/history", ctrl.getHistory);
router.post("/deposit", ctrl.deposit);               // keep as demo-only
router.post("/withdraw", ctrl.withdraw);
router.post("/transfer", ctrl.transfer);
router.post("/premium", ctrl.buyPremium);

router.get("/admin/withdrawals", requireRole("ADMIN"), ctrl.listWithdrawals);
router.patch("/admin/withdrawals/:id", requireRole("ADMIN"), ctrl.processWithdrawal);

module.exports = router;