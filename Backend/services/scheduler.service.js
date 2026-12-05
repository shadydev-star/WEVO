// Lightweight in-process scheduler (no cron dependency).
// Every minute: remind registered players that an event starts within REMINDER_MINUTES.
const { Server, EventRegistration, EventReminder } = require("../models");
const notify = require("./notification.service");
const payments = require("./payment.service");
const logger = require("../utils/logger");

const REMINDER_MINUTES = Number(process.env.EVENT_REMINDER_MINUTES || 15);
const TICK_MS = 60 * 1000;

async function remindUpcomingEvents(now = new Date()) {
  const until = new Date(now.getTime() + REMINDER_MINUTES * 60 * 1000);
  const servers = await Server.find({ "events.scheduledAt": { $gt: now, $lte: until } }).select("name events");
  let sent = 0;
  for (const server of servers) {
    for (const ev of server.events) {
      if (!(ev.scheduledAt > now && ev.scheduledAt <= until)) continue;
      try {
        await EventReminder.create({ event: ev._id, kind: "15M" });     // unique index: only one instance wins
      } catch (e) {
        if (e.code === 11000) continue;                                  // already reminded
        throw e;
      }
      const regs = await EventRegistration.find({ event: ev._id }).select("user");
      const mins = Math.max(1, Math.round((ev.scheduledAt - now) / 60000));
      await notify.sendMany(regs.map((r) => r.user), {
        type: "SERVER_EVENT",
        title: `${ev.title} starts in ${mins} min`,
        body: `${server.name} · get ready to play.`,
        data: { serverId: String(server._id), eventId: String(ev._id) },
      });
      sent += regs.length;
    }
  }
  return sent;
}

let timer = null;
exports.remindUpcomingEvents = remindUpcomingEvents;
exports.start = () => {
  if (timer || process.env.SCHEDULER_ENABLED === "false") return;
  const tick = () => Promise.all([remindUpcomingEvents(), payments.reconcilePending()]).catch((e) => logger.error(`Scheduler error: ${e.message}`));
  timer = setInterval(tick, TICK_MS);
  timer.unref();
  tick();
  logger.info(`⏰ Scheduler started (event reminders ${REMINDER_MINUTES} min before start)`);
};
exports.stop = () => { clearInterval(timer); timer = null; };
