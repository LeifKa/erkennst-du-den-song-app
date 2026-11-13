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

/**
 * One device = one team. How many people sit around that phone is none of
 * the app's business — they share it, the app only knows the team.
 */
export interface Team {
  /** = the device's client id: stable per installation, so a reconnect finds its team again. */
  id: string;
  name: string;
  /** Index into the app's team color palette. */
  color: number;
  score: number;
  connected: boolean;
  /** Ready to start (lobby) or to play again (after a game). Reset when a game starts. */
  ready: boolean;
}

// either -> title OR artist is enough (1 point)
// both   -> title AND artist needed (1 point)
// split  -> 1 point per correct part (0–2 points)
export type ScoringMode = "either" | "both" | "split";

// points -> first team to reach `targetPoints` wins
// rounds -> fixed number of rounds, most points wins
export type WinMode = "points" | "rounds";

export interface Settings {
  winMode: WinMode;
  targetPoints: number;
  totalRounds: number;
  /** Only shown as a countdown — running out has no effect on the game, the host decides. */
  answerTimeSec: number;
  scoring: ScoringMode;
}

export const DEFAULT_SETTINGS: Settings = {
  winMode: "points",
  targetPoints: 5,
  totalRounds: 10,
  answerTimeSec: 10,
  scoring: "either",
};

export const SETTINGS_LIMITS = {
  targetPoints: { min: 1, max: 30 },
  totalRounds: { min: 1, max: 50 },
  answerTimeSec: { min: 5, max: 60 },
} as const;

export const MAX_TEAMS = 8; // = size of the app's team color palette

// lobby    -> teams join and get ready, host configures
// playing  -> rounds run
// finished -> final scoreboard
export type GamePhase = "lobby" | "playing" | "finished";

// idle      -> no song playing yet (host picks one)
// open      -> music started, buzzers live
// answering -> a team buzzed first; everyone else is locked until the host judges
// resolved  -> round over (correct answer, skipped, or every team guessed wrong)
export type RoundPhase = "idle" | "open" | "answering" | "resolved";

export interface SongInfo {
  title: string;
  artist: string;
  coverUrl: string | null;
}

export interface Buzzer {
  teamId: string;
  name: string;
}

export interface RoundState {
  number: number;
  phase: RoundPhase;
  /** The team that buzzed first; set in "answering", and the winner in "resolved". */
  buzzer: Buzzer | null;
  /**
   * Remaining answer time at the moment the server sent this state; 0 once
   * it ran out (the countdown stays at 0 until the host judges).
   * Relative instead of an absolute deadline, because server and phone
   * clocks are not synchronized (see CLAUDE.md, Zeitsynchronisation).
   */
  answerRemainingMs: number | null;
  /** Teams that guessed wrong this round and may not buzz again. */
  lockedTeams: string[];
  /** Only sent once the round is resolved — before that it would spoil the answer. */
  song: SongInfo | null;
  /** The host may take back the last judgment (until someone buzzes again or the next song starts). */
  canUndo: boolean;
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
  round: RoundState;
  history: PlayedRound[];
  /** Win condition reached: no new rounds, the host can go to the award ceremony. */
  decided: boolean;
}

// ---------- client -> server ----------

export type ClientMessage =
  | { t: "lobby:create"; clientId: string }
  /** `name` is the team name. */
  | { t: "lobby:join"; code: string; name: string; clientId: string }
  | { t: "lobby:leave" }
  | { t: "team:ready"; ready: boolean }
  | { t: "host:settings"; settings: Partial<Settings> }
  | { t: "host:kick"; teamId: string }
  | { t: "game:start" }
  | { t: "game:finish" }
  | { t: "game:restart" }
  /** Sent with the host's first Play: opens the buzzers. */
  | { t: "round:start"; song: SongInfo | null }
  | { t: "round:skip" }
  | { t: "round:judge"; points: number }
  | { t: "round:undo" }
  | { t: "buzz" };

export type ClientMessageType = ClientMessage["t"];

/** What a request sends: the message plus an optional request id. */
export type ClientEnvelope = ClientMessage & { rid?: number };

// ---------- server -> client ----------

export type Outcome = "correct" | "wrong";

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
  /** The host took back a judgment; the round is back in "answering". */
  | { t: "undone"; result: RoundResultEvent }
  | { t: "closed"; reason: LobbyClosedReason };

/** Data returned in the ack of each request type. */
export interface AckData {
  "lobby:create": { code: string };
  "lobby:join": LobbyState;
}

export const SERVICE_TYPE = "erkennstdudensong"; // mDNS: _erkennstdudensong._tcp
export const DEFAULT_PORT = 3000;
