// src/server.js
require("dotenv").config();
const http = require("http");
const mongoose = require("mongoose");
const app = require("./app");
const connectDB = require("./config/db");
const { initSocket } = require("./sockets");
const logger = require("./utils/logger");

const PORT = process.env.PORT || 5000;

const start = async () => {
  for (const key of ["MONGO_URI", "JWT_SECRET", "JWT_REFRESH_SECRET"]) {
    if (!process.env[key]) {
      logger.error(`Missing required environment variable: ${key} (copy .env.example to .env)`);
      process.exit(1);
    }
  }

  await connectDB();

  const httpServer = http.createServer(app);
  initSocket(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    logger.info(`🚀 WEVO Server running on port ${PORT}`);
    logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received — shutting down`);
    httpServer.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

start();

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
  process.exit(1);
});
