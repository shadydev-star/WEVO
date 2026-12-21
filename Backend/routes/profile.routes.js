// src/routes/profile.routes.js
const router = require("express").Router();
const ctrl = require("../controllers/profile.controller");
const { authenticate } = require("../middleware/auth");
const { uploadAvatar, uploadPostImage } = require("../middleware/upload");

router.use(authenticate);

// NOTE: static paths must be declared before "/:userId"
router.get("/me", ctrl.getMe);
router.patch("/me", uploadAvatar, ctrl.updateProfile);
router.post("/me", uploadAvatar, ctrl.updateProfile); // RN multipart fallback (PATCH + FormData is unreliable on RN)
router.get("/search", ctrl.searchUsers);
router.get("/feed", ctrl.getFeed);
router.get("/settings", ctrl.getSettings);
router.patch("/settings", ctrl.updateSettings);
router.get("/blocked", ctrl.getBlocked);
router.post("/posts", uploadPostImage, ctrl.createPost);
router.delete("/posts/:postId", ctrl.deletePost);
router.post("/posts/:postId/like", ctrl.likePost);
router.get("/posts/:postId/comments", ctrl.getComments);
router.post("/posts/:postId/comment", ctrl.commentPost);
router.post("/posts/:postId/share", ctrl.sharePost);
router.get("/posts/:postId", ctrl.getPost);

router.get("/:userId", ctrl.getProfile);
router.post("/:userId/follow", ctrl.followUser);
router.delete("/:userId/follow", ctrl.unfollowUser);
router.post("/:userId/block", ctrl.blockUser);
router.delete("/:userId/block", ctrl.unblockUser);
router.get("/:userId/posts", ctrl.getUserPosts);
router.get("/:userId/followers", ctrl.getFollowers);
router.get("/:userId/following", ctrl.getFollowing);

module.exports = router;