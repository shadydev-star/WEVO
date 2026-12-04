// src/utils/withTransaction.js
// Runs `work(session)` inside a MongoDB transaction when the server supports it
// (Atlas / replica set). On a standalone local mongod it runs `work(undefined)`
// so development still works. All money moves also use conditional updates,
// so balances can never go negative either way.
const mongoose = require("mongoose");

let supported = null;

async function detect() {
  if (supported !== null) return supported;
  if (process.env.MONGO_TRANSACTIONS === "true") return (supported = true);
  if (process.env.MONGO_TRANSACTIONS === "false") return (supported = false);
  try {
    const admin = mongoose.connection.db.admin();
    let info;
    try { info = await admin.command({ hello: 1 }); }
    catch { info = await admin.command({ isMaster: 1 }); }
    supported = Boolean(info.setName) || info.msg === "isdbgrid";
  } catch {
    supported = false;
  }
  return supported;
}

exports.runInTransaction = async (work) => {
  if (!(await detect())) return work(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    session.endSession();
  }
};
