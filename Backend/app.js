// src/app.js
const express   = require("express");
const cors      = require("cors");
const helmet    = require("helmet");
const morgan    = require("morgan");
const path      = require("path");
const rateLimit = require("express-rate-limit");

const { errorHandler } = require("./middleware/errorHandler");
const { uploadDir } = require("./middleware/upload");

const app = express();
app.set("trust proxy", 1);

// cross-origin resource policy must allow images to load in the mobile / web app
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

const origins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()) : "*";
app.use(cors({ origin: origins, credentials: origins !== "*" }));

const limiter = (max, windowMs = 15 * 60 * 1000) =>
  rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false,
    message: { status: "error", success: false, error: "Too many requests, please try again later.", message: "Too many requests, please try again later." } });

// keep the raw bytes: Paystack signs the exact request body
app.use(express.json({ limit: "2mb", verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true }));
// Express 5 leaves req.body undefined for body-less requests (e.g. POST /accept) — normalise it.
app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });
if (process.env.NODE_ENV !== "test") app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

app.get("/health", (req, res) => res.json({ success: true, status: "ok", timestamp: new Date().toISOString() }));

// uploaded avatars / screenshots / post images
app.use("/uploads", express.static(uploadDir, { maxAge: "7d", index: false }));

const api = (p, mw, routes) => app.use(`/api/${p}`, mw, require(`./routes/${routes}`));
const apiLimit = limiter(Number(process.env.API_RATE_LIMIT || 600));
api("auth", limiter(Number(process.env.AUTH_RATE_LIMIT || 40)), "auth.routes");
api("profile", apiLimit, "profile.routes");
api("settings", apiLimit, "settings.routes");
api("coins", apiLimit, "coin.routes");
app.use("/api/payments", require("./routes/payment.routes"));
api("game", apiLimit, "game.routes");
api("chat", apiLimit, "chat.routes");
api("conversations", apiLimit, "conversation.routes");
api("server", apiLimit, "server.routes");
api("ads", apiLimit, "ad.routes");
api("notifications", apiLimit, "notification.routes");
api("moderation", apiLimit, "moderation.routes");

app.use((req, res) => res.status(404).json({ status: "error", success: false, error: `Cannot ${req.method} ${req.originalUrl}`, message: `Cannot ${req.method} ${req.originalUrl}` }));
app.use(errorHandler);

module.exports = app;
