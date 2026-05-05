# Erkennst du den Song

Mobile party game ("name that tune") where the host plays songs over a Bluetooth speaker and players use their phones as buzzers. All devices are on the same WiFi; the host runs a local server.

See [CLAUDE.md](./CLAUDE.md) for full architecture and roadmap.

## Repo layout

This is an npm workspaces monorepo.

- `server/` — Node.js + Socket.IO backend (Phase 1).
- `app/` — React Native + Expo mobile app (Phase 2, not yet present).

## Quickstart

Prerequisites: Node.js LTS (18+).

```bash
npm install
npm run dev
```

Server starts on `http://localhost:3000` and also binds to your LAN IP — the startup log shows both URLs. Open `/host.html` in one browser tab and `/player.html` in another (or on your phone via the LAN URL) to test the buzzer end-to-end.

## Roadmap

Currently in **Phase 1**: backend prototype with browser test client. See CLAUDE.md for phase details.
