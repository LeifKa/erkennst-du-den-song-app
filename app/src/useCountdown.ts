import { useEffect, useState } from "react";

/**
 * Seconds left (rounded up) of a server-sent "remaining ms" value, ticking
 * locally. `remainingMs` is relative to when the state arrived, so it is
 * anchored to the local clock once per new value — no clock sync needed.
 */
export function useCountdown(remainingMs: number | null): number | null {
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (remainingMs === null) {
      setSeconds(null);
      return;
    }
    const deadline = Date.now() + remainingMs;
    const tick = () => setSeconds(Math.ceil(Math.max(0, deadline - Date.now()) / 1000));
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [remainingMs]);

  return seconds;
}
