// src/controllers/ads.controller.js — advertise games / sponsored placement paid in coins
const { Ad, Server, Transaction } = require("../models");
const AppError = require("../utils/AppError");
const coinService = require("../services/coin.service");
const { requirePin } = require("../services/security.service");

const GAME_TYPES = ["PUBG_MOBILE", "EIGHT_BALL", "FIFA_PS5", "ONLINE_BROWSER", "OTHER"];
const PRICE_PER_HOUR = () => Number(process.env.AD_PRICE_PER_HOUR || 50);
const SPONSOR_MULTIPLIER = 3;

// GET /api/ads/pricing
exports.pricing = (req, res) =>
  res.status(200).json({ status: "success", data: { pricePerHour: PRICE_PER_HOUR(), sponsoredMultiplier: SPONSOR_MULTIPLIER } });

// GET /api/ads  — active ads, sponsored first. Counts an impression.
exports.listAds = async (req, res, next) => {
  try {
    const ads = await Ad.find({ expiresAt: { $gt: new Date() } })
      .sort({ sponsored: -1, createdAt: -1 }).limit(10)
      .populate("user", "username photoUrl isVerified").populate("server", "name");
    if (ads.length) await Ad.updateMany({ _id: { $in: ads.map((a) => a._id) } }, { $inc: { impressions: 1 } });
    res.status(200).json({ status: "success", data: { ads } });
  } catch (err) { next(err); }
};

// GET /api/ads/mine
exports.myAds = async (req, res, next) => {
  try {
    const ads = await Ad.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30);
    res.status(200).json({ status: "success", data: { ads } });
  } catch (err) { next(err); }
};

// POST /api/ads  { title, description?, gameType, stakeAmount?, serverId?, hours, sponsored?, pin? }
exports.createAd = async (req, res, next) => {
  try {
    const { title, description, gameType, serverId } = req.body;
    const hours = Math.min(168, Math.max(1, Number(req.body.hours) || 1));
    const stakeAmount = Math.max(0, Number(req.body.stakeAmount) || 0);
    const sponsored = req.body.sponsored === true || req.body.sponsored === "true";
    if (!title || !title.trim()) throw new AppError("A title is required.", 400);
    if (!GAME_TYPES.includes(gameType)) throw new AppError("A valid gameType is required.", 400);
    if (serverId && !(await Server.exists({ _id: serverId }))) throw new AppError("Server not found.", 404);

    const cost = hours * PRICE_PER_HOUR() * (sponsored ? SPONSOR_MULTIPLIER : 1);
    await requirePin(req.user._id, req.body.pin);

    const ad = await coinService.runInTransaction(async (session) => {
      await coinService.debit(req.user._id, cost, session);
      await Transaction.create(
        [{ user: req.user._id, type: "AD_PURCHASE", amount: cost, status: "COMPLETED", description: `${sponsored ? "Sponsored" : "Game"} ad: ${title.trim()}` }],
        { session }
      );
      const [created] = await Ad.create(
        [{
          user: req.user._id, title: title.trim(), description, gameType, stakeAmount,
          server: serverId || null, sponsored, cost, expiresAt: new Date(Date.now() + hours * 3600 * 1000),
        }],
        { session }
      );
      return created;
    });
    res.status(201).json({ status: "success", data: { ad, cost } });
  } catch (err) { next(err); }
};

// POST /api/ads/:id/click
exports.clickAd = async (req, res, next) => {
  try {
    const ad = await Ad.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }, { new: true });
    if (!ad) throw new AppError("Ad not found.", 404);
    res.status(200).json({ status: "success", data: { clicks: ad.clicks } });
  } catch (err) { next(err); }
};
