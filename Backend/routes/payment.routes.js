const router = require("express").Router();
const payments = require("../services/payment.service");
const logger = require("../utils/logger");

// Paystack → us. Public endpoint protected by the HMAC signature. Always answer 200 once the signature is valid.
router.post("/paystack/webhook", async (req, res) => {
  if (!payments.verifySignature(req.rawBody, req.get("x-paystack-signature"))) return res.sendStatus(401);
  res.sendStatus(200);
  try {
    const { event, data } = req.body || {};
    if (event === "charge.success" && data?.reference) await payments.finalizeDeposit(data.reference, data);
  } catch (e) { logger.error(`Paystack webhook error: ${e.message}`); }
});

// Where Paystack sends the browser afterwards. Tries to hand control back to the app.
router.get("/return", (req, res) => {
  res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wevo</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#03010A;color:#F9F3FD;font-family:system-ui,sans-serif;text-align:center}
.c{padding:32px}h1{font-size:22px;margin:16px 0 6px}p{color:#B487EE;margin:0 0 24px}a{display:inline-block;background:linear-gradient(135deg,#B487EE,#7B3CE2);color:#fff;text-decoration:none;font-weight:800;padding:14px 28px;border-radius:16px}
.l{width:72px;height:72px;border-radius:20px;margin:auto;background:#0C041C;border:2px solid #3C2478;display:grid;place-items:center;font-size:38px;font-weight:900;color:#B487EE;box-shadow:0 0 30px #7B3CE255}</style></head>
<body><div class="c"><div class="l">W</div><h1>Payment submitted</h1><p>Your coins appear in Wevo within moments.</p><a href="wevo://wallet">Back to Wevo</a></div>
<script>setTimeout(function(){location.href="wevo://wallet"},600)</script></body></html>`);
});

module.exports = router;
