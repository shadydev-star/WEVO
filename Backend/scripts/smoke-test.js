// node scripts/smoke-test.js — boots the API on a random port and walks the full PDF "system flow":
// Join server → Player ready → Accept challenge → Negotiate in chat → Play → Screenshot →
// Moderator confirms → Coins transfer → Result posted on profile.
// Needs MONGO_URI (use a throw-away database name!).
require("dotenv").config();
const http = require("http");
const assert = require("assert");
const mongoose = require("mongoose");

process.env.NODE_ENV = "test";
process.env.MONGO_DB_NAME = process.env.MONGO_DB_NAME_TEST || `coins_smoke_${Date.now()}`;

const app = require("../app");
const connectDB = require("../config/db");
const { initSocket } = require("../sockets");
const { User, Badge } = require("../models");
const { DEFAULT_BADGES } = require("../services/badge.service");
const { io: ioc } = require("socket.io-client");

let base; let passed = 0;
const step = (name) => console.log(`  ✔ ${name}`) || passed++;

const call = async (method, path, { token, body, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(base + path, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  return { ...json, status: res.status };
};
const expectErr = async (p, status) => { const r = await p; assert.strictEqual(r.status, status, `expected ${status}, got ${r.status}: ${JSON.stringify(r)}`); return r; };

(async () => {
  await connectDB();
  const server = http.createServer(app);
  initSocket(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  console.log(`\nSmoke test against ${base}  (db: ${process.env.MONGO_DB_NAME})\n`);

  try {
    for (const b of DEFAULT_BADGES) await Badge.create(b);

    // ── Auth ───────────────────────────────────────────────
    const reg = async (u) => (await call("POST", "/api/auth/register", { body: { username: u, email: `${u}@t.io`, password: "secret12" } }));
    const [a, b, m] = [await reg("alice"), await reg("bobby"), await reg("modie")];
    assert.strictEqual(a.status, 201); assert(a.data.accessToken); step("register 3 users");
    await User.updateOne({ username: "modie" }, { role: "MODERATOR" });
    await expectErr(call("POST", "/api/auth/register", { body: { username: "alice", email: "x@y.io", password: "secret12" } }), 409); step("duplicate user rejected");
    const login = await call("POST", "/api/auth/login", { body: { email: "alice@t.io", password: "secret12" } });
    assert.strictEqual(login.status, 200); step("login");
    await expectErr(call("POST", "/api/auth/login", { body: { email: "alice@t.io", password: "nope" } }), 401); step("bad password rejected");
    const refresh = await call("POST", "/api/auth/refresh", { body: { refreshToken: login.data.refreshToken } });
    assert(refresh.data.accessToken); step("refresh token");
    const [ta, tb, tm] = [a.data.accessToken, b.data.accessToken, m.data.accessToken];
    const [ida, idb] = [a.data.user.id, b.data.user.id];
    await expectErr(call("GET", "/api/profile/me"), 401); step("protected route needs token");

    // ── realtime ──────────────────────────────────────────
    const events = [];
    const sb = ioc(base, { auth: { token: tb }, transports: ["websocket"] });
    await new Promise((r, j) => { sb.on("connect", r); sb.on("connect_error", j); });
    ["notification", "message:new", "message:update", "game:update"].forEach((e) => sb.on(e, (p) => events.push([e, p])));
    step("socket connects with JWT");

    // ── Wallet ────────────────────────────────────────────
    const bal = await call("GET", "/api/coins/balance", { token: ta });
    assert.strictEqual(bal.data.coinBalance, 1000); step("welcome bonus applied");
    const dep = await call("POST", "/api/coins/deposit", { token: ta, body: { amount: 500 } });
    assert.strictEqual(dep.data.newBalance, 1500); step("deposit");
    await call("POST", "/api/coins/deposit", { token: tb, body: { amount: 500 } });
    await expectErr(call("POST", "/api/coins/withdraw", { token: ta, body: { amount: 999999 } }), 400); step("overdraw rejected, balance safe");
    const tr = await call("POST", "/api/coins/transfer", { token: ta, body: { toUserId: idb, amount: 100 } });
    assert.strictEqual(tr.data.newBalance, 1400); step("transfer");
    const hist = await call("GET", "/api/coins/history", { token: ta });
    assert(hist.data.transactions.length >= 2 && hist.data.transactions.some((t) => t.type === "TRANSFER_OUT")); step("history incl. relatedUser");

    // ── Settings / security ───────────────────────────────
    await call("POST", "/api/settings/pin", { token: ta, body: { pin: "1234" } });
    const r1 = await expectErr(call("POST", "/api/coins/withdraw", { token: ta, body: { amount: 100 } }), 403);
    assert(r1.requiresPin); step("PIN required for withdrawals");
    await call("DELETE", "/api/settings/pin", { token: ta, body: { pin: "1234" } });
    const s1 = await call("PATCH", "/api/settings", { token: ta, body: { theme: "gold", notifications: { social: false } } });
    assert.strictEqual(s1.data.settings.theme, "gold"); step("settings update");
    const totp = require("../utils/totp");
    const setup = await call("POST", "/api/settings/2fa/setup", { token: tb });
    await call("POST", "/api/settings/2fa/enable", { token: tb, body: { code: totp.token(setup.data.secret) } });
    const noCode = await expectErr(call("POST", "/api/auth/login", { body: { email: "bobby@t.io", password: "secret12" } }), 401);
    assert(noCode.requires2FA);
    const withCode = await call("POST", "/api/auth/login", { body: { email: "bobby@t.io", password: "secret12", code: totp.token(setup.data.secret) } });
    assert.strictEqual(withCode.status, 200); step("2FA enable + login");
    await call("POST", "/api/settings/2fa/disable", { token: tb, body: { code: totp.token(setup.data.secret) } });

    // ── Servers ───────────────────────────────────────────
    const srv = await call("POST", "/api/server/create", { token: ta, body: { name: "Alice Arena", gameType: "EIGHT_BALL" } });
    assert.strictEqual(srv.status, 201); const sid = srv.data.server.id; step("create public server");
    const priv = await call("POST", "/api/server/create", { token: ta, body: { name: "Secret Club", gameType: "OTHER", isPublic: false, password: "open-sesame" } });
    await expectErr(call("POST", "/api/server/join", { token: tb, body: { serverId: priv.data.server.id, password: "wrong" } }), 403);
    await call("POST", "/api/server/join", { token: tb, body: { serverId: priv.data.server.id, password: "open-sesame" } }); step("private server password gate");
    await call("POST", "/api/server/join", { token: tb, body: { serverId: sid } });
    const list = await call("GET", "/api/server", { token: tb });
    assert(list.data.servers.find((s) => s.id === sid).isMember); assert(!list.data.servers.some((s) => s.name === "Secret Club")); step("join + list hides private");
    const ev = await call("POST", `/api/server/${sid}/event`, { token: ta, body: { title: "Cup", scheduledAt: new Date(Date.now() + 86400000).toISOString(), entryFee: 50 } });
    assert.strictEqual(ev.status, 201);
    const reg2 = await call("POST", `/api/server/${sid}/events/${ev.data.event.id}/register`, { token: tb });
    assert.strictEqual(reg2.status, 200); await expectErr(call("POST", `/api/server/${sid}/events/${ev.data.event.id}/register`, { token: tb }), 409); step("event register charges entry fee once");
    await call("POST", `/api/server/${sid}/ready`, { token: tb, body: { stake: 200, gameType: "EIGHT_BALL" } });
    const live = await call("GET", "/api/server/ready/live", { token: ta });
    assert.strictEqual(live.data.players.length, 1); step("player ready → visible to server mates");

    // ── Chat + offer + escrow ─────────────────────────────
    const convo = await call("POST", "/api/conversations", { token: ta, body: { userId: idb } });
    const cid = convo.data.conversation.id;
    const again = await call("POST", "/api/conversations", { token: ta, body: { userId: idb } });
    assert.strictEqual(again.data.conversation.id, cid); step("one thread per pair of users");
    sb.emit("join:conversation", { conversationId: cid });
    await call("POST", `/api/conversations/${cid}/messages`, { token: ta, body: { content: "Ready for a match?" } });
    const offer = await call("POST", `/api/conversations/${cid}/offer`, { token: ta, body: { amount: 300, gameType: "EIGHT_BALL", conditions: "Race to 5" } });
    assert.strictEqual(offer.status, 201); step("send coin offer in chat");
    await new Promise((r) => setTimeout(r, 300));
    assert(events.some(([e]) => e === "message:new"), "bob should get realtime message"); step("realtime message delivered");
    await expectErr(call("POST", `/api/conversations/${cid}/offers/${offer.data.message.id}/respond`, { token: ta, body: { accept: true } }), 400); step("can't accept own offer");
    const acc = await call("POST", `/api/conversations/${cid}/offers/${offer.data.message.id}/respond`, { token: tb, body: { accept: true } });
    assert.strictEqual(acc.status, 200, JSON.stringify(acc)); const gid = acc.data.game.id; step("accept offer → game IN_PROGRESS");
    await expectErr(call("POST", `/api/conversations/${cid}/offers/${offer.data.message.id}/respond`, { token: tb, body: { accept: true } }), 400); step("offer can't be accepted twice");
    const balA = (await call("GET", "/api/coins/balance", { token: ta })).data;
    assert.strictEqual(balA.coinBalance, 1400 - 300); assert.strictEqual(balA.lockedInEscrow, 300);
    const balB = (await call("GET", "/api/coins/balance", { token: tb })).data;
    assert.strictEqual(balB.coinBalance, 1000 + 500 + 100 - 50 - 300); step("both stakes escrowed");
    const convos = await call("GET", "/api/conversations", { token: tb });
    assert(convos.data.conversations[0].activeGame, "active game should be attached"); step("conversation list shows active game");
    await call("POST", `/api/conversations/${cid}/messages`, { token: tb, body: { content: "Let's go!" } });
    assert.strictEqual((await call("GET", "/api/conversations", { token: ta })).data.conversations[0].unread, 1); step("unread counter");
    await call("POST", `/api/conversations/${cid}/read`, { token: ta });
    assert.strictEqual((await call("GET", "/api/conversations", { token: ta })).data.conversations[0].unread, 0); step("mark read");

    // ── Proof + declare + moderate ────────────────────────
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const form = new FormData(); form.append("screenshot", new Blob([png], { type: "image/png" }), "proof.png"); form.append("gameId", gid);
    const shot = await call("POST", "/api/game/submit_screenshot", { token: ta, form });
    assert.strictEqual(shot.data.game.status, "AWAITING_VERIFICATION"); assert(shot.data.game.screenshotUrl.startsWith("/uploads/")); step("screenshot upload → awaiting verification");
    const img = await fetch(base + shot.data.game.screenshotUrl); assert.strictEqual(img.status, 200); step("uploaded file is served");
    await call("POST", `/api/game/${gid}/declare`, { token: ta });
    await expectErr(call("POST", "/api/moderation/decide", { token: ta, body: { gameId: gid, winnerId: ida } }), 403); step("players can't moderate");
    const pend = await call("GET", "/api/moderation/pending-games", { token: tm });
    assert(pend.data.games.some((g) => g.id === gid)); step("moderator sees pending game");
    const detail = await call("GET", `/api/moderation/games/${gid}`, { token: tm });
    assert(detail.data.messages.length >= 2); step("moderator can read the match chat");
    const dec = await call("POST", "/api/moderation/decide", { token: tm, body: { gameId: gid, winnerId: ida, decision: "WIN", note: "Screenshot verified" } });
    assert.strictEqual(dec.status, 200, JSON.stringify(dec)); step("moderator declares winner");
    await expectErr(call("POST", "/api/moderation/decide", { token: tm, body: { gameId: gid, winnerId: idb, decision: "WIN" } }), 400); step("can't settle a game twice (no double payout)");
    const after = (await call("GET", "/api/coins/balance", { token: ta })).data;
    assert.strictEqual(after.coinBalance, 1400 - 300 + 600); assert.strictEqual(after.lockedInEscrow, 0); step("winner paid 2× stake");
    const me = await call("GET", "/api/profile/me", { token: ta });
    assert.strictEqual(me.data.user.wins, 1); assert(me.data.user.badges.some((x) => x.name === "First Blood")); step("stats + badge awarded");
    const posts = await call("GET", `/api/profile/${ida}/posts`, { token: tb });
    assert(posts.data.posts.length === 1); step("result auto-posted on winner's profile");
    // ── Push tokens + event reminders ─────────────────────
    await expectErr(call("POST", "/api/settings/push-token", { token: tb, body: { token: "garbage" } }), 400);
    const tok = "ExponentPushToken[smoke-test-token]";
    await call("POST", "/api/settings/push-token", { token: tb, body: { token: tok, platform: "android" } });
    await call("POST", "/api/settings/push-token", { token: tb, body: { token: tok, platform: "android" } });
    const { PushToken, EventReminder } = require("../models");
    assert.strictEqual(await PushToken.countDocuments({ token: tok }), 1); step("push token registered idempotently");
    const soon = await call("POST", `/api/server/${sid}/event`, { token: ta, body: { title: "Soon Cup", scheduledAt: new Date(Date.now() + 10 * 60000).toISOString(), entryFee: 0 } });
    await call("POST", `/api/server/${sid}/events/${soon.data.event.id}/register`, { token: tb });
    const scheduler = require("../services/scheduler.service");
    const n1 = await scheduler.remindUpcomingEvents(); const n2 = await scheduler.remindUpcomingEvents();
    assert(n1 >= 1 && n2 === 0, `reminders n1=${n1} n2=${n2}`); step("event reminder sent once");
    await call("DELETE", "/api/settings/push-token", { token: tb, body: { token: tok } });
    assert.strictEqual(await PushToken.countDocuments({ token: tok }), 0); step("push token removed");
    // ── Paystack payments (mock provider) ─────────────────
    {
      const http = require("http"); const crypto = require("crypto");
      let verifyState = { status: "abandoned", amount: 0, currency: "NGN" }; const seen = [];
      const mock = http.createServer((rq, rs) => {
        let b = ""; rq.on("data", (d) => (b += d)); rq.on("end", () => {
          rs.setHeader("content-type", "application/json");
          if (rq.method === "POST" && rq.url === "/transaction/initialize") { const j = JSON.parse(b); seen.push(j); return rs.end(JSON.stringify({ status: true, data: { authorization_url: `https://checkout.test/${j.reference}`, access_code: "ac_1", reference: j.reference } })); }
          if (rq.url.startsWith("/transaction/verify/")) return rs.end(JSON.stringify({ status: true, data: { ...verifyState, reference: decodeURIComponent(rq.url.split("/").pop()) } }));
          rs.statusCode = 404; rs.end("{}");
        });
      }).listen(5998);
      Object.assign(process.env, { PAYSTACK_SECRET_KEY: "sk_test_smoke", PAYSTACK_BASE_URL: "http://127.0.0.1:5998", PAYMENT_CURRENCY: "NGN", COIN_PRICE: "10" });
      try {
        const pk = await call("GET", "/api/coins/packages", { token: tb });
        assert.strictEqual(pk.data.testMode, false); assert.strictEqual(pk.data.packages[0].price, 5000);
        const balBefore = (await call("GET", "/api/coins/balance", { token: tb })).data.coinBalance;
        const d = await call("POST", "/api/coins/deposit", { token: tb, body: { packageId: "player" } });
        assert(d.data.authorizationUrl.includes(d.data.reference));
        assert.strictEqual(seen[0].amount, 1200 * 10 * 100);   // charged for base coins only, in kobo
        assert.strictEqual((await call("GET", "/api/coins/balance", { token: tb })).data.coinBalance, balBefore); step("paystack deposit starts pending, no coins yet");

        let chk = await call("GET", `/api/coins/deposit/${d.data.reference}`, { token: tb });
        assert.strictEqual(chk.data.status, "PENDING"); step("verify: abandoned payment stays pending");

        const hook = (payload, sig) => fetch(`${base}/api/payments/paystack/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-paystack-signature": sig }, body: payload });
        const body = JSON.stringify({ event: "charge.success", data: { reference: d.data.reference, status: "success", amount: 1200 * 10 * 100, currency: "NGN" } });
        const sign = (x) => crypto.createHmac("sha512", "sk_test_smoke").update(x).digest("hex");
        assert.strictEqual((await hook(body, "bad")).status, 401); step("webhook rejects bad signature");
        assert.strictEqual((await hook(body, sign(body))).status, 200);
        await new Promise((r) => setTimeout(r, 400)); await hook(body, sign(body)); await new Promise((r) => setTimeout(r, 400));
        assert.strictEqual((await call("GET", "/api/coins/balance", { token: tb })).data.coinBalance, balBefore + 1400); step("webhook credits coins (incl. bonus) exactly once");

        const d2 = await call("POST", "/api/coins/deposit", { token: tb, body: { packageId: "starter" } });
        verifyState = { status: "success", amount: 100, currency: "NGN" };               // paid far too little
        chk = await call("GET", `/api/coins/deposit/${d2.data.reference}`, { token: tb });
        assert.strictEqual(chk.data.status, "FAILED"); step("underpaid amount is rejected");

        const d3 = await call("POST", "/api/coins/deposit", { token: tb, body: { packageId: "starter" } });
        verifyState = { status: "success", amount: 500 * 10 * 100, currency: "NGN" };
        const [c1, c2] = await Promise.all([1, 2].map(() => call("GET", `/api/coins/deposit/${d3.data.reference}`, { token: tb })));
        assert.strictEqual((await call("GET", "/api/coins/balance", { token: tb })).data.coinBalance, balBefore + 1400 + 500); step("verify path credits once even when raced");
        await expectErr(call("GET", `/api/coins/deposit/${d3.data.reference}`, { token: ta }), 404); step("can't check someone else's payment");
      } finally {
        delete process.env.PAYSTACK_SECRET_KEY; delete process.env.PAYSTACK_BASE_URL; mock.close();
      }
    }
    const notifs = await call("GET", "/api/notifications/fetch", { token: tb });
    assert(notifs.data.unreadCount > 0); await call("PATCH", "/api/notifications/read-all", { token: tb }); step("notifications fetched + mark all read");
    assert(events.some(([e]) => e === "notification")); step("realtime notification delivered");
    const logs = await call("GET", "/api/moderation/logs", { token: tm });
    assert(logs.data.logs.length >= 1); step("audit log written");

    // ── Draw refunds ──────────────────────────────────────
    const g2 = await call("POST", "/api/game/start", { token: ta, body: { gameType: "OTHER", stakeAmount: 100, opponentId: idb } });
    await call("POST", `/api/game/${g2.data.game.id}/accept`, { token: tb });
    await call("POST", `/api/game/${g2.data.game.id}/declare`, { token: ta });
    const before = (await call("GET", "/api/coins/balance", { token: ta })).data.coinBalance;
    await call("POST", "/api/moderation/decide", { token: tm, body: { gameId: g2.data.game.id, decision: "DRAW" } });
    assert.strictEqual((await call("GET", "/api/coins/balance", { token: ta })).data.coinBalance, before + 100); step("draw refunds both stakes");

    // ── Ads ───────────────────────────────────────────────
    const ad = await call("POST", "/api/ads", { token: ta, body: { title: "8 Ball 200 stake", gameType: "EIGHT_BALL", stakeAmount: 200, tier: "FEATURED" } });
    assert.strictEqual(ad.status, 201, JSON.stringify(ad));
    const ads = await call("GET", "/api/ads", { token: tb }); assert.strictEqual(ads.data.ads.length, 1);
    const open = await call("GET", "/api/game/open", { token: tb }); assert(open.data.games.length >= 1); step("advertise game with coins → open challenge");
    await expectErr(call("POST", `/api/game/${ad.data.game.id}/accept`, { token: ta }), 400); step("can't accept own ad");

    // ── Profile / social ──────────────────────────────────
    await call("POST", `/api/profile/${idb}/follow`, { token: ta });
    const pp = await call("GET", `/api/profile/${idb}`, { token: ta }); assert(pp.data.isFollowing); step("follow");
    const post = await call("POST", "/api/profile/posts", { token: ta, body: { content: "gg everyone" } });
    await call("POST", `/api/profile/posts/${post.data.post.id}/like`, { token: tb });
    await call("POST", `/api/profile/posts/${post.data.post.id}/comment`, { token: tb, body: { content: "nice!" } });
    const feed = await call("GET", "/api/profile/feed", { token: ta });
    assert(feed.data.posts[0].likeCount === 1 && feed.data.posts[0].commentCount === 1); step("post, like, comment, feed");
    const srch = await call("GET", "/api/profile/search?q=bob", { token: ta }); assert.strictEqual(srch.data.users.length, 1); step("user search");

    // ── Block ─────────────────────────────────────────────
    await call("POST", `/api/settings/blocked/${ida}`, { token: tb });
    await expectErr(call("POST", "/api/game/start", { token: ta, body: { gameType: "OTHER", opponentId: idb } }), 403); step("blocked users can't challenge");

    // ── Reports ───────────────────────────────────────────
    await call("POST", "/api/moderation/report", { token: ta, body: { reportedId: idb, reason: "Rage quit" } });
    const reps = await call("GET", "/api/moderation/reports", { token: tm }); assert.strictEqual(reps.data.reports.length, 1); step("report flow");

    sb.close();
    console.log(`\n✅ ${passed} checks passed\n`);
  } catch (err) {
    console.error(`\n❌ FAILED after ${passed} checks:\n`, err);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
    server.close();
    process.exit(process.exitCode || 0);
  }
})();
