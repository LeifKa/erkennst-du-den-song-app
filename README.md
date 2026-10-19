# Erkennst du den Song

Mobile party game ("name that tune") where the host plays songs over a Bluetooth speaker and players use their phones as buzzers. All devices are on the same WiFi; the host runs a local server.

See [CLAUDE.md](./CLAUDE.md) for full architecture and roadmap.

## Repo layout

This is an npm workspaces monorepo.

- `server/` — Node.js + Socket.IO backend (Phase 1).
- `app/` — React Native + Expo mobile app (Phase 2, standalone — not a workspace).

## Quickstart

Prerequisites: Node.js LTS (18+).

```bash
npm install
npm run dev
```

Server starts on `http://localhost:3000` and also binds to your LAN IP — the startup log shows both URLs. Open `/host.html` in a browser tab — it creates a lobby and shows its 4-letter code. Join with that code from `/player.html` (another tab, or your phone via the LAN URL) or from the app (`cd app && npx expo start`, then Expo Go).

## Roadmap

Currently in **Phase 2**: Android app. See CLAUDE.md for phase details.
