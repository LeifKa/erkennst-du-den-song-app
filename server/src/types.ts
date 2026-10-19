// Shared event payload types for client <-> server Socket.IO traffic.
// The app (app/) keeps its own copy of the shapes it uses, since it is not
// part of the npm workspace and cannot import from here.

export interface Player {
  socketId: string;
  name: string;
}

// idle      -> no round running yet (host picks a song)
// open      -> buzzers live
// answering -> someone buzzed first; everyone else is locked until judged
// resolved  -> round over (correct answer, or everyone guessed wrong)
export type RoundPhase = "idle" | "open" | "answering" | "resolved";

export interface RoundState {
  number: number;
  phase: RoundPhase;
  /** Who buzzed first; set in "answering", and the winner in "resolved". */
  buzzer: Player | null;
  /**
   * Remaining answer time at the moment the server sent this state.
   * Relative instead of an absolute deadline, because server and phone
   * clocks are not synchronized (see CLAUDE.md, Zeitsynchronisation).
   */
  answerRemainingMs: number | null;
  /** Players who guessed wrong this round and may not buzz again. */
  lockedOut: string[];
}

export interface LobbyState {
  code: string;
  hostSocketId: string;
  players: Player[];
  round: RoundState;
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

export interface JudgePayload {
  correct: boolean;
}

export interface RoundResultEvent {
  player: Player;
  outcome: "correct" | "wrong" | "timeout";
}

export interface LobbyClosedEvent {
  reason: "host-left";
}
