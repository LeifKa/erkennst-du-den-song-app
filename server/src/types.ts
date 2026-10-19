// Shared event payload types for client <-> server Socket.IO traffic.
// The app (app/) keeps its own copy of the shapes it uses, since it is not
// part of the npm workspace and cannot import from here.

export interface Player {
  socketId: string;
  name: string;
}

export interface LobbyState {
  code: string;
  hostSocketId: string;
  players: Player[];
}

// Ack replies: Socket.IO lets the emitter pass a callback as last argument,
// which the server calls with a result. Gives request/response semantics
// on top of the event stream.
export type Ack<T> = (reply: { ok: true; data: T } | { ok: false; error: string }) => void;

export interface CreateLobbyReply {
  code: string;
}

export interface JoinPayload {
  code: string;
  name: string;
}

export interface BuzzAcceptedEvent {
  name: string;
  socketId: string;
  serverTimeMs: number;
}

export interface LobbyClosedEvent {
  reason: "host-left";
}
