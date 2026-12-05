// Paystack integration (card, bank transfer, USSD, mobile money — NGN, GHS, ZAR, KES, USD).
// Reads config at call time so it can be switched on/off without code changes.
const crypto = require("crypto");
const mongoose = require("mongoose");
const { User, Transaction } = require("../models");
const coins = require("./coin.service");
const notifService = require("./notification.service");
const realtime = require("./realtime");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

const BASE = () => process.env.PAYSTACK_BASE_URL || "https://api.paystack.co";
const KEY = () => process.env.PAYSTACK_SECRET_KEY;

exports.enabled = () => !!KEY();
exports.currency = () => (process.env.PAYMENT_CURRENCY || "NGN").toUpperCase();
/** Price of ONE coin in major currency units (bonus coins are free). */
exports.coinPrice = () => Number(process.env.COIN_PRICE || 10);
exports.priceFor = (coinsAmount) => Math.round(coinsAmount * exports.coinPrice() * 100) / 100;
const toMinor = (major) => Math.round(major * 100);

const call = async (method, path, body) => {
  const res = await fetch(`${BASE()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) {
    logger.warn(`Paystack ${method} ${path} failed: ${res.status} ${json.message || ""}`);
    throw new AppError(json.message || "Payment provider error. Please try again.", 502);
  }
  return json.data;
};

/** Create a pending deposit and a Paystack checkout link. */
exports.startDeposit = async ({ userId, email, coinsAmount, label, callbackUrl }) => {
  const priceMajor = exports.priceFor(coinsAmount.pay);          // you pay for base coins only
  const reference = `wevo_${new mongoose.Types.ObjectId()}`;
  const expectedMinor = toMinor(priceMajor);
  const currency = exports.currency();

  await Transaction.create({
    user: userId, type: "DEPOSIT", amount: coinsAmount.total, status: "PENDING", reference,
    description: `Coin deposit${label ? ` · ${label}` : ""}`,
    meta: { provider: "paystack", expectedMinor, currency, price: priceMajor },
  });
  try {
    const data = await call("POST", "/transaction/initialize", {
      email, amount: expectedMinor, currency, reference, callback_url: callbackUrl,
      metadata: { userId: String(userId), coins: coinsAmount.total, app: "wevo" },
    });
    return { reference, authorizationUrl: data.authorization_url, accessCode: data.access_code, price: priceMajor, currency };
  } catch (e) {
    await Transaction.updateOne({ reference }, { $set: { status: "FAILED" } });
    throw e;
  }
};

exports.verifySignature = (rawBody, signature) => {
  if (!KEY() || !signature || !rawBody) return false;
  const hash = crypto.createHmac("sha512", KEY()).update(rawBody).digest("hex");
  const a = Buffer.from(hash), b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * Idempotent: whoever flips PENDING → COMPLETED first (webhook, verify call or reconciler) credits the coins.
 * Returns { status, newBalance? }.
 */
exports.finalizeDeposit = async (reference, remote) => {
  const txn = await Transaction.findOne({ reference, type: "DEPOSIT" });
  if (!txn) throw new AppError("Unknown payment reference.", 404);
  if (txn.status !== "PENDING") return { status: txn.status, txn };

  const data = remote || (await call("GET", `/transaction/verify/${encodeURIComponent(reference)}`));
  if (data.status === "success") {
    // never trust the amount from the client: it must match what we asked for
    if (data.amount < txn.meta.expectedMinor || String(data.currency).toUpperCase() !== txn.meta.currency) {
      await Transaction.updateOne({ _id: txn._id, status: "PENDING" }, { $set: { status: "FAILED", "meta.reason": "amount_mismatch" } });
      logger.error(`Deposit ${reference} amount mismatch: got ${data.amount} ${data.currency}, expected ${txn.meta.expectedMinor} ${txn.meta.currency}`);
      return { status: "FAILED", txn };
    }
    const won = await Transaction.updateOne({ _id: txn._id, status: "PENDING" }, { $set: { status: "COMPLETED", "meta.paidAt": data.paid_at || new Date().toISOString(), "meta.channel": data.channel || null } });
    if (!won.modifiedCount) return { status: "COMPLETED", txn };            // someone else just finished it
    const user = await coins.credit(txn.user, txn.amount);
    notifService.send(txn.user, { type: "COIN_RECEIVED", title: "Payment received ✅", body: `${txn.amount.toLocaleString()} coins were added to your wallet.` });
    realtime.toUser(txn.user, "wallet:update", { coinBalance: user.coinBalance });
    return { status: "COMPLETED", newBalance: user.coinBalance, txn };
  }
  if (["failed", "reversed"].includes(data.status)) {
    await Transaction.updateOne({ _id: txn._id, status: "PENDING" }, { $set: { status: "FAILED" } });
    return { status: "FAILED", txn };
  }
  return { status: "PENDING", txn };                                        // ongoing / abandoned: keep waiting
};

/** Safety net for missed webhooks: re-check pending deposits older than 5 minutes; give up after 24h. */
exports.reconcilePending = async () => {
  if (!exports.enabled()) return 0;
  const older = new Date(Date.now() - 5 * 60 * 1000);
  const rows = await Transaction.find({ type: "DEPOSIT", status: "PENDING", "meta.provider": "paystack", createdAt: { $lt: older } }).sort({ createdAt: 1 }).limit(20);
  let n = 0;
  for (const t of rows) {
    try {
      const r = await exports.finalizeDeposit(t.reference);
      if (r.status === "PENDING" && Date.now() - t.createdAt.getTime() > 24 * 3600 * 1000) {
        await Transaction.updateOne({ _id: t._id, status: "PENDING" }, { $set: { status: "FAILED", "meta.reason": "expired" } });
      }
      n++;
    } catch (e) { logger.warn(`Reconcile ${t.reference}: ${e.message}`); }
  }
  return n;
};
