import type { LobbyState, Player } from "./types.js";

// No 0/O, 1/I/L — codes get read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;

interface Lobby {
  code: string;
  hostSocketId: string;
  players: Map<string, Player>; // keyed by socketId
}

// In-memory only: the server lives on the host's device and a lobby
// is gone once the host leaves anyway, so no persistence needed.
const lobbies = new Map<string, Lobby>();

export function createLobby(hostSocketId: string): Lobby {
  let code: string;
  do {
    code = randomCode();
  } while (lobbies.has(code));
  const lobby: Lobby = { code, hostSocketId, players: new Map() };
  lobbies.set(code, lobby);
  return lobby;
}

export function getLobby(code: string): Lobby | undefined {
  return lobbies.get(normalizeCode(code));
}

export function deleteLobby(code: string): void {
  lobbies.delete(code);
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
