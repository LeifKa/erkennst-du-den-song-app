# Erkennst du den Song

Mobile party game ("name that tune"): the host's phone plays songs via Spotify over a Bluetooth speaker, everyone else uses their phone as a buzzer. All devices are on the same WiFi; the host's phone *is* the game server — no cloud, no accounts.

See [CLAUDE.md](./CLAUDE.md) for architecture and roadmap.

## Repo layout

- `app/` — React Native + Expo app (standalone, own `node_modules`). Contains the **game engine** (`app/src/engine/`), which runs embedded on the host phone.
- `server/` — Node.js dev server (npm workspace): the same engine behind the `ws` library, plus browser test pages. Handy for development and for playing without a development build.

## Quickstart (development)

Prerequisites: Node.js LTS (22+).

```bash
npm install                 # root: server workspace
npm --prefix app install    # app
npm test                    # engine + WebSocket tests
npm run dev                 # dev server on :3000, logs its LAN URL
```

Browser test client: open `http://localhost:3000/host.html` (host) and `/player.html` (players, one per tab).

### App in Expo Go (quick, limited)

```bash
cd app && npx expo start
```

In Expo Go, hosting on the phone and the automatic lobby search are unavailable (they need native modules). Instead: Settings → "Dev-Server-Adresse" = the LAN URL of `npm run dev`, then "Spiel hosten". Players join by QR code or code + address.

### Development build (full feature set)

Hosting on the phone (embedded server), mDNS lobby search and the Spotify login redirect need a development build. Without a local Android SDK, build in the cloud with EAS (free Expo account):

```bash
cd app
npx eas-cli login           # "eas-cli" — the npm package "eas" is something else
npm run build:dev           # = eas build --profile development --platform android
```

Install the resulting APK on the phones, then `npx expo start` and open the project from the dev build. For a standalone APK without the dev server: `npm run build:apk`.

iOS works the same way (`npx eas-cli build --profile development --platform ios`) but needs an Apple Developer account.

## Spotify setup (host only)

1. Create an app at <https://developer.spotify.com/dashboard> (APIs: "Web API"). The app owner needs Spotify Premium.
2. Add the redirect URI shown in the app under Settings → Spotify (dev build: `erkennstdudensong://spotify-auth`).
3. Under "User Management" add the Spotify accounts of everyone who will host (max. 5 in development mode).
4. Paste the Client ID into the app's settings and log in.

The app remote-controls the Spotify app on the host phone (Spotify Connect), so Spotify must be installed there. Since February 2026 Spotify only exposes the contents of playlists you own or collaborate on to development-mode apps — copy followed playlists into your own, or use the quick picks (decades/genres via search).
