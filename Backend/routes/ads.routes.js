// src/routes/ads.routes.js
const router = require("express").Router();
const ctrl = require("../controllers/ads.controller");
const { authenticate } = require("../middleware/auth");

router.use(authenticate);

router.get("/pricing", ctrl.pricing);
router.get("/mine", ctrl.myAds);
router.get("/", ctrl.listAds);
router.post("/", ctrl.createAd);
router.post("/:id/click", ctrl.clickAd);

module.exports = router;
