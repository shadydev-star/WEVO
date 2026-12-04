// src/services/coin.service.js
const { User, Transaction } = require("../models");
const AppError = require("../utils/AppError");
const { runInTransaction } = require("../utils/withTransaction");

const FEE_PERCENT = () => Math.min(50, Math.max(0, Number(process.env.PLATFORM_FEE_PERCENT || 0)));

/** Atomically remove coins; fails (and changes nothing) if balance is too low. */
const debit = async (userId, amount, session) => {
  const res = await User.findOneAndUpdate(
    { _id: userId, coinBalance: { $gte: amount } },
    { $inc: { coinBalance: -amount } },
    { new: true, session }
  );
  if (!res) throw new AppError("Insufficient coin balance.", 400);
  return res;
};

const credit = (userId, amount, session) =>
  User.findByIdAndUpdate(userId, { $inc: { coinBalance: amount } }, { new: true, session });

exports.debit = debit;
exports.credit = credit;
exports.runInTransaction = runInTransaction;

/**
 * Lock `amount` from BOTH players when a game is accepted.
 */
exports.escrowStake = async (player1Id, player2Id, amount, gameId) =>
  runInTransaction(async (session) => {
    const [p1, p2] = await Promise.all([
      User.findById(player1Id).select("username coinBalance").session(session || null),
      User.findById(player2Id).select("username coinBalance").session(session || null),
    ]);
    if (!p1 || !p2) throw new AppError("Player not found.", 404);
    if (p1.coinBalance < amount) throw new AppError(`${p1.username} has insufficient coins.`, 400);
    if (p2.coinBalance < amount) throw new AppError(`${p2.username} has insufficient coins.`, 400);

    const done = [];
    try {
      await debit(player1Id, amount, session); done.push(player1Id);
      await debit(player2Id, amount, session); done.push(player2Id);
      await Transaction.insertMany(
        [player1Id, player2Id].map((u) => ({
          user: u, type: "GAME_STAKE", amount, status: "PENDING", game: gameId,
          description: "Stake locked for match",
        })),
        { session }
      );
    } catch (err) {
      // Standalone Mongo (no transaction): undo whatever was already debited
      if (!session) for (const id of done) await credit(id, amount).catch(() => {});
      throw err;
    }
  });

/**
 * Pay the winner after a moderator decision. Idempotent: only pending escrow is settled.
 */
exports.settleStake = async (gameId, winnerId) =>
  runInTransaction(async (session) => {
    const stakes = await Transaction.find({ game: gameId, type: "GAME_STAKE", status: "PENDING" }).session(session || null);
    if (!stakes.length) throw new AppError("No escrowed stake found for this game.", 400);

    const pot = stakes.reduce((s, t) => s + t.amount, 0);
    const fee = Math.floor((pot * FEE_PERCENT()) / 100);
    const prize = pot - fee;

    await Transaction.updateMany({ _id: { $in: stakes.map((s) => s._id) } }, { status: "COMPLETED" }, { session });
    await credit(winnerId, prize, session);
    await Transaction.create(
      [{
        user: winnerId, type: "GAME_WIN", amount: prize, status: "COMPLETED", game: gameId,
        description: `Match won — prize: ${prize} coins`,
      }],
      { session }
    );
    return { pot, fee, prize };
  });

/**
 * Return escrowed stakes to the players (cancel / draw / void). Idempotent.
 */
exports.refundStake = async (gameId) =>
  runInTransaction(async (session) => {
    const stakes = await Transaction.find({ game: gameId, type: "GAME_STAKE", status: "PENDING" }).session(session || null);
    for (const t of stakes) {
      const claimed = await Transaction.findOneAndUpdate(
        { _id: t._id, status: "PENDING" }, { status: "REVERSED" }, { session }
      );
      if (!claimed) continue;
      await credit(t.user, t.amount, session);
      await Transaction.create(
        [{ user: t.user, type: "REFUND", amount: t.amount, status: "COMPLETED", game: gameId, description: "Stake refunded" }],
        { session }
      );
    }
    return stakes.length;
  });

exports.feePercent = FEE_PERCENT;
