// src/middleware/errorHandler.js
const logger = require("../utils/logger");

const normalise = (err) => {
  if (err.name === "ValidationError" && err.errors) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return { statusCode: 422, message: messages.join(", ") };
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "value";
    return { statusCode: 409, message: `${field} is already taken` };
  }
  if (err.name === "CastError") {
    return { statusCode: 400, message: `Invalid ${err.path}: ${err.value}` };
  }
  if (err.name === "MulterError") {
    return {
      statusCode: err.code === "LIMIT_FILE_SIZE" ? 413 : 400,
      message: err.code === "LIMIT_FILE_SIZE" ? "Image is too large (max 5MB)" : err.message,
    };
  }
  if (err.message === "Only image files are allowed") {
    return { statusCode: 415, message: err.message };
  }
  return { statusCode: err.statusCode || 500, message: err.message || "Internal Server Error" };
};

exports.errorHandler = (err, req, res, next) => {
  const { statusCode, message } = normalise(err);

  if (statusCode >= 500) {
    logger.error(`[${req.method}] ${req.originalUrl} → ${err.stack || err.message}`);
  }

  res.status(statusCode).json({
    success: false,
    status: "error",
    error: statusCode >= 500 && process.env.NODE_ENV === "production" ? "Internal Server Error" : message,
    ...(process.env.NODE_ENV === "development" && statusCode >= 500 && { stack: err.stack }),
  });
};
