import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * True when the user asked the system for less motion. Decorative loops
 * (pulsing, bobbing) switch off; state changes still animate, but short.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduced(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
