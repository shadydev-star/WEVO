// src/controllers/profile.controller.js
const mongoose = require("mongoose");
const { User, Follow, Post, Game, Transaction } = require("../models");
const AppError = require("../utils/AppError");
const notifService = require("../services/notification.service");
const { uploadBuffer } = require("../utils/cloudinaryUpload");

const lossFilter = (userId) => ({
  status: "COMPLETED",
  winner: { $nin: [userId, null] },
  $or: [{ player1: userId }, { player2: userId }],
});

const buildStats = async (userId) => {
  const uid = new mongoose.Types.ObjectId(userId);
  const [followerCount, followingCount, wins, losses, draws, earned] = await Promise.all([
    Follow.countDocuments({ following: userId }),
    Follow.countDocuments({ follower: userId }),
    Game.countDocuments({ winner: userId, status: "COMPLETED" }),
    Game.countDocuments(lossFilter(userId)),
    Game.countDocuments({ status: "COMPLETED", winner: null, $or: [{ player1: userId }, { player2: userId }] }),
    Transaction.aggregate([{ $match: { user: uid, type: "GAME_WIN", status: "COMPLETED" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
  ]);
  const played = wins + losses;
  return {
    followerCount, followingCount, wins, losses, draws,
    winRate: played ? Math.round((wins / played) * 100) : 0,
    coinsWon: earned[0]?.t || 0,
  };
};

const withLiked = (post, me) => ({
  ...post.toJSON(),
  likedByMe: post.likes.some((id) => id.toString() === me.toString()),
});

// GET /api/profile/me
exports.getMe = async (req, res, next) => {
  try {
    const [user, stats] = await Promise.all([
      User.findById(req.user._id).select("+pin").populate("badges"),
      buildStats(req.user._id),
    ]);
    res.status(200).json({ status: "success", data: { user: { ...user.toJSON(), ...stats } } });
  } catch (err) { next(err); }
};

// GET /api/profile/search?q=
exports.searchUsers = async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.status(200).json({ status: "success", data: { users: [] } });
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await User.find({
      username: { $regex: safe, $options: "i" },
      _id: { $ne: req.user._id },
      isBanned: false,
    }).select("username photoUrl isVerified isPremium").limit(15);
    res.status(200).json({ status: "success", data: { users } });
  } catch (err) { next(err); }
};

// GET /api/profile/:userId
exports.getProfile = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).populate("badges");
    if (!user || user.isBanned) throw new AppError("User not found.", 404);

    const [stats, isFollowing] = await Promise.all([
      buildStats(userId),
      Follow.exists({ follower: req.user._id, following: userId }),
    ]);
    const json = user.toJSON();
    if (user.settings?.privacy?.showBalance === false && userId !== req.user._id.toString()) delete json.coinBalance;
    delete json.email;
    delete json.blockedUsers;
    delete json.settings;
    res.status(200).json({ status: "success", data: { user: { ...json, ...stats }, isFollowing: !!isFollowing } });
  } catch (err) { next(err); }
};

// PATCH /api/profile/me  (multipart: avatar?)
exports.updateProfile = async (req, res, next) => {
  try {
    const { username, bio, photoUrl } = req.body;
    const updates = {};

    if (username !== undefined) {
      if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) throw new AppError("Username must be 3–30 letters, numbers or underscores.", 400);
      const taken = await User.findOne({ username, _id: { $ne: req.user._id } });
      if (taken) throw new AppError("Username is already taken.", 409);
      updates.username = username;
    }

    if (bio !== undefined) updates.bio = String(bio).slice(0, 300);

    // Only accept a plain string URL in the body — never an object from FormData.
    if (typeof photoUrl === "string" && photoUrl.trim().length > 0) {
      updates.photoUrl = photoUrl.trim();
    }

    // A real uploaded file always wins over any body photoUrl.
    if (req.file) {
      if (!req.file.buffer) throw new AppError("Uploaded file is invalid.", 400);
      const url = await uploadBuffer(req.file.buffer, "wevo/avatars");
      if (typeof url !== "string" || !url.startsWith("http")) {
        throw new AppError("Image upload failed — no URL returned.", 502);
      }
      updates.photoUrl = url;
      console.log("[cloudinary] avatar uploaded ->", updates.photoUrl);
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true });
    res.status(200).json({ status: "success", data: { user } });
  } catch (err) { next(err); }
};

// ── Settings ──────────────────────────────────────────────────────────────────
exports.getSettings = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("settings");
    res.status(200).json({ status: "success", data: { settings: user.settings } });
  } catch (err) { next(err); }
};

exports.updateSettings = async (req, res, next) => {
  try {
    const { notifications, privacy, region } = req.body;
    const $set = {};
    const NOTIF = ["push", "sound", "matchInvites", "coinAlerts", "social", "serverEvents", "winner"];
    for (const k of NOTIF) {
      if (notifications && typeof notifications[k] === "boolean") $set[`settings.notifications.${k}`] = notifications[k];
    }
    if (privacy) {
      if (typeof privacy.showBalance === "boolean") $set["settings.privacy.showBalance"] = privacy.showBalance;
      if (["everyone", "followers", "nobody"].includes(privacy.challengeFrom)) $set["settings.privacy.challengeFrom"] = privacy.challengeFrom;
    }
    if (typeof region === "string" && region.length <= 40) $set["settings.region"] = region;

    const user = await User.findByIdAndUpdate(req.user._id, { $set }, { new: true }).select("settings");
    res.status(200).json({ status: "success", data: { settings: user.settings } });
  } catch (err) { next(err); }
};

// ── Blocking ──────────────────────────────────────────────────────────────────
exports.getBlocked = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate("blockedUsers", "username photoUrl");
    res.status(200).json({ status: "success", data: { users: user.blockedUsers } });
  } catch (err) { next(err); }
};

exports.blockUser = async (req, res, next) => {
  try {
    if (req.params.userId === req.user._id.toString()) throw new AppError("You cannot block yourself.", 400);
    const target = await User.findById(req.params.userId).select("_id");
    if (!target) throw new AppError("User not found.", 404);
    await User.findByIdAndUpdate(req.user._id, { $addToSet: { blockedUsers: target._id } });
    await Follow.deleteMany({ $or: [
      { follower: req.user._id, following: target._id },
      { follower: target._id, following: req.user._id },
    ] });
    res.status(200).json({ status: "success", message: "User blocked." });
  } catch (err) { next(err); }
};

exports.unblockUser = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $pull: { blockedUsers: req.params.userId } });
    res.status(200).json({ status: "success", message: "User unblocked." });
  } catch (err) { next(err); }
};

// ── Follow ────────────────────────────────────────────────────────────────────
exports.followUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (userId === req.user._id.toString()) throw new AppError("You cannot follow yourself.", 400);
    const target = await User.findById(userId).select("username blockedUsers");
    if (!target) throw new AppError("User not found.", 404);
    if (target.blockedUsers.some((b) => b.toString() === req.user._id.toString())) throw new AppError("You cannot follow this user.", 403);

    const existed = await Follow.exists({ follower: req.user._id, following: userId });
    await Follow.findOneAndUpdate(
      { follower: req.user._id, following: userId },
      { follower: req.user._id, following: userId },
      { upsert: true }
    );
    if (!existed) {
      await notifService.send(userId, {
        type: "FOLLOW", title: "New follower", body: `${req.user.username} started following you.`,
        data: { userId: req.user._id },
      });
    }
    res.status(200).json({ status: "success", message: `Now following ${target.username}.` });
  } catch (err) { next(err); }
};

exports.unfollowUser = async (req, res, next) => {
  try {
    await Follow.deleteOne({ follower: req.user._id, following: req.params.userId });
    res.status(200).json({ status: "success", message: "Unfollowed successfully." });
  } catch (err) { next(err); }
};

exports.getFollowers = async (req, res, next) => {
  try {
    const followers = await Follow.find({ following: req.params.userId }).populate("follower", "username photoUrl").sort({ createdAt: -1 });
    res.status(200).json({ status: "success", data: { followers } });
  } catch (err) { next(err); }
};

exports.getFollowing = async (req, res, next) => {
  try {
    const following = await Follow.find({ follower: req.params.userId }).populate("following", "username photoUrl").sort({ createdAt: -1 });
    res.status(200).json({ status: "success", data: { following } });
  } catch (err) { next(err); }
};

// ── Posts ─────────────────────────────────────────────────────────────────────
const populatePost = (q) =>
  q.populate("user", "username photoUrl isVerified")
   .populate("game", "gameType stakeAmount status winner player1 player2")
   .populate("comments.user", "username photoUrl");

// POST /api/profile/posts  (multipart: image?) { content }
exports.createPost = async (req, res, next) => {
  try {
    const content = (req.body.content || "").trim();
    if (!content && !req.file) throw new AppError("Write something or attach an image.", 400);

    let imageUrl = null;
    if (req.file) {
      if (!req.file.buffer) throw new AppError("Uploaded file is invalid.", 400);
      const url = await uploadBuffer(req.file.buffer, "wevo/posts");
      if (typeof url !== "string" || !url.startsWith("http")) {
        throw new AppError("Image upload failed — no URL returned.", 502);
      }
      imageUrl = url;
    }

    const post = await Post.create({
      user: req.user._id, content: content || null, imageUrl,
    });
    await post.populate("user", "username photoUrl isVerified");
    res.status(201).json({ status: "success", data: { post: withLiked(post, req.user._id) } });
  } catch (err) { next(err); }
};

// GET /api/profile/feed
exports.getFeed = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const following = await Follow.find({ follower: req.user._id }).select("following");
    const ids = [req.user._id, ...following.map((f) => f.following)];
    const filter = { user: { $in: ids } };
    const [posts, total] = await Promise.all([
      populatePost(Post.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)),
      Post.countDocuments(filter),
    ]);
    res.status(200).json({ status: "success", data: { posts: posts.map((p) => withLiked(p, req.user._id)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } } });
  } catch (err) { next(err); }
};

// GET /api/profile/:userId/posts
exports.getUserPosts = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const skip = (page - 1) * limit;
    const [posts, total] = await Promise.all([
      populatePost(Post.find({ user: userId }).sort({ createdAt: -1 }).skip(skip).limit(limit)),
      Post.countDocuments({ user: userId }),
    ]);
    res.status(200).json({
      status: "success",
      data: { posts: posts.map((p) => withLiked(p, req.user._id)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } },
    });
  } catch (err) { next(err); }
};

// GET /api/profile/posts/:postId
exports.getPost = async (req, res, next) => {
  try {
    const post = await populatePost(Post.findById(req.params.postId));
    if (!post) throw new AppError("Post not found.", 404);
    res.status(200).json({ status: "success", data: { post: withLiked(post, req.user._id) } });
  } catch (err) { next(err); }
};

exports.deletePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) throw new AppError("Post not found.", 404);
    if (post.user.toString() !== req.user._id.toString() && req.user.role === "PLAYER") throw new AppError("You cannot delete this post.", 403);
    await post.deleteOne();
    res.status(200).json({ status: "success", message: "Post deleted." });
  } catch (err) { next(err); }
};

exports.likePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) throw new AppError("Post not found.", 404);
    const alreadyLiked = post.likes.some((id) => id.toString() === req.user._id.toString());
    if (alreadyLiked) post.likes.pull(req.user._id); else post.likes.addToSet(req.user._id);
    await post.save();
    if (!alreadyLiked && post.user.toString() !== req.user._id.toString()) {
      await notifService.send(post.user, {
        type: "LIKE", title: "New like", body: `${req.user.username} liked your post.`, data: { postId: post._id },
      });
    }
    res.status(200).json({ status: "success", data: { liked: !alreadyLiked, likeCount: post.likes.length } });
  } catch (err) { next(err); }
};

exports.commentPost = async (req, res, next) => {
  try {
    const content = (req.body.content || "").trim();
    if (!content) throw new AppError("Comment content is required.", 400);
    const post = await Post.findById(req.params.postId);
    if (!post) throw new AppError("Post not found.", 404);
    post.comments.push({ user: req.user._id, content: content.slice(0, 500) });
    await post.save();
    const newComment = post.comments[post.comments.length - 1];
    if (post.user.toString() !== req.user._id.toString()) {
      await notifService.send(post.user, {
        type: "COMMENT", title: "New comment", body: `${req.user.username} commented: “${content.slice(0, 80)}”`, data: { postId: post._id },
      });
    }
    res.status(201).json({ status: "success", data: { comment: newComment, commentCount: post.comments.length } });
  } catch (err) { next(err); }
};

exports.getComments = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.postId).populate("comments.user", "username photoUrl");
    if (!post) throw new AppError("Post not found.", 404);
    res.status(200).json({ status: "success", data: { comments: post.comments } });
  } catch (err) { next(err); }
};

exports.sharePost = async (req, res, next) => {
  try {
    const post = await Post.findByIdAndUpdate(req.params.postId, { $inc: { shareCount: 1 } }, { new: true });
    if (!post) throw new AppError("Post not found.", 404);
    res.status(200).json({ status: "success", data: { shareCount: post.shareCount } });
  } catch (err) { next(err); }
};