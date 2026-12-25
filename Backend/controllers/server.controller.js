// src/controllers/server.controller.js
const crypto = require("crypto");
const { Server, Ready, User } = require("../models");
const AppError = require("../utils/AppError");
const notifService = require("../services/notification.service");

const GAME_TYPES = ["PUBG_MOBILE", "EIGHT_BALL", "FIFA_PS5", "ONLINE_BROWSER", "OTHER"];
const makeCode = () => crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);

const isAdmin = (user) => user.role === "ADMIN";
const isOwner = (server, userId) => (server.createdBy._id || server.createdBy).toString() === userId.toString();

/**
 * Shape a server/room for the client.
 * APP servers: isMember always true (open), isOwner false for everyone.
 * ROOMs: isMember/isOwner computed from members/createdBy.
 */
const shape = (server, userId) => {
  const json = server.toJSON();
  const app = json.kind === "APP";
  const member = app
    ? true
    : server.members.some((m) => (m._id || m).toString() === userId.toString());
  const owner = app ? false : isOwner(server, userId);
  delete json.members;
  delete json.events;
  if (!owner) delete json.joinCode;
  return { ...json, isMember: member, isOwner: owner };
};

// ── App servers (platform-owned) ─────────────────────────────────────────────

// GET /api/server/app — list the app-owned game servers
exports.listAppServers = async (req, res, next) => {
  try {
    const servers = await Server.find({ kind: "APP", isActive: true })
      .sort({ createdAt: 1 })
      .select("-events -members")
      .populate("createdBy", "username photoUrl");
    res.status(200).json({
      status: "success",
      data: { servers: servers.map((s) => shape(s, req.user._id)) },
    });
  } catch (err) { next(err); }
};

// GET /api/server/app/:appServerId/rooms — rooms inside one app server
exports.listRooms = async (req, res, next) => {
  try {
    const { appServerId } = req.params;
    const appServer = await Server.findOne({ _id: appServerId, kind: "APP" }).select("_id");
    if (!appServer) throw new AppError("Server not found.", 404);

    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const { search } = req.query;
    const safe = search ? String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : null;

    const filter = {
      kind: "ROOM",
      appServerId,
      isPublic: true,
      ...(safe && { name: { $regex: safe, $options: "i" } }),
    };
    const [rooms, total] = await Promise.all([
      Server.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("createdBy", "username photoUrl")
        .select("-events"),
      Server.countDocuments(filter),
    ]);

    res.status(200).json({
      status: "success",
      data: {
        rooms: rooms.map((r) => shape(r, req.user._id)),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) { next(err); }
};

// POST /api/server/app/:appServerId/room — user creates a room inside an app server
exports.createRoom = async (req, res, next) => {
  try {
    const { appServerId } = req.params;
    const appServer = await Server.findOne({ _id: appServerId, kind: "APP", isActive: true });
    if (!appServer) throw new AppError("Server not found.", 404);

    const { name, description, isPublic, maxPlayers } = req.body;
    if (!name || String(name).trim().length < 3) throw new AppError("Room name must be at least 3 characters.", 400);

    const priv = isPublic === false || isPublic === "false";
    const room = await Server.create({
      name: String(name).trim(),
      description: description ? String(description).slice(0, 500) : null,
      kind: "ROOM",
      appServerId,
      gameType: appServer.gameType,
      isPublic: !priv,
      joinCode: priv ? makeCode() : null,
      maxPlayers: Math.min(1000, Math.max(2, Number(maxPlayers) || 100)),
      createdBy: req.user._id,
      members: [req.user._id],
    });
    await room.populate("createdBy", "username photoUrl");
    res.status(201).json({ status: "success", data: { room: shape(room, req.user._id) } });
  } catch (err) { next(err); }
};

// ── Legacy / admin: create a server (APP only via admin, or ROOM without parent) ──
// POST /api/server/create — kept admin-only. Users create rooms via /app/:id/room.
exports.createServer = async (req, res, next) => {
  try {
    if (!isAdmin(req.user)) throw new AppError("Only admins can create servers.", 403);
    const { name, description, gameType, isPublic, maxPlayers, logoUrl } = req.body;
    if (!name || !gameType) throw new AppError("name and gameType are required.", 400);
    if (!GAME_TYPES.includes(gameType)) throw new AppError("Invalid gameType.", 400);

    const priv = isPublic === false || isPublic === "false";
    const server = await Server.create({
      name, description, gameType, kind: "APP", isActive: true,
      isPublic: !priv, joinCode: priv ? makeCode() : null,
      maxPlayers: Math.min(1000, Math.max(2, Number(maxPlayers) || 100)),
      logoUrl, createdBy: req.user._id, members: [],
    });
    await server.populate("createdBy", "username photoUrl");
    res.status(201).json({ status: "success", data: { server: { ...shape(server, req.user._id), joinCode: server.joinCode } } });
  } catch (err) { next(err); }
};

// ── Membership (rooms) ───────────────────────────────────────────────────────

// GET /api/server/my — rooms I'm a member of (app servers excluded)
exports.myServers = async (req, res, next) => {
  try {
    const rooms = await Server.find({ kind: "ROOM", members: req.user._id })
      .populate("createdBy", "username photoUrl")
      .select("-events")
      .sort({ createdAt: -1 });
    res.status(200).json({ status: "success", data: { servers: rooms.map((s) => shape(s, req.user._id)) } });
  } catch (err) { next(err); }
};

// POST /api/server/join  { serverId } | { code } — join a ROOM
exports.joinServer = async (req, res, next) => {
  try {
    const { serverId, code } = req.body;
    if (!serverId && !code) throw new AppError("serverId or invite code is required.", 400);

    const server = code
      ? await Server.findOne({ kind: "ROOM", joinCode: String(code).trim().toUpperCase() })
      : await Server.findById(serverId);
    if (!server) throw new AppError(code ? "Invalid invite code." : "Server not found.", 404);
    if (server.kind !== "ROOM") throw new AppError("You can only join rooms, not app servers.", 400);
    if (!server.isPublic && !code) throw new AppError("This is a private room. Enter its invite code.", 403);

    const already = server.members.some((m) => m.toString() === req.user._id.toString());
    if (!already) {
      if (server.members.length >= server.maxPlayers) throw new AppError("Room is full.", 400);
      server.members.push(req.user._id);
      await server.save();
    }
    res.status(200).json({
      status: "success",
      data: { message: `Joined ${server.name}.`, serverId: server._id, name: server.name, memberCount: server.members.length },
    });
  } catch (err) { next(err); }
};

// DELETE /api/server/:serverId/leave — leave a ROOM
exports.leaveServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.kind !== "ROOM") throw new AppError("You cannot leave an app server.", 400);
    if (server.createdBy.toString() === req.user._id.toString()) {
      throw new AppError("Room owner cannot leave. Delete the room instead.", 400);
    }
    await Server.findByIdAndUpdate(req.params.serverId, { $pull: { members: req.user._id } });
    res.status(200).json({ status: "success", data: { message: "Left room successfully." } });
  } catch (err) { next(err); }
};

// DELETE /api/server/:serverId — only the ROOM owner (or admin) can delete a room
exports.deleteServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.kind === "APP") {
      if (!isAdmin(req.user)) throw new AppError("Only admins can delete app servers.", 403);
    } else if (server.createdBy.toString() !== req.user._id.toString() && !isAdmin(req.user)) {
      throw new AppError("Only the room owner can delete this room.", 403);
    }
    await server.deleteOne();
    res.status(200).json({ status: "success", data: { message: "Deleted." } });
  } catch (err) { next(err); }
};

// ── Room/Server detail ───────────────────────────────────────────────────────

// GET /api/server/:serverId — works for both APP servers (shows rooms separately) and ROOMs
exports.getServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId).populate("createdBy", "username photoUrl");
    if (!server) throw new AppError("Server not found.", 404);

    if (server.kind === "APP") {
      // App server detail: open to everyone; return rooms count + active rooms
      const rooms = await Server.find({ kind: "ROOM", appServerId: server._id, isPublic: true })
        .sort({ createdAt: -1 }).limit(20).select("-events").populate("createdBy", "username photoUrl");
      return res.status(200).json({
        status: "success",
        data: {
          server: { ...shape(server, req.user._id), upcomingEvents: [] },
          rooms: rooms.map((r) => shape(r, req.user._id)),
        },
      });
    }

    // ROOM detail: enforce membership for private rooms
    const member = server.members.some((m) => m.toString() === req.user._id.toString());
    if (!server.isPublic && !member && req.user.role === "PLAYER") throw new AppError("This is a private room.", 403);

    const now = new Date();
    const upcomingEvents = server.events
      .filter((e) => e.scheduledAt > now)
      .sort((a, b) => a.scheduledAt - b.scheduledAt)
      .slice(0, 10)
      .map((e) => ({ ...e.toJSON(), registered: e.attendees.some((a) => a.toString() === req.user._id.toString()) }));

    const base = shape(server, req.user._id);
    res.status(200).json({
      status: "success",
      data: { server: { ...base, joinCode: base.isOwner ? server.joinCode : undefined, upcomingEvents } },
    });
  } catch (err) { next(err); }
};

// GET /api/server/:serverId/members
exports.getMembers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Number(req.query.limit || 50));
    const server = await Server.findById(req.params.serverId).select("members isPublic kind");
    if (!server) throw new AppError("Server not found.", 404);
    if (server.kind === "APP") {
      return res.status(200).json({ status: "success", data: { members: [], pagination: { page, limit, total: 0 } } });
    }
    const total = server.members.length;
    const ids = server.members.slice((page - 1) * limit, page * limit);
    const members = await User.find({ _id: { $in: ids }, isBanned: false }).select("username photoUrl isVerified isPremium");
    res.status(200).json({ status: "success", data: { members, pagination: { page, limit, total } } });
  } catch (err) { next(err); }
};

// ── Events (ROOMs only) ──────────────────────────────────────────────────────

// GET /api/server/events/upcoming — events from public ROOMs + ROOMs I'm in
exports.upcomingEvents = async (req, res, next) => {
  try {
    const rooms = await Server.find({
      kind: "ROOM",
      $or: [{ isPublic: true }, { members: req.user._id }],
      "events.scheduledAt": { $gt: new Date() },
    }).select("name events members");
    const now = new Date();
    const events = [];
    for (const s of rooms) {
      for (const e of s.events) {
        if (e.scheduledAt > now) {
          events.push({
            ...e.toJSON(), serverId: s._id, serverName: s.name,
            registered: e.attendees.some((a) => a.toString() === req.user._id.toString()),
          });
        }
      }
    }
    events.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    res.status(200).json({ status: "success", data: { events: events.slice(0, 20) } });
  } catch (err) { next(err); }
};

// POST /api/server/:serverId/event
exports.createEvent = async (req, res, next) => {
  try {
    const { title, description, scheduledAt, entryFee } = req.body;
    if (!title || !scheduledAt) throw new AppError("title and scheduledAt are required.", 400);
    const when = new Date(scheduledAt);
    if (isNaN(when.getTime()) || when < new Date()) throw new AppError("scheduledAt must be a future date.", 400);

    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.kind !== "ROOM") throw new AppError("Events can only be scheduled in rooms.", 400);
    if (server.createdBy.toString() !== req.user._id.toString() && req.user.role === "PLAYER") {
      throw new AppError("Only the room owner can schedule events.", 403);
    }

    server.events.push({ title, description, scheduledAt: when, entryFee: Math.max(0, Number(entryFee) || 0) });
    await server.save();
    const newEvent = server.events[server.events.length - 1];

    await Promise.all(
      server.members.map((memberId) =>
        notifService.send(memberId, {
          type: "SERVER_EVENT", title: `📅 New event: ${title}`,
          body: `${server.name} has a new event scheduled.`, data: { serverId: server._id, eventId: newEvent._id },
        })
      )
    );
    res.status(201).json({ status: "success", data: { event: newEvent } });
  } catch (err) { next(err); }
};

// POST /api/server/:serverId/event/:eventId/register
exports.registerEvent = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.kind !== "ROOM") throw new AppError("Events can only be registered in rooms.", 400);
    const event = server.events.id(req.params.eventId);
    if (!event) throw new AppError("Event not found.", 404);
    if (event.scheduledAt < new Date()) throw new AppError("This event has already started.", 400);
    if (!server.members.some((m) => m.toString() === req.user._id.toString())) throw new AppError("Join the room to register.", 403);

    const registered = event.attendees.some((a) => a.toString() === req.user._id.toString());
    if (registered) event.attendees.pull(req.user._id); else event.attendees.addToSet(req.user._id);
    await server.save();
    res.status(200).json({ status: "success", data: { registered: !registered, attendeeCount: event.attendees.length } });
  } catch (err) { next(err); }
};

// ── Ready to Contest (room-scoped or lobby) ──────────────────────────────────

// GET /api/server/ready?serverId&gameType
exports.listReady = async (req, res, next) => {
  try {
    const me = await User.findById(req.user._id).select("blockedUsers");
    const filter = {
      expiresAt: { $gt: new Date() },
      user: { $nin: [req.user._id, ...me.blockedUsers] },
      ...(req.query.serverId && { server: req.query.serverId }),
      ...(req.query.gameType && { gameType: req.query.gameType }),
    };
    const ready = await Ready.find(filter).sort({ createdAt: -1 }).limit(30).populate("user", "username photoUrl isVerified");
    res.status(200).json({ status: "success", data: { ready } });
  } catch (err) { next(err); }
};

// POST /api/server/ready  { gameType, stakeAmount, serverId?, minutes? }
exports.setReady = async (req, res, next) => {
  try {
    const { gameType, serverId } = req.body;
    const stakeAmount = Math.max(0, Number(req.body.stakeAmount) || 0);
    const minutes = Math.min(120, Math.max(5, Number(req.body.minutes) || 30));
    if (!GAME_TYPES.includes(gameType)) throw new AppError("A valid gameType is required.", 400);

    if (serverId) {
      const room = await Server.findOne({ _id: serverId, kind: "ROOM" }).select("members");
      if (!room) throw new AppError("Room not found.", 404);
      if (!room.members.some((m) => m.toString() === req.user._id.toString())) {
        throw new AppError("Join the room to go ready there.", 403);
      }
    }

    const entry = await Ready.findOneAndUpdate(
      { user: req.user._id },
      { user: req.user._id, gameType, stakeAmount, server: serverId || null, expiresAt: new Date(Date.now() + minutes * 60000) },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await entry.populate("user", "username photoUrl isVerified");

    notifService.emit(serverId ? `server:${serverId}` : "lobby", "player:ready", entry.toJSON());
    res.status(200).json({ status: "success", data: { ready: entry } });
  } catch (err) { next(err); }
};

// DELETE /api/server/ready
exports.clearReady = async (req, res, next) => {
  try {
    await Ready.deleteOne({ user: req.user._id });
    notifService.emit("lobby", "player:unready", { userId: req.user._id });
    res.status(200).json({ status: "success", data: { message: "No longer ready." } });
  } catch (err) { next(err); }
};