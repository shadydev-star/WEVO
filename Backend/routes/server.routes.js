// src/routes/server.routes.js
const router = require("express").Router();
const ctrl = require("../controllers/server.controller");
const { authenticate } = require("../middleware/auth");

router.use(authenticate);

// Static paths first
router.get("/", ctrl.listServers);
router.get("/my", ctrl.myServers);
router.get("/events/upcoming", ctrl.upcomingEvents);
router.get("/ready", ctrl.listReady);
router.post("/ready", ctrl.setReady);
router.delete("/ready", ctrl.clearReady);
router.post("/create", ctrl.createServer);
router.post("/join", ctrl.joinServer);

router.get("/:serverId", ctrl.getServer);
router.delete("/:serverId", ctrl.deleteServer);
router.get("/:serverId/members", ctrl.getMembers);
router.post("/:serverId/event", ctrl.createEvent);
router.post("/:serverId/event/:eventId/register", ctrl.registerEvent);
router.delete("/:serverId/leave", ctrl.leaveServer);

module.exports = router;
