// src/server.js
require("dotenv").config();

const required = ["MONGO_URI", "JWT_SECRET", "JWT_REFRESH_SECRET"];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(", ")}\nCopy .env.example to .env and fill them in.`);
  process.exit(1);
}

const http = require("http");
const app = require("./app");
const connectDB = require("./config/db");
const { initSocket } = require("./sockets");
const logger = require("./utils/logger");
const scheduler = require("./services/scheduler.service");

const PORT = process.env.PORT || 5000;

const start = async () => {
  await connectDB();
  const httpServer = http.createServer(app);
  initSocket(httpServer);
  httpServer.listen(PORT, "0.0.0.0", () => {
    logger.info(`🚀 WEVO server running on port ${PORT}`);
    logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
  });

  scheduler.start();

  const shutdown = (sig) => {
    logger.info(`${sig} received — shutting down`);
    scheduler.stop();
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

start();

process.on("unhandledRejection", (err) => {
  logger.error(`Unhandled Rejection: ${err?.stack || err}`);
});
