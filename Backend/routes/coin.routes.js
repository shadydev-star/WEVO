// src/routes/coin.routes.js
const router = require("express").Router();
const ctrl = require("../controllers/coin.controller");
const { authenticate, requireRole } = require("../middleware/auth");

// Payment gateway callback — secured by shared secret, not a user token
router.post("/webhook", ctrl.paymentWebhook);

router.use(authenticate);

router.get("/balance", ctrl.getBalance);
router.get("/summary", ctrl.getSummary);
router.get("/history", ctrl.getHistory);
router.post("/deposit", ctrl.deposit);
router.post("/withdraw", ctrl.withdraw);
router.post("/transfer", ctrl.transfer);
router.post("/premium", ctrl.buyPremium);

router.get("/admin/withdrawals", requireRole("ADMIN"), ctrl.listWithdrawals);
router.patch("/admin/withdrawals/:id", requireRole("ADMIN"), ctrl.processWithdrawal);

module.exports = router;
