// src/utils/mailer.js
let transporter = null;

async function getTransporter() {
  if (transporter) return transporter;
  const nodemailer = require("nodemailer");
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return transporter;
}

exports.sendMail = async ({ to, subject, text, html }) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    console.log(`[mailer] SMTP not configured — would send to ${to}: ${subject}\n${text}`);
    return { skipped: true };
  }
  const t = await getTransporter();
  return t.sendMail({ from: process.env.MAIL_FROM || "WEVO <no-reply@wevo.app>", to, subject, text, html });
};