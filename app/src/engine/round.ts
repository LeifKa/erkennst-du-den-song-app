import type { Buzzer, Outcome, RoundPhase, RoundResultEvent, RoundState, SongInfo } from "./protocol";

// Pure round state machine: no sockets, no timers. game.ts drives it and
// turns the results into events. Keeps the game rules testable on their own.
//
// No locking needed for "who was first": JavaScript runs all message handlers
// on a single thread, one event at a time, in the order the packets arrived.
// The first buzz flips the phase to "answering" before the second one is even
// looked at — server receive order *is* the decision.
//
// The answer time is only information: the deadline is stored so clients can
// show a countdown, but nothing happens when it passes. The host judges.

/** Everything needed to take back the last judgment. */
interface Judgment {
  result: RoundResultEvent;
  answerDeadline: number | null;
}

export interface Round {
  number: number;
  phase: RoundPhase;
  buzzer: Buzzer | null;
  answerDeadline: number | null; // server clock, ms
  lockedTeams: Set<string>;
  /** Secret until resolved. */
  song: SongInfo | null;
  pointsAwarded: number;
  /** The last judgment, while it can still be undone. */
  lastJudgment: Judgment | null;
}

export type BuzzRejection = "not-open" | "locked-out" | "too-late";

export function newRound(): Round {
  return {
    number: 0,
    phase: "idle",
    buzzer: null,
    answerDeadline: null,
    lockedTeams: new Set(),
    song: null,
    pointsAwarded: 0,
    lastJudgment: null,
  };
}

export function startRound(round: Round, song: SongInfo | null): void {
  round.number++;
  round.phase = "open";
  round.buzzer = null;
  round.answerDeadline = null;
  round.lockedTeams.clear();
  round.song = song;
  round.pointsAwarded = 0;
  round.lastJudgment = null;
}

export function tryBuzz(round: Round, buzzer: Buzzer, now: number, answerTimeMs: number): BuzzRejection | null {
  if (round.phase === "answering") return "too-late";
  if (round.phase !== "open") return "not-open";
  if (round.lockedTeams.has(buzzer.teamId)) return "locked-out";
  round.phase = "answering";
  round.buzzer = buzzer;
  round.answerDeadline = now + answerTimeMs;
  round.lastJudgment = null; // a new answer is on: the old judgment is final now
  return null;
}

/**
 * Ends the current answer. "correct" resolves the round.
 * "wrong" locks the team out and reopens the buzzers, unless no team
 * is left that could still buzz.
 * Returns null if there was no answer to judge.
 */
export function resolveAnswer(
  round: Round,
  outcome: Outcome,
  points: number,
  activeTeamIds: string[],
): RoundResultEvent | null {
  if (round.phase !== "answering" || !round.buzzer) return null;
  const buzzer = round.buzzer;
  const result: RoundResultEvent = { buzzer, outcome, points: outcome === "correct" ? points : 0 };
  round.lastJudgment = { result, answerDeadline: round.answerDeadline };
  round.answerDeadline = null;

  if (outcome === "correct") {
    round.phase = "resolved";
    round.pointsAwarded = points;
    return result;
  }

  round.lockedTeams.add(buzzer.teamId);
  round.buzzer = null;
  const anyoneLeft = activeTeamIds.some((id) => !round.lockedTeams.has(id));
  round.phase = anyoneLeft ? "open" : "resolved";
  return result;
}

/**
 * Takes back the last judgment: the round goes back to "answering" with the
 * same team and its original deadline. Returns the undone result (the caller
 * takes the points away again), or null if there is nothing to undo.
 */
export function undoJudgment(round: Round): RoundResultEvent | null {
  const judgment = round.lastJudgment;
  if (!judgment || (round.phase !== "open" && round.phase !== "resolved")) return null;
  const { result } = judgment;
  round.phase = "answering";
  round.buzzer = result.buzzer;
  round.answerDeadline = judgment.answerDeadline;
  round.lockedTeams.delete(result.buzzer.teamId);
  round.pointsAwarded = 0;
  round.lastJudgment = null;
  return result;
}

/** Host gives up on the song: nobody scores. */
export function skipRound(round: Round): boolean {
  if (round.phase !== "open" && round.phase !== "answering") return false;
  round.phase = "resolved";
  round.buzzer = null;
  round.answerDeadline = null;
  round.lastJudgment = null;
  return true;
}

/** The buzzing team was removed mid-answer: reopen without locking anyone. */
export function abandonAnswer(round: Round): void {
  if (round.phase !== "answering") return;
  round.phase = "open";
  round.buzzer = null;
  round.answerDeadline = null;
}

export function toRoundState(round: Round, now: number): RoundState {
  return {
    number: round.number,
    phase: round.phase,
    buzzer: round.buzzer,
    answerRemainingMs: round.answerDeadline === null ? null : Math.max(0, round.answerDeadline - now),
    lockedTeams: [...round.lockedTeams],
    song: round.phase === "resolved" ? round.song : null,
    canUndo: round.lastJudgment !== null && (round.phase === "open" || round.phase === "resolved"),
  };
}
