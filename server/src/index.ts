import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server as SocketIOServer } from "socket.io";
import type { BuzzAcceptedEvent, BuzzPayload, JoinPayload } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);

const app = express();
app.use(express.static(join(__dirname, "..", "public")));

const httpServer = createServer(app);
const io = new SocketIOServer(httpServer);

io.on("connection", (socket) => {
  console.log(`[connect]    ${socket.id}`);

  socket.on("lobby:join", (payload: JoinPayload) => {
    console.log(`[join]       ${socket.id} as "${payload.name}"`);
  });

  socket.on("lobby:buzz", (payload: BuzzPayload) => {
    const event: BuzzAcceptedEvent = {
      name: payload.name,
      socketId: socket.id,
      serverTimeMs: Date.now(),
    };
    console.log(`[buzz]       ${event.name} (${socket.id}) @ ${event.serverTimeMs}`);
    io.emit("lobby:buzz:accepted", event);
  });

  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
  });
});

httpServer.listen(PORT, () => {
  console.log("server listening:");
  console.log(`  local:  http://localhost:${PORT}`);
  for (const url of lanUrls(PORT)) console.log(`  lan:    ${url}`);
});

function lanUrls(port: number): string[] {
  const ifs = networkInterfaces();
  const urls: string[] = [];
  for (const list of Object.values(ifs)) {
    for (const ni of list ?? []) {
      if (ni.family === "IPv4" && !ni.internal) urls.push(`http://${ni.address}:${port}`);
    }
  }
  return urls;
}
