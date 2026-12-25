// scripts/seed.js — creates badges, staff accounts, demo players, app servers and demo rooms.
//   npm run seed          (safe to re-run; existing records are kept)
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { User, Badge, Server, Follow } = require("../models");

const BADGES = [
  { name: "First Blood", description: "Win your first match", iconUrl: "flash", condition: "FIRST_WIN" },
  { name: "Rising Star", description: "Win 10 matches", iconUrl: "star", condition: "WIN_10" },
  { name: "Veteran", description: "Win 50 matches", iconUrl: "shield-checkmark", condition: "WIN_50" },
  { name: "Champion", description: "Win 100 matches", iconUrl: "trophy", condition: "WIN_100" },
  { name: "High Roller", description: "Win a match with a 5,000+ coin stake", iconUrl: "diamond", condition: "HIGH_ROLLER" },
];

const PASSWORD = process.env.SEED_PASSWORD || "Password123!";

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || "coins_app" });
  const hash = await bcrypt.hash(PASSWORD, 12);

  for (const b of BADGES) await Badge.updateOne({ name: b.name }, { $setOnInsert: b }, { upsert: true });

  const people = [
    { username: "admin", email: "admin@wevo.app", role: "ADMIN", coinBalance: 0, isVerified: true },
    { username: "moderator", email: "moderator@wevo.app", role: "MODERATOR", coinBalance: 0, isVerified: true },
    { username: "ShadowGamer", email: "shadow@wevo.app", coinBalance: 25000, bio: "PUBG Mobile grinder. Stakes welcome." },
    { username: "ProKicker99", email: "kicker@wevo.app", coinBalance: 18000, bio: "FIFA on PS5 — rematches anytime." },
    { username: "PoolShark", email: "shark@wevo.app", coinBalance: 12000, bio: "8 Ball Pool, cash tables only." },
    { username: "demo", email: "demo@wevo.app", coinBalance: 10000, bio: "Demo player account." },
  ];
  const users = {};
  for (const p of people) {
    let u = await User.findOne({ email: p.email });
    if (!u) u = await User.create({ ...p, passwordHash: hash });
    users[p.username] = u;
  }

  // ── App-owned servers (the platform's game categories) ──────────────────────
  const appDefs = [
    { name: "PUBG Mobile Arena", gameType: "PUBG_MOBILE", description: "Squad-up and 1v1 custom rooms." },
    { name: "FIFA PS5 Champions", gameType: "FIFA_PS5", description: "Console showdowns, screenshot proof required." },
    { name: "8 Ball Pool Lounge", gameType: "EIGHT_BALL", description: "Quick matches, fair play." },
    { name: "Browser Games Hub", gameType: "ONLINE_BROWSER", description: "Casual browser-game matchups." },
    { name: "Other Games", gameType: "OTHER", description: "Anything else you want to play for coins." },
  ];
  const appServers = {};
  for (const d of appDefs) {
    let s = await Server.findOne({ kind: "APP", gameType: d.gameType });
    if (!s) {
      s = await Server.create({
        ...d,
        kind: "APP",
        isActive: true,
        isPublic: true,
        createdBy: users.admin._id,
        members: [],
      });
    }
    appServers[d.gameType] = s;
  }

  // ── Demo rooms inside the app servers ───────────────────────────────────────
  const roomDefs = [
    { appGame: "PUBG_MOBILE", name: "Lagos PUBG #1", description: "Open room — all stakes welcome.", owner: "ShadowGamer", priv: false },
    { appGame: "PUBG_MOBILE", name: "1v1 Stakes Only", description: "High-stakes 1v1s, screenshot proof required.", owner: "ShadowGamer", priv: true },
    { appGame: "FIFA_PS5", name: "FIFA PS5 Champions Room", description: "Console showdowns, screenshot proof required.", owner: "ProKicker99", priv: false },
    { appGame: "EIGHT_BALL", name: "8 Ball Pool Lounge", description: "Quick matches, fair play.", owner: "PoolShark", priv: false },
  ];
  for (const d of roomDefs) {
    const parent = appServers[d.appGame];
    let room = await Server.findOne({ kind: "ROOM", appServerId: parent._id, name: d.name });
    if (!room) {
      room = await Server.create({
        name: d.name,
        description: d.description,
        kind: "ROOM",
        appServerId: parent._id,
        gameType: parent.gameType,
        isPublic: !d.priv,
        joinCode: d.priv ? require("crypto").randomBytes(4).toString("hex").toUpperCase().slice(0, 6) : null,
        createdBy: users[d.owner]._id,
        members: [users[d.owner]._id, users.demo._id].filter(Boolean),
        events: [{
          title: "Weekend Tournament",
          description: "Winner takes the pot.",
          scheduledAt: new Date(Date.now() + 2 * 24 * 3600 * 1000),
          entryFee: 500,
        }],
      });
    }
  }

  await Follow.updateOne({ follower: users.demo._id, following: users.ShadowGamer._id }, {}, { upsert: true });

  console.log("\n✅ Seed complete. Login with password:", PASSWORD);
  console.log("   admin@wevo.app / moderator@wevo.app / demo@wevo.app / shadow@wevo.app");
  console.log("   App servers:", Object.keys(appServers).join(", "), "\n");
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });