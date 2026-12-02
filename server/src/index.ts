import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Bonjour, type Service } from "bonjour-service";
import express from "express";
import { WebSocketServer, type WebSocket } from "ws";
// The game engine lives in the app, because in production it runs embedded on
// the host phone. This dev server is just another shell around the same code.
import { GameServer, randomId } from "../../app/src/engine/game";
import { DEFAULT_PORT, SERVICE_TYPE } from "../../app/src/engine/protocol";
import { BUZZER_PAGE_HTML } from "../../app/src/net/buzzerPage";
import { WEB_JOIN_PATH } from "../../app/src/net/links";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? DEFAULT_PORT);

const app = express();
// The browser buzzer, as the host phone serves it (the QR code points here).
app.get(WEB_JOIN_PATH, (_req, res) => {
  res.set("Cache-Control", "no-store").type("html").send(BUZZER_PAGE_HTML);
});
app.use(express.static(join(__dirname, "..", "public")));
// The app (in the browser or Expo Go) asks for the WiFi address, so the QR
// code it shows points phones at this PC instead of "localhost".
app.get("/info", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.json({ port: PORT, ips: lanIps() });
});
const httpServer = createServer(app);
const wss = new WebSocketServer({ server: httpServer });

// Advertise each lobby via mDNS, so the app's lobby browser finds this
// PC just like a hosting phone.
const bonjour = new Bonjour();
const published = new Map<string, Service>();

const sockets = new Map<string, WebSocket>();
const game = new GameServer({
  send(connId, msg) {
    const ws = sockets.get(connId);
    if (ws?.readyState === ws?.OPEN) ws?.send(JSON.stringify(msg));
  },
  drop(connId) {
    sockets.get(connId)?.close();
  },
  log: (line) => console.log(line),
  onLobbyOpened(code) {
    const service = bonjour.publish({
      name: `Erkennst du den Song ${code}`,
      type: SERVICE_TYPE,
      port: PORT,
      txt: { code },
    });
    published.set(code, service);
  },
  onLobbyClosed(code) {
    published.get(code)?.stop?.();
    published.delete(code);
  },
});

wss.on("connection", (ws) => {
  const connId = randomId();
  sockets.set(connId, ws);
  game.connect(connId);
  ws.on("message", (data, isBinary) => {
    if (!isBinary) game.message(connId, data.toString());
  });
  ws.on("close", () => {
    sockets.delete(connId);
    game.disconnect(connId);
  });
});

httpServer.listen(PORT, () => {
  console.log("server listening:");
  console.log(`  local:  http://localhost:${PORT}`);
  for (const ip of lanIps()) console.log(`  lan:    http://${ip}:${PORT}`);
  console.log(`  phones: http://localhost:${PORT}/phones.html  (app in the browser: npm run web)`);
});

process.on("SIGINT", () => {
  game.shutdown();
  bonjour.unpublishAll(() => {
    bonjour.destroy();
    process.exit(0);
  });
});

/** IPv4 addresses of this PC; private WiFi/LAN ranges first (virtual adapters last). */
function lanIps(): string[] {
  const ips: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family === "IPv4" && !ni.internal) ips.push(ni.address);
    }
  }
  const rank = (ip: string) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : ip.startsWith("172.") ? 2 : 3);
  return ips.sort((a, b) => rank(a) - rank(b));
}
