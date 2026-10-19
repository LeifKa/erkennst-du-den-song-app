import type { Player, RoundPhase, RoundResultEvent, RoundState } from "./types.js";

// Fixed for now; becomes a lobby setting once host configuration lands.
export const ANSWER_TIME_MS = 10_000;

// Pure round state machine: no sockets, no timers. index.ts drives it and
// turns the results into events. Keeps the game rules testable on their own.
//
// No locking needed for "who was first": Node runs all socket handlers on a
// single thread, one event at a time, in the order the packets arrived. The
// first buzz flips the phase to "answering" before the second one is even
// looked at — server receive order *is* the decision.

export interface Round {
  number: number;
  phase: RoundPhase;
  buzzer: Player | null;
  answerDeadline: number | null; // server clock, ms
  lockedOut: Set<string>;
}

export type BuzzRejection = "not-open" | "locked-out" | "too-late";

export function newRound(): Round {
  return { number: 0, phase: "idle", buzzer: null, answerDeadline: null, lockedOut: new Set() };
}

export function startRound(round: Round): void {
  round.number++;
  round.phase = "open";
  round.buzzer = null;
  round.answerDeadline = null;
  round.lockedOut.clear();
}

export function tryBuzz(round: Round, player: Player, now: number): BuzzRejection | null {
  if (round.phase === "answering") return "too-late";
  if (round.phase !== "open") return "not-open";
  if (round.lockedOut.has(player.socketId)) return "locked-out";
  round.phase = "answering";
  round.buzzer = player;
  round.answerDeadline = now + ANSWER_TIME_MS;
  return null;
}

/**
 * Ends the current answer. Wrong/timeout locks the player out and reopens the
 * buzzers, unless nobody is left who could still buzz.
 * Returns null if there was no answer to judge.
 */
export function resolveAnswer(
  round: Round,
  outcome: RoundResultEvent["outcome"],
  activePlayerIds: string[],
): RoundResultEvent | null {
  if (round.phase !== "answering" || !round.buzzer) return null;
  const player = round.buzzer;
  round.answerDeadline = null;

  if (outcome === "correct") {
    round.phase = "resolved";
    return { player, outcome };
  }

  round.lockedOut.add(player.socketId);
  round.buzzer = null;
  const anyoneLeft = activePlayerIds.some((id) => !round.lockedOut.has(id));
  round.phase = anyoneLeft ? "open" : "resolved";
  return { player, outcome };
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
    lockedOut: [...round.lockedOut],
  };
}
