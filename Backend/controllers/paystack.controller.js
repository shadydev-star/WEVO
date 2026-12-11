const crypto = require("crypto");
const { User, Transaction, PendingDeposit } = require("../models");
const AppError = require("../utils/AppError");
const coinService = require("../services/coin.service");
const notifService = require("../services/notification.service");

const PAYSTACK_BASE = "https://api.paystack.co";

// 100 coins = 1350 Naira  →  1 coin = 13.5 Naira
const COINS_PER_NAIRA = 100 / 1350;
const coinsToKobo = (coins) => Math.round((coins / 100) * 1350 * 100);

// POST /api/coins/paystack/init  { coins }
exports.initialize = async (req, res, next) => {
  try {
    const coins = Number(req.body.coins);
    if (!Number.isInteger(coins) || coins <= 0) {
      throw new AppError("coins must be a positive whole number.", 400);
    }

    const amountKobo = coinsToKobo(coins);
    const reference = `coins_${req.user._id}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

    // Record intent BEFORE calling Paystack so a webhook arriving fast still finds it
    await PendingDeposit.create({
      user: req.user._id,
      reference,
      coins,
      amountKobo,
      status: "pending",
    });

    const resp = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: req.user.email,
        amount: amountKobo,          // Paystack wants kobo
        reference,
        metadata: { userId: String(req.user._id), coins },
      }),
    });

    const data = await resp.json();
    if (!data.status) {
      await PendingDeposit.updateOne({ reference }, { status: "failed" });
      throw new AppError(data.message || "Paystack initialize failed.", 502);
    }

    res.status(200).json({
      status: "success",
      data: {
        access_code: data.data.access_code,
        authorization_url: data.data.authorization_url,
        reference,
        amountKobo,
        coins,
      },
    });
  } catch (err) { next(err); }
};

// POST /api/coins/paystack/webhook   (raw body, x-paystack-signature)
exports.webhook = async (req, res) => {
  // 1. Verify signature on the RAW body. req.body is a Buffer here (see route config).
  const signature = req.headers["x-paystack-signature"];
  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(req.body)
    .digest("hex");

  if (!signature || hash !== signature) {
    return res.sendStatus(401);
  }

  // 2. Acknowledge immediately — Paystack retries on non-2xx.
  res.sendStatus(200);

  // 3. Process asynchronously so a slow DB doesn't cause retries.
  try {
    const event = JSON.parse(req.body.toString());
    if (event.event !== "charge.success") return;

    const { reference, amount, status } = event.data;
    if (status !== "success") return;

    // Idempotency: only the first webhook for a reference flips it
    const pending = await PendingDeposit.findOneAndUpdate(
      { reference, status: "pending" },
      { status: "completed" },
      { new: true }
    );
    if (!pending) return;                       // already processed or unknown
    if (pending.amountKobo !== amount) {         // tamper check
      await PendingDeposit.updateOne({ _id: pending._id }, { status: "failed" });
      return;
    }

    await coinService.runInTransaction(async (session) => {
      await coinService.credit(pending.user, pending.coins, session);
      await Transaction.create(
        [{
          user: pending.user,
          type: "DEPOSIT",
          amount: pending.coins,
          status: "COMPLETED",
          reference,
          description: "Paystack deposit",
        }],
        { session }
      );
    });

    await notifService.send(pending.user, {
      type: "COIN_RECEIVED",
      title: "Coins deposited ✅",
      body: `${pending.coins} coins have been added to your wallet.`,
    });
  } catch (err) {
    console.error("[paystack webhook]", err);
  }
};