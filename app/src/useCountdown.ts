import { useEffect, useState } from "react";

export interface AnswerTimer {
  /** Seconds left, rounded up; stays at 0 once the time is up. */
  seconds: number;
  /** remaining / total: 1 right after the buzz, 0 at the end (for the color fade). */
  fraction: number;
}

/**
 * Ticks a server-sent "remaining ms" value down locally. `remainingMs` is
 * relative to when the state arrived, so it is anchored to the local clock
 * once per new value — no clock sync needed.
 * The time running out changes nothing in the game: the host decides.
 */
export function useAnswerTimer(remainingMs: number | null, totalMs: number): AnswerTimer | null {
  const [timer, setTimer] = useState<AnswerTimer | null>(null);

  useEffect(() => {
    if (remainingMs === null) {
      setTimer(null);
      return;
    }
    const deadline = Date.now() + remainingMs;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      setTimer({ seconds: Math.ceil(left / 1000), fraction: totalMs > 0 ? left / totalMs : 0 });
      return left;
    };
    // 10 updates per second: smooth enough for the color fade.
    if (tick() === 0) return;
    const id = setInterval(() => {
      if (tick() === 0) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [remainingMs, totalMs]);

  return timer;
}

/** Just the seconds of useAnswerTimer. */
export function useCountdown(remainingMs: number | null): number | null {
  return useAnswerTimer(remainingMs, 1)?.seconds ?? null;
}
