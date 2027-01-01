// src/routes/auth.routes.js
const router = require("express").Router();
const ctrl = require("../controllers/auth.controller");
const { authenticate } = require("../middleware/auth");

// Public
router.post("/register", ctrl.register);
router.post("/login", ctrl.login);
router.post("/refresh", ctrl.refresh);
router.post("/forgot-password", ctrl.forgotPassword);
router.post("/reset-password", ctrl.resetPassword);

// Protected
router.get("/me", authenticate, ctrl.me);
router.post("/logout", authenticate, ctrl.logout);
router.post("/change-password", authenticate, ctrl.changePassword);
router.post("/pin", authenticate, ctrl.setPin);
router.post("/2fa/setup", authenticate, ctrl.setup2FA);
router.post("/2fa/enable", authenticate, ctrl.enable2FA);
router.post("/2fa/disable", authenticate, ctrl.disable2FA);

module.exports = router;