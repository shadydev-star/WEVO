// scripts/seed.js — creates badges, staff accounts, demo players and servers.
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

  const defs = [
    { name: "PUBG Mobile Arena", gameType: "PUBG_MOBILE", description: "Squad-up and 1v1 custom rooms.", owner: "ShadowGamer" },
    { name: "FIFA PS5 Champions", gameType: "FIFA_PS5", description: "Console showdowns, screenshot proof required.", owner: "ProKicker99" },
    { name: "8 Ball Pool Lounge", gameType: "EIGHT_BALL", description: "Quick matches, fair play.", owner: "PoolShark" },
  ];
  for (const d of defs) {
    let s = await Server.findOne({ name: d.name });
    if (!s) {
      s = await Server.create({
        name: d.name, gameType: d.gameType, description: d.description,
        createdBy: users[d.owner]._id, members: Object.values(users).map((u) => u._id),
        events: [{ title: "Weekend Tournament", description: "Winner takes the pot.", scheduledAt: new Date(Date.now() + 2 * 24 * 3600 * 1000), entryFee: 500 }],
      });
    }
  }
  await Follow.updateOne({ follower: users.demo._id, following: users.ShadowGamer._id }, {}, { upsert: true });

  console.log("\n✅ Seed complete. Login with password:", PASSWORD);
  console.log("   admin@wevo.app / moderator@wevo.app / demo@wevo.app / shadow@wevo.app\n");
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
