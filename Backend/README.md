# Wevo — Backend

Node 18+ · Express 5 · MongoDB (Mongoose 9) · Socket.io · JWT (access + refresh)

## Run
```bash
npm install
cp .env.example .env      # set MONGO_URI and the two JWT secrets
npm run seed              # badges, demo accounts, 4 servers
npm run dev               # http://localhost:5000
npm test                  # end-to-end smoke test (51 checks, needs a running MongoDB)
```
Demo accounts (password `Password#123`, or `SEED_PASSWORD`): `admin@coins.app`, `mod@coins.app`, `shadow@coins.app`, `kicker@coins.app`, `sniper@coins.app`.

## API (all under `/api`, responses `{status, success, data}`)
`auth` · `profile` · `settings` (prefs, PIN, 2FA, blocked, delete) · `coins` (packages, balance, deposit, withdraw, transfer, history) · `game` (challenge, accept, screenshot, declare, concede, dispute) · `conversations` (direct/group chat, coin offers) · `server` (servers, events, ready-to-contest) · `ads` · `notifications` · `moderation` (decide, reports, payouts, audit logs).

## Notes
- Wallet moves use atomic conditional updates and an escrow flow; balances cannot go negative.
- Anti-cheat adds flags and a risk score (duplicate screenshot, repeated opponent, result too fast, conflicting claims).
- `POST /coins/deposit` is **test mode**: it credits coins directly. Connect a payment provider webhook before going live.
- Push notifications (APNs/FCM) are not implemented; in-app notifications are delivered live over Socket.io.
- Set `CORS_ORIGINS` and `PLATFORM_FEE_PERCENT` in `.env` for production.

## Push notifications & reminders
- Every in-app notification is also sent as an Expo push to the user's registered devices (`POST /api/settings/push-token`). New chat messages push to the other participants too. Dead tokens are removed automatically.
- A scheduler (started with the server) reminds registered players 15 minutes before an event (`EVENT_REMINDER_MINUTES`). It is duplicate-safe across several instances.
- Env: `PUSH_ENABLED=false` or `SCHEDULER_ENABLED=false` switch them off; `EXPO_ACCESS_TOKEN` only if you enabled enhanced push security.
