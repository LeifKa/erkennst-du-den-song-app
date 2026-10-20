// Wire protocol between game clients and the game server.
//
// Shared by both server variants: the Node dev server (server/) imports this
// file via a relative path, and the host phone runs the very same engine
// embedded in the app. One definition, nothing to keep in sync by hand.
//
// Transport: plain WebSocket, one JSON object per text frame. Every message
// has a type tag `t`. Requests that want an answer carry a request id `rid`;
// the server answers those with an `ack` message echoing that id — the same
// request/response-on-top-of-events idea Socket.IO acks gave us before.

// ---------- game state ----------

export interface Player {
  /** Stable per app installation (not per connection), so reconnects keep team + identity. */
  id: string;
  name: string;
  teamId: string | null;
  connected: boolean;
}

export interface Team {
  id: string;
  name: string;
  /** Index into the app's team color palette. */
  color: number;
  score: number;
}

// either -> title OR artist is enough (1 point)
// both   -> title AND artist needed (1 point)
// split  -> 1 point per correct part (0–2 points)
export type ScoringMode = "either" | "both" | "split";

export interface Settings {
  maxTeamSize: number;
  totalRounds: number;
  answerTimeSec: number;
  scoring: ScoringMode;
}

export const DEFAULT_SETTINGS: Settings = {
  maxTeamSize: 4,
  totalRounds: 10,
  answerTimeSec: 10,
  scoring: "either",
};

export const SETTINGS_LIMITS = {
  maxTeamSize: { min: 1, max: 10 },
  totalRounds: { min: 1, max: 50 },
  answerTimeSec: { min: 5, max: 60 },
} as const;

// lobby    -> teams form, host configures
// playing  -> rounds run
// finished -> final scoreboard
export type GamePhase = "lobby" | "playing" | "finished";

// idle      -> no round running yet (host picks a song)
// open      -> buzzers live
// answering -> someone buzzed first; everyone else is locked until judged
// resolved  -> round over (correct answer, skipped, or every team guessed wrong)
export type RoundPhase = "idle" | "open" | "answering" | "resolved";

export interface SongInfo {
  title: string;
  artist: string;
  coverUrl: string | null;
}

export interface Buzzer {
  playerId: string;
  name: string;
  teamId: string;
}

export interface RoundState {
  number: number;
  phase: RoundPhase;
  /** Who buzzed first; set in "answering", and the winner in "resolved". */
  buzzer: Buzzer | null;
  /**
   * Remaining answer time at the moment the server sent this state.
   * Relative instead of an absolute deadline, because server and phone
   * clocks are not synchronized (see CLAUDE.md, Zeitsynchronisation).
   */
  answerRemainingMs: number | null;
  /** Teams that guessed wrong this round and may not buzz again. */
  lockedTeams: string[];
  /** Only sent once the round is resolved — before that it would spoil the answer. */
  song: SongInfo | null;
}

export interface PlayedRound {
  number: number;
  song: SongInfo | null;
  winnerTeamId: string | null;
  points: number;
}

export interface LobbyState {
  code: string;
  hostId: string;
  /** New id each time a game starts — lets clients tell games apart (session history). */
  gameId: string;
  phase: GamePhase;
  settings: Settings;
  teams: Team[];
  players: Player[];
  round: RoundState;
  history: PlayedRound[];
}

// ---------- client -> server ----------

export type ClientMessage =
  | { t: "lobby:create"; clientId: string }
  | { t: "lobby:join"; code: string; name: string; clientId: string }
  | { t: "lobby:leave" }
  | { t: "team:create"; name: string }
  | { t: "team:join"; teamId: string }
  | { t: "host:settings"; settings: Partial<Settings> }
  | { t: "host:kick"; playerId: string }
  | { t: "game:start" }
  | { t: "game:finish" }
  | { t: "game:restart" }
  | { t: "round:start"; song: SongInfo | null }
  | { t: "round:skip" }
  | { t: "round:judge"; points: number }
  | { t: "buzz" };

export type ClientMessageType = ClientMessage["t"];

/** What a request sends: the message plus an optional request id. */
export type ClientEnvelope = ClientMessage & { rid?: number };

// ---------- server -> client ----------

export type Outcome = "correct" | "wrong" | "timeout";

export interface RoundResultEvent {
  buzzer: Buzzer;
  outcome: Outcome;
  points: number;
}

export type LobbyClosedReason = "host-left" | "kicked";

export type ServerMessage =
  | { t: "ack"; rid: number; ok: true; data: unknown }
  | { t: "ack"; rid: number; ok: false; error: string }
  | { t: "state"; state: LobbyState }
  | { t: "buzzed"; buzzer: Buzzer }
  | { t: "result"; result: RoundResultEvent }
  | { t: "closed"; reason: LobbyClosedReason };

/** Data returned in the ack of each request type. */
export interface AckData {
  "lobby:create": { code: string };
  "lobby:join": LobbyState;
  "team:create": { teamId: string };
}

export const SERVICE_TYPE = "erkennstdudensong"; // mDNS: _erkennstdudensong._tcp
export const DEFAULT_PORT = 3000;
