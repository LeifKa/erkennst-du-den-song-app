import type { Buzzer, Outcome, RoundPhase, RoundResultEvent, RoundState, SongInfo } from "./protocol";

// Pure round state machine: no sockets, no timers. game.ts drives it and
// turns the results into events. Keeps the game rules testable on their own.
//
// No locking needed for "who was first": JavaScript runs all message handlers
// on a single thread, one event at a time, in the order the packets arrived.
// The first buzz flips the phase to "answering" before the second one is even
// looked at — server receive order *is* the decision.

export interface Round {
  number: number;
  phase: RoundPhase;
  buzzer: Buzzer | null;
  answerDeadline: number | null; // server clock, ms
  lockedTeams: Set<string>;
  /** Secret until resolved. */
  song: SongInfo | null;
  pointsAwarded: number;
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
}

export function tryBuzz(round: Round, buzzer: Buzzer, now: number, answerTimeMs: number): BuzzRejection | null {
  if (round.phase === "answering") return "too-late";
  if (round.phase !== "open") return "not-open";
  if (round.lockedTeams.has(buzzer.teamId)) return "locked-out";
  round.phase = "answering";
  round.buzzer = buzzer;
  round.answerDeadline = now + answerTimeMs;
  return null;
}

/**
 * Ends the current answer. points > 0 means correct and resolves the round.
 * Wrong/timeout locks the team out and reopens the buzzers, unless no team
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
  round.answerDeadline = null;

  if (outcome === "correct") {
    round.phase = "resolved";
    round.pointsAwarded = points;
    return { buzzer, outcome, points };
  }

  round.lockedTeams.add(buzzer.teamId);
  round.buzzer = null;
  const anyoneLeft = activeTeamIds.some((id) => !round.lockedTeams.has(id));
  round.phase = anyoneLeft ? "open" : "resolved";
  return { buzzer, outcome, points: 0 };
}

/** Host gives up on the song: nobody scores. */
export function skipRound(round: Round): boolean {
  if (round.phase !== "open" && round.phase !== "answering") return false;
  round.phase = "resolved";
  round.buzzer = null;
  round.answerDeadline = null;
  return true;
}

/** The buzzing player left mid-answer: reopen without locking anyone. */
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
  };
}
