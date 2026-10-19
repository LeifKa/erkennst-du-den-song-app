import { newRound, toRoundState, type Round } from "./round.js";
import type { LobbyState, Player } from "./types.js";

// No 0/O, 1/I/L — codes get read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;

export interface Lobby {
  code: string;
  hostSocketId: string;
  players: Map<string, Player>; // keyed by socketId
  round: Round;
  answerTimer: ReturnType<typeof setTimeout> | null;
}

// In-memory only: the server lives on the host's device and a lobby
// is gone once the host leaves anyway, so no persistence needed.
const lobbies = new Map<string, Lobby>();

export function createLobby(hostSocketId: string): Lobby {
  let code: string;
  do {
    code = randomCode();
  } while (lobbies.has(code));
  const lobby: Lobby = {
    code,
    hostSocketId,
    players: new Map(),
    round: newRound(),
    answerTimer: null,
  };
  lobbies.set(code, lobby);
  return lobby;
}

export function getLobby(code: string): Lobby | undefined {
  return lobbies.get(normalizeCode(code));
}

export function deleteLobby(lobby: Lobby): void {
  clearAnswerTimer(lobby);
  lobbies.delete(lobby.code);
}

export function clearAnswerTimer(lobby: Lobby): void {
  if (lobby.answerTimer) clearTimeout(lobby.answerTimer);
  lobby.answerTimer = null;
}

export function findLobbyBySocket(socketId: string): Lobby | undefined {
  for (const lobby of lobbies.values()) {
    if (lobby.hostSocketId === socketId || lobby.players.has(socketId)) return lobby;
  }
  return undefined;
}

export function toState(lobby: Lobby): LobbyState {
  return {
    code: lobby.code,
    hostSocketId: lobby.hostSocketId,
    players: [...lobby.players.values()],
    round: toRoundState(lobby.round, Date.now()),
  };
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}
