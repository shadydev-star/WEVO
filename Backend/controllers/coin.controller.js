// src/controllers/coin.controller.js — Coin / Wallet system
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { User, Transaction } = require("../models");
const AppError = require("../utils/AppError");
const coins = require("../services/coin.service");
const notifService = require("../services/notification.service");
const realtime = require("../services/realtime");
const payments = require("../services/payment.service");
const { ok, paging, pagination } = require("../utils/respond");

const PACKAGES = [
  { id: "starter", coins: 500,   price: 5,   label: "Starter" },
  { id: "player",  coins: 1200,  price: 10,  label: "Player",  bonus: 200 },
  { id: "pro",     coins: 3000,  price: 25,  label: "Pro",     bonus: 500, popular: true },
  { id: "elite",   coins: 7500,  price: 50,  label: "Elite",   bonus: 1500 },
];

const amountOf = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("Amount must be a positive whole number.", 400);
  if (n > 1_000_000) throw new AppError("Amount is too large.", 400);
  return n;
};

/** If the user has a PIN, money-moving calls must include it. */
const requirePin = async (userId, pin) => {
  const u = await User.findById(userId).select("+pin");
  if (!u?.pin) return;
  if (!pin) throw new AppError("PIN required", 403, { requiresPin: true });
  if (!(await bcrypt.compare(String(pin), u.pin))) throw new AppError("Incorrect PIN", 403, { requiresPin: true });
};

const withPrice = (p) => ({ ...p, price: payments.priceFor(p.coins) });
exports.packages = (req, res) => ok(res, {
  packages: PACKAGES.map(withPrice),
  currency: payments.currency(),
  testMode: !payments.enabled(),
  minCustomCoins: 100,
});

exports.getBalance = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("coinBalance");
    const [spent, earned, pending] = await Promise.all([
      Transaction.aggregate([{ $match: { user: req.user._id, type: { $in: ["TRANSFER_OUT", "WITHDRAWAL", "AD_SPEND", "EVENT_ENTRY"] }, status: { $ne: "REVERSED" } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      Transaction.aggregate([{ $match: { user: req.user._id, type: { $in: ["GAME_WIN", "TRANSFER_IN", "DEPOSIT"] }, status: "COMPLETED" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      Transaction.aggregate([{ $match: { user: req.user._id, type: "GAME_STAKE", status: "PENDING" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
    ]);
    ok(res, { coinBalance: user.coinBalance, totalSpent: spent[0]?.t || 0, totalEarned: earned[0]?.t || 0, lockedInEscrow: pending[0]?.t || 0 });
  } catch (e) { next(e); }
};

/**
 * POST /api/coins/deposit  { packageId | amount }
 *  • Paystack configured  → creates a PENDING deposit and returns { authorizationUrl, reference }.
 *                           Coins are credited only after Paystack confirms (webhook / verify).
 *  • Not configured       → TEST MODE: credits immediately (disable with ALLOW_TEST_DEPOSITS=false).
 */
exports.deposit = async (req, res, next) => {
  try {
    let pay, total, label;
    if (req.body.packageId) {
      const pkg = PACKAGES.find((p) => p.id === req.body.packageId);
      if (!pkg) throw new AppError("Unknown package.", 400);
      pay = pkg.coins; total = pkg.coins + (pkg.bonus || 0); label = pkg.label;
    } else { pay = total = amountOf(req.body.amount); if (pay < 100) throw new AppError("Minimum deposit is 100 coins.", 400); }
    if (total > 100000) throw new AppError("Maximum single deposit is 100,000 coins.", 400);

    if (payments.enabled()) {
      const me = await User.findById(req.user._id).select("email");
      const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
      const out = await payments.startDeposit({ userId: req.user._id, email: me.email, coinsAmount: { pay, total }, label, callbackUrl: `${base}/api/payments/return` });
      return ok(res, { ...out, coins: total, testMode: false });
    }

    if (process.env.ALLOW_TEST_DEPOSITS === "false") throw new AppError("Deposits are not available right now.", 403);
    const reference = req.body.reference || new mongoose.Types.ObjectId().toString();
    if (await Transaction.findOne({ reference })) throw new AppError("This payment reference was already processed.", 409);
    const txn = await Transaction.create({ user: req.user._id, type: "DEPOSIT", amount: total, status: "COMPLETED", reference, description: "Coin deposit (test mode)" });
    const updated = await coins.credit(req.user._id, total);
    notifService.send(req.user._id, { type: "COIN_RECEIVED", title: "Coins deposited ✅", body: `${total.toLocaleString()} coins were added to your wallet.` });
    realtime.toUser(req.user._id, "wallet:update", { coinBalance: updated.coinBalance });
    ok(res, { transaction: txn, newBalance: updated.coinBalance, testMode: true });
  } catch (e) { next(e); }
};

/** GET /api/coins/deposit/:reference — check (and finish) a pending payment. */
exports.checkDeposit = async (req, res, next) => {
  try {
    const mine = await Transaction.findOne({ reference: req.params.reference, user: req.user._id, type: "DEPOSIT" });
    if (!mine) throw new AppError("Payment not found.", 404);
    const r = mine.status === "PENDING" && payments.enabled() ? await payments.finalizeDeposit(mine.reference) : { status: mine.status };
    const user = await User.findById(req.user._id).select("coinBalance");
    ok(res, { status: r.status, coins: mine.amount, newBalance: user.coinBalance });
  } catch (e) { next(e); }
};

exports.withdraw = async (req, res, next) => {
  try {
    const amount = amountOf(req.body.amount);
    const min = Number(process.env.MIN_WITHDRAWAL || 100);
    if (amount < min) throw new AppError(`Minimum withdrawal is ${min} coins.`, 400);
    await requirePin(req.user._id, req.body.pin);

    const updated = await coins.debit(req.user._id, amount);
    const txn = await Transaction.create({
      user: req.user._id, type: "WITHDRAWAL", amount, status: "PENDING",
      description: "Coin withdrawal", meta: { destination: req.body.destination || null },
    });
    realtime.toUser(req.user._id, "wallet:update", { coinBalance: updated.coinBalance });
    ok(res, { transaction: txn, newBalance: updated.coinBalance });
  } catch (e) { next(e); }
};

exports.transfer = async (req, res, next) => {
  try {
    const { toUserId, note } = req.body;
    const amount = amountOf(req.body.amount);
    if (!toUserId) throw new AppError("toUserId is required.", 400);
    if (String(toUserId) === String(req.user._id)) throw new AppError("Cannot transfer to yourself.", 400);
    await requirePin(req.user._id, req.body.pin);

    const target = await User.findById(toUserId).select("blocked isBanned");
    if (!target || target.isBanned) throw new AppError("Recipient user not found.", 404);
    if (target.blocked.some((b) => String(b) === String(req.user._id))) throw new AppError("You cannot send coins to this user.", 403);

    const { newBalance } = await coins.transfer(req.user._id, toUserId, amount, note);
    notifService.send(toUserId, { type: "COIN_RECEIVED", title: "Coins received 💰", body: `${req.user.username} sent you ${amount.toLocaleString()} coins.`, data: { fromUserId: req.user._id } });
    realtime.toUser(req.user._id, "wallet:update", { coinBalance: newBalance });
    ok(res, { message: "Transfer successful.", newBalance });
  } catch (e) { next(e); }
};

exports.getHistory = async (req, res, next) => {
  try {
    const { page, limit, skip } = paging(req.query, { defLimit: 20 });
    const { type } = req.query;
    const filter = { user: req.user._id, ...(type && { type }) };
    const [transactions, total] = await Promise.all([
      Transaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .populate("relatedUser", "username photoUrl").populate("game", "gameType status"),
      Transaction.countDocuments(filter),
    ]);
    ok(res, { transactions, pagination: pagination(page, limit, total) });
  } catch (e) { next(e); }
};
