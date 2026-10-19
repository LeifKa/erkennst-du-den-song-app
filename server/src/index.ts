import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server as SocketIOServer, type Socket } from "socket.io";
import {
  clearAnswerTimer,
  createLobby,
  deleteLobby,
  findLobbyBySocket,
  getLobby,
  toState,
  type Lobby,
} from "./lobby.js";
import {
  abandonAnswer,
  ANSWER_TIME_MS,
  resolveAnswer,
  startRound,
  tryBuzz,
  type BuzzRejection,
} from "./round.js";
import type {
  Ack,
  CreateLobbyReply,
  JoinPayload,
  JudgePayload,
  LobbyClosedEvent,
  LobbyState,
  RoundResultEvent,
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
    broadcastState(lobby);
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
    broadcastState(lobby);
  });

  socket.on("lobby:leave", () => leaveCurrentLobby(socket));

  socket.on("round:start", () => {
    const lobby = hostedLobby(socket);
    if (!lobby) return;
    clearAnswerTimer(lobby);
    startRound(lobby.round);
    console.log(`[round]      ${lobby.code} #${lobby.round.number} open`);
    broadcastState(lobby);
  });

  socket.on("lobby:buzz", (ack?: Ack<null>) => {
    const lobby = findLobbyBySocket(socket.id);
    const player = lobby?.players.get(socket.id);
    if (!lobby || !player) {
      ack?.({ ok: false, error: "nicht in einer Lobby" });
      return;
    }
    const now = Date.now();
    const rejection = tryBuzz(lobby.round, player, now);
    if (rejection) {
      console.log(`[buzz]       ${lobby.code} ${player.name} rejected: ${rejection}`);
      ack?.({ ok: false, error: rejectionText(rejection) });
      return;
    }
    console.log(`[buzz]       ${lobby.code} ${player.name} (${socket.id}) @ ${now} — first`);
    lobby.answerTimer = setTimeout(() => finishAnswer(lobby, "timeout"), ANSWER_TIME_MS);
    ack?.({ ok: true, data: null });
    broadcastState(lobby);
  });

  socket.on("round:judge", (payload: JudgePayload) => {
    const lobby = hostedLobby(socket);
    if (!lobby) return;
    finishAnswer(lobby, payload.correct ? "correct" : "wrong");
  });

  socket.on("disconnect", (reason) => {
    console.log(`[disconnect] ${socket.id} (${reason})`);
    leaveCurrentLobby(socket);
  });
});

function finishAnswer(lobby: Lobby, outcome: RoundResultEvent["outcome"]): void {
  clearAnswerTimer(lobby);
  const result = resolveAnswer(lobby.round, outcome, [...lobby.players.keys()]);
  if (!result) return;
  console.log(`[answer]     ${lobby.code} ${result.player.name}: ${outcome} -> ${lobby.round.phase}`);
  io.to(lobby.code).emit("round:result", result);
  broadcastState(lobby);
}

/** The lobby `socket` is host of, or undefined — host-only actions use this as guard. */
function hostedLobby(socket: Socket): Lobby | undefined {
  const lobby = findLobbyBySocket(socket.id);
  return lobby?.hostSocketId === socket.id ? lobby : undefined;
}

function broadcastState(lobby: Lobby): void {
  io.to(lobby.code).emit("lobby:state", toState(lobby));
}

function rejectionText(rejection: BuzzRejection): string {
  switch (rejection) {
    case "not-open":
      return "Runde läuft gerade nicht";
    case "locked-out":
      return "Du bist für diese Runde gesperrt";
    case "too-late":
      return "Zu spät — jemand anderes war schneller";
  }
}

function leaveCurrentLobby(socket: Socket): void {
  const lobby = findLobbyBySocket(socket.id);
  if (!lobby) return;
  socket.leave(lobby.code);

  if (lobby.hostSocketId === socket.id) {
    // Host gone = game over. Kick everyone out of the room.
    const event: LobbyClosedEvent = { reason: "host-left" };
    io.to(lobby.code).emit("lobby:closed", event);
    io.in(lobby.code).socketsLeave(lobby.code);
    deleteLobby(lobby);
    console.log(`[close]      ${lobby.code}`);
    return;
  }

  lobby.players.delete(socket.id);
  if (lobby.round.buzzer?.socketId === socket.id && lobby.round.phase === "answering") {
    clearAnswerTimer(lobby);
    abandonAnswer(lobby.round);
  }
  console.log(`[leave]      ${socket.id} <- ${lobby.code}`);
  broadcastState(lobby);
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
