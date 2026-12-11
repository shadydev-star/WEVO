// src/app.js
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const authRoutes = require("./routes/auth.routes");
const profileRoutes = require("./routes/profile.routes");
const coinRoutes = require("./routes/coin.routes");
const gameRoutes = require("./routes/game.routes");
const chatRoutes = require("./routes/chat.routes");
const serverRoutes = require("./routes/server.routes");
const notificationRoutes = require("./routes/notification.routes");
const moderationRoutes = require("./routes/moderation.routes");
const adsRoutes = require("./routes/ads.routes");
const { errorHandler } = require("./middleware/errorHandler");

const app = express();

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

// Allow the mobile / web client to load uploaded images from this API
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(",") || "*", credentials: true }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: "Too many requests, please try again later." },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30,
  message: { success: false, error: "Too many auth attempts, please try again later." },
});

// Skip JSON parsing for the Paystack webhook — it verifies a signature over the raw body
app.use((req, res, next) => {
  if (req.path === "/api/coins/paystack/webhook") return next();
  express.json({ limit: "10mb" })(req, res, next);
});
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

// Uploaded avatars / screenshots / post images
app.use("/uploads", express.static(path.join(process.cwd(), "uploads"), { maxAge: "7d" }));

app.get("/health", (req, res) =>
  res.json({ success: true, status: "ok", timestamp: new Date().toISOString() })
);

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/profile", apiLimiter, profileRoutes);
app.use("/api/coins", apiLimiter, coinRoutes);
app.use("/api/game", apiLimiter, gameRoutes);
app.use("/api/chat", apiLimiter, chatRoutes);
app.use("/api/server", apiLimiter, serverRoutes);
app.use("/api/notifications", apiLimiter, notificationRoutes);
app.use("/api/moderation", apiLimiter, moderationRoutes);
app.use("/api/ads", apiLimiter, adsRoutes);

app.use((req, res) => res.status(404).json({ success: false, error: `Cannot ${req.method} ${req.originalUrl}` }));
app.use(errorHandler);

module.exports = app;
