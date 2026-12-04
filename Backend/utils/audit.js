// src/utils/audit.js — append-only audit trail (moderation decisions, bans, payouts…)
const { AuditLog } = require("../models");
const logger = require("./logger");

exports.audit = async (actorId, action, { target = null, targetType = null, meta = {} } = {}) => {
  try {
    await AuditLog.create({ actor: actorId, action, target, targetType, meta });
  } catch (err) {
    logger.error(`Audit log failed (${action}): ${err.message}`);
  }
};
