// Mirror of the event shapes in server/src/types.ts that the app uses.
// app/ is not part of the npm workspace, so it can't import them directly —
// keep both copies in sync when the protocol changes.

export interface Player {
  socketId: string;
  name: string;
}

export type RoundPhase = "idle" | "open" | "answering" | "resolved";

export interface RoundState {
  number: number;
  phase: RoundPhase;
  buzzer: Player | null;
  /** Remaining answer time when the server sent this (relative: clocks aren't synced). */
  answerRemainingMs: number | null;
  lockedOut: string[];
}

export interface LobbyState {
  code: string;
  hostSocketId: string;
  players: Player[];
  round: RoundState;
}

export type AckReply<T> = { ok: true; data: T } | { ok: false; error: string };

export interface JoinPayload {
  code: string;
  name: string;
}

export interface RoundResultEvent {
  player: Player;
  outcome: "correct" | "wrong" | "timeout";
}

export interface LobbyClosedEvent {
  reason: "host-left";
}
