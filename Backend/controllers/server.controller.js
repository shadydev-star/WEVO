// src/controllers/server.controller.js
const crypto = require("crypto");
const { Server, Ready, User } = require("../models");
const AppError = require("../utils/AppError");
const notifService = require("../services/notification.service");

const GAME_TYPES = ["PUBG_MOBILE", "EIGHT_BALL", "FIFA_PS5", "ONLINE_BROWSER", "OTHER"];
const makeCode = () => crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);

const shape = (server, userId) => {
  const json = server.toJSON();
  const isMember = server.members.some((m) => (m._id || m).toString() === userId.toString());
  const isOwner = (server.createdBy._id || server.createdBy).toString() === userId.toString();
  delete json.members;
  delete json.events;
  if (!isOwner) delete json.joinCode; // only the owner sees the invite code
  return { ...json, isMember, isOwner };
};

// GET /api/server?gameType&search&page&limit
exports.listServers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Number(req.query.limit || 20));
    const { gameType, search } = req.query;
    const safe = search ? String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : null;
    const filter = {
      isPublic: true,
      ...(gameType && { gameType }),
      ...(safe && { name: { $regex: safe, $options: "i" } }),
    };
    const [servers, total] = await Promise.all([
      Server.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate("createdBy", "username photoUrl").select("-events"),
      Server.countDocuments(filter),
    ]);
    res.status(200).json({
      status: "success",
      data: { servers: servers.map((s) => shape(s, req.user._id)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } },
    });
  } catch (err) { next(err); }
};

// GET /api/server/my
exports.myServers = async (req, res, next) => {
  try {
    const servers = await Server.find({ members: req.user._id })
      .populate("createdBy", "username photoUrl").select("-events").sort({ createdAt: -1 });
    res.status(200).json({ status: "success", data: { servers: servers.map((s) => shape(s, req.user._id)) } });
  } catch (err) { next(err); }
};

// POST /api/server/create
exports.createServer = async (req, res, next) => {
  try {
    const { name, description, gameType, isPublic, maxPlayers, logoUrl } = req.body;
    if (!name || !gameType) throw new AppError("name and gameType are required.", 400);
    if (!GAME_TYPES.includes(gameType)) throw new AppError("Invalid gameType.", 400);

    const priv = isPublic === false || isPublic === "false";
    const server = await Server.create({
      name, description, gameType, isPublic: !priv,
      joinCode: priv ? makeCode() : null,
      maxPlayers: Math.min(1000, Math.max(2, Number(maxPlayers) || 100)),
      logoUrl, createdBy: req.user._id, members: [req.user._id],
    });
    await server.populate("createdBy", "username photoUrl");
    res.status(201).json({ status: "success", data: { server: { ...shape(server, req.user._id), joinCode: server.joinCode } } });
  } catch (err) { next(err); }
};

// POST /api/server/join  { serverId } | { code }
exports.joinServer = async (req, res, next) => {
  try {
    const { serverId, code } = req.body;
    if (!serverId && !code) throw new AppError("serverId or invite code is required.", 400);

    const server = code
      ? await Server.findOne({ joinCode: String(code).trim().toUpperCase() })
      : await Server.findById(serverId);
    if (!server) throw new AppError(code ? "Invalid invite code." : "Server not found.", 404);
    if (!server.isPublic && !code) throw new AppError("This is a private server. Enter its invite code.", 403);

    const already = server.members.some((m) => m.toString() === req.user._id.toString());
    if (!already) {
      if (server.members.length >= server.maxPlayers) throw new AppError("Server is full.", 400);
      server.members.push(req.user._id);
      await server.save();
    }
    res.status(200).json({
      status: "success",
      data: { message: `Joined ${server.name}.`, serverId: server._id, name: server.name, memberCount: server.members.length },
    });
  } catch (err) { next(err); }
};

// GET /api/server/events/upcoming
exports.upcomingEvents = async (req, res, next) => {
  try {
    const servers = await Server.find({ $or: [{ isPublic: true }, { members: req.user._id }], "events.scheduledAt": { $gt: new Date() } })
      .select("name events members");
    const now = new Date();
    const events = [];
    for (const s of servers) {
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

// ── Ready to Contest ──────────────────────────────────────────────────────────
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

// GET /api/server/:serverId
exports.getServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId).populate("createdBy", "username photoUrl");
    if (!server) throw new AppError("Server not found.", 404);
    const member = server.members.some((m) => m.toString() === req.user._id.toString());
    if (!server.isPublic && !member && req.user.role === "PLAYER") throw new AppError("This is a private server.", 403);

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
    const server = await Server.findById(req.params.serverId).select("members isPublic");
    if (!server) throw new AppError("Server not found.", 404);
    const total = server.members.length;
    const ids = server.members.slice((page - 1) * limit, page * limit);
    const members = await User.find({ _id: { $in: ids }, isBanned: false }).select("username photoUrl isVerified isPremium");
    res.status(200).json({ status: "success", data: { members, pagination: { page, limit, total } } });
  } catch (err) { next(err); }
};

// POST /api/server/:serverId/event  { title, description?, scheduledAt, entryFee? }
exports.createEvent = async (req, res, next) => {
  try {
    const { title, description, scheduledAt, entryFee } = req.body;
    if (!title || !scheduledAt) throw new AppError("title and scheduledAt are required.", 400);
    const when = new Date(scheduledAt);
    if (isNaN(when.getTime()) || when < new Date()) throw new AppError("scheduledAt must be a future date.", 400);

    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.createdBy.toString() !== req.user._id.toString() && req.user.role === "PLAYER") {
      throw new AppError("Only the server owner can schedule events.", 403);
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
    const event = server.events.id(req.params.eventId);
    if (!event) throw new AppError("Event not found.", 404);
    if (event.scheduledAt < new Date()) throw new AppError("This event has already started.", 400);
    if (!server.members.some((m) => m.toString() === req.user._id.toString())) throw new AppError("Join the server to register.", 403);

    const registered = event.attendees.some((a) => a.toString() === req.user._id.toString());
    if (registered) event.attendees.pull(req.user._id); else event.attendees.addToSet(req.user._id);
    await server.save();
    res.status(200).json({ status: "success", data: { registered: !registered, attendeeCount: event.attendees.length } });
  } catch (err) { next(err); }
};

// DELETE /api/server/:serverId/leave
exports.leaveServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.createdBy.toString() === req.user._id.toString()) {
      throw new AppError("Server owner cannot leave. Delete the server instead.", 400);
    }
    await Server.findByIdAndUpdate(req.params.serverId, { $pull: { members: req.user._id } });
    res.status(200).json({ status: "success", data: { message: "Left server successfully." } });
  } catch (err) { next(err); }
};

// DELETE /api/server/:serverId
exports.deleteServer = async (req, res, next) => {
  try {
    const server = await Server.findById(req.params.serverId);
    if (!server) throw new AppError("Server not found.", 404);
    if (server.createdBy.toString() !== req.user._id.toString() && req.user.role !== "ADMIN") {
      throw new AppError("Only the owner can delete this server.", 403);
    }
    await server.deleteOne();
    res.status(200).json({ status: "success", data: { message: "Server deleted." } });
  } catch (err) { next(err); }
};
