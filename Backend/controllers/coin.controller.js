// src/controllers/coin.controller.js
const mongoose = require("mongoose");
const { User, Transaction } = require("../models");
const AppError = require("../utils/AppError");
const notifService = require("../services/notification.service");
const coinService = require("../services/coin.service");
const { requirePin } = require("../services/security.service");
const { audit } = require("../utils/audit");

const MAX_DEMO_DEPOSIT = 100000;
const wholeAmount = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("Amount must be a positive whole number.", 400);
  return n;
};

// GET /api/coins/balance
exports.getBalance = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("coinBalance");
    res.status(200).json({ status: "success", data: { coinBalance: user.coinBalance } });
  } catch (err) { next(err); }
};

// GET /api/coins/summary  — balance + coins locked in live matches + pending payouts
exports.getSummary = async (req, res, next) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.user._id);
    const [user, locked, pendingOut, earned] = await Promise.all([
      User.findById(uid).select("coinBalance isPremium premiumUntil"),
      Transaction.aggregate([{ $match: { user: uid, type: "GAME_STAKE", status: "PENDING" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      Transaction.aggregate([{ $match: { user: uid, type: "WITHDRAWAL", status: "PENDING" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      Transaction.aggregate([{ $match: { user: uid, type: "GAME_WIN", status: "COMPLETED" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
    ]);
    res.status(200).json({
      status: "success",
      data: {
        coinBalance: user.coinBalance,
        locked: locked[0]?.t || 0,
        pendingWithdrawals: pendingOut[0]?.t || 0,
        totalWon: earned[0]?.t || 0,
        isPremium: user.isPremium && (!user.premiumUntil || user.premiumUntil > new Date()),
        premiumUntil: user.premiumUntil,
        premiumPrice: Number(process.env.PREMIUM_PRICE || 5000),
        demoDeposits: process.env.ALLOW_DEMO_DEPOSITS === "true",
      },
    });
  } catch (err) { next(err); }
};

// POST /api/coins/deposit  { amount }
// DEV/DEMO only: real money must arrive through /api/coins/webhook (payment gateway).
exports.deposit = async (req, res, next) => {
  try {
    if (process.env.ALLOW_DEMO_DEPOSITS !== "true") {
      throw new AppError("Deposits are completed through the payment gateway.", 403);
    }
    const amount = wholeAmount(req.body.amount);
    if (amount > MAX_DEMO_DEPOSIT) throw new AppError(`Maximum demo deposit is ${MAX_DEMO_DEPOSIT} coins.`, 400);

    const { txn, balance } = await coinService.runInTransaction(async (session) => {
      const [txn] = await Transaction.create(
        [{ user: req.user._id, type: "DEPOSIT", amount, status: "COMPLETED", description: "Coin deposit",
           reference: new mongoose.Types.ObjectId().toString() }],
        { session }
      );
      const u = await coinService.credit(req.user._id, amount, session);
      return { txn, balance: u.coinBalance };
    });

    await notifService.send(req.user._id, {
      type: "COIN_RECEIVED", title: "Coins deposited ✅", body: `${amount} coins have been added to your wallet.`,
    });
    res.status(200).json({ status: "success", data: { transaction: txn, newBalance: balance } });
  } catch (err) { next(err); }
};

// POST /api/coins/webhook  (payment gateway → server, secured by shared secret)
// Body: { userId, amount, reference }
exports.paymentWebhook = async (req, res, next) => {
  try {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!secret || req.headers["x-webhook-secret"] !== secret) throw new AppError("Unauthorized", 401);

    const { userId, reference } = req.body;
    const amount = wholeAmount(req.body.amount);
    if (!userId || !reference) throw new AppError("userId, amount and reference are required.", 400);

    const dupe = await Transaction.findOne({ reference: String(reference), type: "DEPOSIT" });
    if (dupe) return res.status(200).json({ status: "success", data: { duplicate: true } }); // idempotent

    const user = await User.findById(userId).select("_id");
    if (!user) throw new AppError("User not found.", 404);

    await coinService.runInTransaction(async (session) => {
      await Transaction.create(
        [{ user: userId, type: "DEPOSIT", amount, status: "COMPLETED", reference: String(reference), description: "Payment gateway deposit" }],
        { session }
      );
      await coinService.credit(userId, amount, session);
    });
    await notifService.send(userId, {
      type: "COIN_RECEIVED", title: "Coins deposited ✅", body: `${amount} coins have been added to your wallet.`,
    });
    res.status(200).json({ status: "success", data: { credited: amount } });
  } catch (err) { next(err); }
};

// POST /api/coins/withdraw  { amount, pin? }
exports.withdraw = async (req, res, next) => {
  try {
    const amount = wholeAmount(req.body.amount);
    const min = Number(process.env.MIN_WITHDRAWAL || 100);
    if (amount < min) throw new AppError(`Minimum withdrawal is ${min} coins.`, 400);
    await requirePin(req.user._id, req.body.pin);

    const { txn, balance } = await coinService.runInTransaction(async (session) => {
      const u = await coinService.debit(req.user._id, amount, session);
      const [txn] = await Transaction.create(
        [{ user: req.user._id, type: "WITHDRAWAL", amount, status: "PENDING", description: "Coin withdrawal" }],
        { session }
      );
      return { txn, balance: u.coinBalance };
    });
    res.status(200).json({ status: "success", data: { transaction: txn, newBalance: balance } });
  } catch (err) { next(err); }
};

// POST /api/coins/transfer  { toUserId | toUsername, amount, note?, pin? }
exports.transfer = async (req, res, next) => {
  try {
    const { toUserId, toUsername, note } = req.body;
    const amount = wholeAmount(req.body.amount);
    if (!toUserId && !toUsername) throw new AppError("toUserId or toUsername is required.", 400);

    const recipient = toUserId
      ? await User.findById(toUserId).select("username blockedUsers isBanned")
      : await User.findOne({ username: String(toUsername).trim() }).select("username blockedUsers isBanned");
    if (!recipient || recipient.isBanned) throw new AppError("Recipient user not found.", 404);
    if (recipient._id.toString() === req.user._id.toString()) throw new AppError("You cannot transfer to yourself.", 400);
    if (recipient.blockedUsers.some((b) => b.toString() === req.user._id.toString())) {
      throw new AppError("This user is not accepting transfers from you.", 403);
    }
    await requirePin(req.user._id, req.body.pin);

    const sender = await User.findById(req.user._id).select("username");
    let balance;
    await coinService.runInTransaction(async (session) => {
      const u = await coinService.debit(req.user._id, amount, session);
      balance = u.coinBalance;
      try {
        await coinService.credit(recipient._id, amount, session);
        await Transaction.insertMany(
          [
            { user: req.user._id, relatedUser: recipient._id, type: "TRANSFER_OUT", amount, status: "COMPLETED", description: note || `Transfer to ${recipient.username}` },
            { user: recipient._id, relatedUser: req.user._id, type: "TRANSFER_IN", amount, status: "COMPLETED", description: note || `Transfer from ${sender.username}` },
          ],
          { session }
        );
      } catch (err) {
        if (!session) await coinService.credit(req.user._id, amount).catch(() => {}); // undo on standalone Mongo
        throw err;
      }
    });

    await notifService.send(recipient._id, {
      type: "COIN_RECEIVED", title: "Coins received 💰", body: `${sender.username} sent you ${amount} coins.`,
      data: { fromUserId: req.user._id },
    });
    res.status(200).json({ status: "success", data: { message: "Transfer successful.", newBalance: balance } });
  } catch (err) { next(err); }
};

// GET /api/coins/history?page&limit&type
exports.getHistory = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Number(req.query.limit || 20));
    const skip = (page - 1) * limit;
    const { type } = req.query;
    const filter = { user: req.user._id, ...(type && { type }) };

    const [transactions, total] = await Promise.all([
      Transaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
        .populate("relatedUser", "username photoUrl")
        .populate("game", "gameType status"),
      Transaction.countDocuments(filter),
    ]);
    res.status(200).json({
      status: "success",
      data: { transactions, pagination: { page, limit, total, pages: Math.ceil(total / limit) } },
    });
  } catch (err) { next(err); }
};

// POST /api/coins/premium  — buy 30 days of premium with coins
exports.buyPremium = async (req, res, next) => {
  try {
    const price = Number(process.env.PREMIUM_PRICE || 5000);
    await requirePin(req.user._id, req.body.pin);
    const user = await coinService.runInTransaction(async (session) => {
      await coinService.debit(req.user._id, price, session);
      await Transaction.create(
        [{ user: req.user._id, type: "PREMIUM", amount: price, status: "COMPLETED", description: "Premium membership (30 days)" }],
        { session }
      );
      const current = await User.findById(req.user._id).select("premiumUntil").session(session || null);
      const base = current.premiumUntil && current.premiumUntil > new Date() ? current.premiumUntil : new Date();
      return User.findByIdAndUpdate(
        req.user._id,
        { isPremium: true, premiumUntil: new Date(base.getTime() + 30 * 24 * 3600 * 1000) },
        { new: true, session }
      );
    });
    res.status(200).json({ status: "success", data: { user } });
  } catch (err) { next(err); }
};

// ── ADMIN: withdrawal queue ────────────────────────────────────────────────────
// GET /api/coins/admin/withdrawals
exports.listWithdrawals = async (req, res, next) => {
  try {
    const items = await Transaction.find({ type: "WITHDRAWAL", status: "PENDING" })
      .sort({ createdAt: 1 }).populate("user", "username email photoUrl");
    res.status(200).json({ status: "success", data: { withdrawals: items } });
  } catch (err) { next(err); }
};

// PATCH /api/coins/admin/withdrawals/:id  { action: "approve" | "reject" }
exports.processWithdrawal = async (req, res, next) => {
  try {
    const { action } = req.body;
    if (!["approve", "reject"].includes(action)) throw new AppError("action must be approve or reject.", 400);

    const claimed = await Transaction.findOneAndUpdate(
      { _id: req.params.id, type: "WITHDRAWAL", status: "PENDING" },
      { status: action === "approve" ? "COMPLETED" : "REVERSED" },
      { new: true }
    );
    if (!claimed) throw new AppError("Pending withdrawal not found.", 404);

    if (action === "reject") {
      await coinService.credit(claimed.user, claimed.amount);
      await Transaction.create({ user: claimed.user, type: "REFUND", amount: claimed.amount, status: "COMPLETED", description: "Withdrawal rejected — refunded" });
    }
    await audit(req.user._id, `WITHDRAWAL_${action.toUpperCase()}`, { target: claimed._id, targetType: "Transaction", meta: { amount: claimed.amount, user: claimed.user } });
    await notifService.send(claimed.user, {
      type: "COIN_RECEIVED",
      title: action === "approve" ? "Withdrawal approved ✅" : "Withdrawal rejected",
      body: action === "approve" ? `${claimed.amount} coins were paid out.` : `${claimed.amount} coins were returned to your wallet.`,
    });
    res.status(200).json({ status: "success", data: { transaction: claimed } });
  } catch (err) { next(err); }
};
