// src/sockets/index.js
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const { Message, Game, Server: GameServer, User } = require("../models");
const notifService = require("../services/notification.service");
const logger = require("../utils/logger");

let io;
const online = new Map(); // userId -> connection count

const isPlayer = (game, uid) =>
  game && (game.player1.toString() === uid || (game.player2 && game.player2.toString() === uid));

const typingRoom = (data) => {
  const { gameId, serverId } = data || {};
  if (gameId) return `game:${gameId}`;
  if (serverId) return `server:${serverId}`;
  return null;
};

exports.initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: { origin: process.env.ALLOWED_ORIGINS?.split(",") || "*", credentials: true },
    pingTimeout: 60000, pingInterval: 25000,
  });

  notifService.setIO(io);

  // JWT auth middleware
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("Authentication required"));
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.userId).select("username role isBanned tokenVersion");
      if (!user || user.isBanned || (payload.tv || 0) !== (user.tokenVersion || 0)) throw new Error("bad session");
      socket.userId = String(user._id);
      socket.username = user.username;
      socket.role = user.role;
      next();
    } catch { next(new Error("Invalid or expired token")); }
  });

  io.on("connection", (socket) => {
    logger.info(`[Socket] Connected: ${socket.userId}`);
    online.set(socket.userId, (online.get(socket.userId) || 0) + 1);

    socket.join(`user:${socket.userId}`); // personal notifications
    socket.join("lobby");                 // global "ready to contest" feed

    // ── Rooms (membership verified) ────────────────────────────────────────────
    socket.on("join:game", async ({ gameId }, ack) => {
      try {
        const game = await Game.findById(gameId).select("player1 player2");
        if (!isPlayer(game, socket.userId) && !["MODERATOR", "ADMIN"].includes(socket.role)) return ack?.({ error: "Not allowed" });
        socket.join(`game:${gameId}`);
        ack?.({ success: true });
      } catch { ack?.({ error: "Failed to join" }); }
    });
    socket.on("leave:game", ({ gameId }) => socket.leave(`game:${gameId}`));

    socket.on("join:server", async ({ serverId }, ack) => {
      try {
        const s = await GameServer.findById(serverId).select("members");
        if (!s || !s.members.some((m) => m.toString() === socket.userId)) return ack?.({ error: "Not allowed" });
        socket.join(`server:${serverId}`);
        ack?.({ success: true });
      } catch { ack?.({ error: "Failed to join" }); }
    });
    socket.on("leave:server", ({ serverId }) => socket.leave(`server:${serverId}`));

    // ── Chat ───────────────────────────────────────────────────────────────────
    socket.on("message:send", async (data, ack) => {
      try {
        const { gameId, serverId, content } = data || {};
        const text = (content || "").trim();
        if (!gameId && !serverId) return ack?.({ error: "gameId or serverId required" });
        if (!text) return ack?.({ error: "Message is empty" });
        if (!socket.rooms.has(gameId ? `game:${gameId}` : `server:${serverId}`)) return ack?.({ error: "Join the room first" });

        if (gameId) {
          const game = await Game.findById(gameId).select("status player1 player2");
          if (!game || ["COMPLETED", "CANCELLED"].includes(game.status)) return ack?.({ error: "Chat is closed" });
        }

        const message = await Message.create({
          sender: socket.userId, game: gameId || null, server: serverId || null,
          content: text.slice(0, 2000), messageType: "TEXT",
        });
        await message.populate("sender", "username photoUrl");

        io.to(gameId ? `game:${gameId}` : `server:${serverId}`).emit("message:new", message.toJSON());
        ack?.({ success: true, message: message.toJSON() });
      } catch (err) {
        logger.error(`[Socket] message:send: ${err.message}`);
        ack?.({ error: "Failed to send message" });
      }
    });

    // ── Typing (game + server rooms) ───────────────────────────────────────────
    socket.on("typing:start", (data) => {
      const room = typingRoom(data);
      if (!room || !socket.rooms.has(room)) return;
      socket.to(room).emit("typing:start", { userId: socket.userId, username: socket.username });
    });

    socket.on("typing:stop", (data) => {
      const room = typingRoom(data);
      if (!room || !socket.rooms.has(room)) return;
      socket.to(room).emit("typing:stop", { userId: socket.userId });
    });

    socket.on("disconnect", (reason) => {
      const n = (online.get(socket.userId) || 1) - 1;
      if (n <= 0) {
        online.delete(socket.userId);
        User.findByIdAndUpdate(socket.userId, { lastSeenAt: new Date() }).catch(() => {});
      } else online.set(socket.userId, n);
      logger.info(`[Socket] Disconnected: ${socket.userId} (${reason})`);
    });
  });

  logger.info("[Socket] Socket.io initialised");
  return io;
};

exports.getIO = () => {
  if (!io) throw new Error("Socket.io not initialised yet");
  return io;
};
exports.isOnline = (userId) => online.has(String(userId));