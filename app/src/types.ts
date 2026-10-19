// Mirror of the event shapes in server/src/types.ts that the app uses.
// app/ is not part of the npm workspace, so it can't import them directly —
// keep both copies in sync when the protocol changes.

export interface Player {
  socketId: string;
  name: string;
}

export interface LobbyState {
  code: string;
  hostSocketId: string;
  players: Player[];
}

export type AckReply<T> = { ok: true; data: T } | { ok: false; error: string };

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
