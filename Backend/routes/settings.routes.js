const router = require("express").Router();
const ctrl = require("../controllers/settings.controller");
const { authenticate } = require("../middleware/auth");

router.use(authenticate);
router.get("/", ctrl.get);
router.patch("/", ctrl.update);

router.post("/pin", ctrl.setPin);
router.delete("/pin", ctrl.removePin);
router.post("/pin/verify", ctrl.verifyPin);

router.post("/2fa/setup", ctrl.setup2FA);
router.post("/2fa/enable", ctrl.enable2FA);
router.post("/2fa/disable", ctrl.disable2FA);

router.post("/blocked/:userId", ctrl.block);
router.delete("/blocked/:userId", ctrl.unblock);

router.post("/push-token", ctrl.registerPushToken);
router.delete("/push-token", ctrl.removePushToken);

router.post("/delete-account", ctrl.deleteAccount);
module.exports = router;
