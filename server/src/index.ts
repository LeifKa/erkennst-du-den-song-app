import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server as SocketIOServer, type Socket } from "socket.io";
import {
  createLobby,
  deleteLobby,
  findLobbyBySocket,
  getLobby,
  toState,
} from "./lobby.js";
import type {
  Ack,
  BuzzAcceptedEvent,
  CreateLobbyReply,
  JoinPayload,
  LobbyClosedEvent,
  LobbyState,
} from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);

const app = express();
app.use(express.static(join(__dirname, "..", "public")));

const httpServer = createServer(app);
const io = new SocketIOServer(httpServer);

// Each lobby maps to a Socket.IO room named after its code, so
// io.to(code).emit(...) reaches exactly the members of that lobby.

io.on("connection", (socket) => {
  console.log(`[connect]    ${socket.id}`);

  socket.on("lobby:create", (ack: Ack<CreateLobbyReply>) => {
    leaveCurrentLobby(socket);
    const lobby = createLobby(socket.id);
    socket.join(lobby.code);
    console.log(`[create]     ${lobby.code} by host ${socket.id}`);
    ack({ ok: true, data: { code: lobby.code } });
  });

  socket.on("lobby:join", (payload: JoinPayload, ack: Ack<LobbyState>) => {
    const lobby = getLobby(payload.code ?? "");
    if (!lobby) {
      ack({ ok: false, error: "Lobby nicht gefunden" });
      return;
    }
    const name = payload.name?.trim() || "anonymous";
    leaveCurrentLobby(socket);
    lobby.players.set(socket.id, { socketId: socket.id, name });
    socket.join(lobby.code);
    console.log(`[join]       ${socket.id} as "${name}" -> ${lobby.code}`);
    ack({ ok: true, data: toState(lobby) });
    io.to(lobby.code).emit("lobby:state", toState(lobby));
  });

  socket.on("lobby:leave", () => leaveCurrentLobby(socket));

  socket.on("lobby:buzz", () => {
    const lobby = findLobbyBySocket(socket.id);
    const player = lobby?.players.get(socket.id);
    if (!lobby || !player) return; // buzzing outside a lobby is ignored
    const event: BuzzAcceptedEvent = {
      name: player.name,
      socketId: socket.id,
      serverTimeMs: Date.now(),
    };
    console.log(`[buzz]       ${lobby.code} ${event.name} (${socket.id}) @ ${event.serverTimeMs}`);
    io.to(lobby.code).emit("lobby:buzz:accepted", event);
  });

  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
    leaveCurrentLobby(socket);
  });
});

function leaveCurrentLobby(socket: Socket): void {
  const lobby = findLobbyBySocket(socket.id);
  if (!lobby) return;
  socket.leave(lobby.code);

  if (lobby.hostSocketId === socket.id) {
    // Host gone = game over. Kick everyone out of the room.
    const event: LobbyClosedEvent = { reason: "host-left" };
    io.to(lobby.code).emit("lobby:closed", event);
    io.in(lobby.code).socketsLeave(lobby.code);
    deleteLobby(lobby.code);
    console.log(`[close]      ${lobby.code}`);
    return;
  }

  lobby.players.delete(socket.id);
  console.log(`[leave]      ${socket.id} <- ${lobby.code}`);
  io.to(lobby.code).emit("lobby:state", toState(lobby));
}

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
