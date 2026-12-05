# Wevo — Mobile app (Expo SDK 54)

Expo Router · React Native · TypeScript · Socket.io client. Themes: Dark, Light, Gold (violet brand from the logo).

## Run
```bash
npm install
cp .env.example .env     # optional: EXPO_PUBLIC_API_URL=http://<your-pc-ip>:5000
npx expo start           # press a / i / w
npm run typecheck
```
The API URL is auto-detected from the Expo dev host (port 5000). You can also change it at runtime from **Welcome → Server settings** or **Settings → Help → Server connection**.

## Screens
Welcome · Login (with 2FA) · Register · Profile (posts, matches, badges) · Chat (1-on-1, groups, coin offers, screenshots, declare winner) · Servers (events, ready-to-contest, open challenges) · Notifications · Settings (profile, notifications, privacy, theme, security, server prefs, help) · Wallet · Advertise · Moderator panel (staff only).

## Push notifications
Registered automatically after sign-in (permission prompt on first run); tapping a push opens the related chat, server or the Alerts tab.
- Needs a **physical device** and an EAS project id: run `npx eas init` once (it writes `extra.eas.projectId` into `app.json`).
- Expo Go on **Android** can't receive remote push (Expo SDK 53+). Use a development build: `npx eas build --profile development --platform android`. iOS Expo Go works.
- Not available in the browser; in-app alerts still work live there.

## Payments
"Add coins" opens Paystack checkout in an in-app browser, then waits for the backend to confirm (polls every 3 s). In test mode (no Paystack key on the server) coins are added instantly.
