// src/utils/AppError.js
// Works with BOTH import styles used across the code base:
//   const AppError = require("../utils/AppError");
//   const { AppError } = require("../utils/AppError");
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.name = "AppError";
    Error.captureStackTrace?.(this, this.constructor);
  }
}

module.exports = AppError;
module.exports.AppError = AppError;
module.exports.default = AppError;
