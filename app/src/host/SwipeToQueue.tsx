import { useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, Platform, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { selectionHaptic } from "../sound";
import { colors, radius } from "../theme";

// Spotify's gesture: drag a song to the right, a green strip with the
// "add to queue" icon appears underneath. Past the threshold the icon pops
// (and the phone ticks); let go there and the song is queued, the row
// springs back either way.
//
// Built on PanResponder + Animated from React Native itself — no gesture
// library, so it ships as an OTA update and works on the web (mouse drag).

/** How far (px) the row must travel before letting go queues the song. */
const THRESHOLD = 72;
/** The row follows the finger 1:1 up to here, then with resistance. */
const MAX_FREE = 110;
const NATIVE = Platform.OS !== "web";

export function SwipeToQueue({
  children,
  onQueue,
  onSwipingChange,
}: {
  children: ReactNode;
  onQueue(): void;
  /** true while dragging — the list should stop scrolling meanwhile. */
  onSwipingChange?(swiping: boolean): void;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  // The responder is created once; the latest callbacks live in a ref.
  const handlers = useRef({ onQueue, onSwipingChange });
  handlers.current = { onQueue, onSwipingChange };

  function setArmedState(next: boolean) {
    if (armedRef.current === next) return;
    armedRef.current = next;
    setArmed(next);
    if (next) selectionHaptic();
  }

  function release() {
    if (armedRef.current) handlers.current.onQueue();
    setArmedState(false);
    handlers.current.onSwipingChange?.(false);
    Animated.spring(x, { toValue: 0, friction: 7, tension: 90, useNativeDriver: NATIVE }).start();
  }

  const responder = useRef(
    PanResponder.create({
      // Only clearly horizontal drags to the right; vertical ones scroll the list.
      onMoveShouldSetPanResponder: (_e, g) => g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
      onPanResponderGrant: () => handlers.current.onSwipingChange?.(true),
      onPanResponderMove: (_e, g) => {
        const dx = Math.max(0, g.dx);
        x.setValue(dx <= MAX_FREE ? dx : MAX_FREE + (dx - MAX_FREE) * 0.35);
        setArmedState(dx >= THRESHOLD);
      },
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  // The icon slides in with the row and grows a little once armed.
  const iconOpacity = x.interpolate({ inputRange: [0, 24, THRESHOLD], outputRange: [0, 0.6, 1], extrapolate: "clamp" });
  const underOpacity = x.interpolate({ inputRange: [0, 2], outputRange: [0, 1], extrapolate: "clamp" });
  const iconShift =x.interpolate({ inputRange: [0, THRESHOLD], outputRange: [-16, 0], extrapolate: "clamp" });

  return (
    <View style={styles.wrap}>
      {/* Hidden at rest: played songs are half transparent and would show it. */}
      <Animated.View style={[styles.under, armed && styles.underArmed, { opacity: underOpacity }]}>
        <Animated.View
          style={{ opacity: iconOpacity, transform: [{ translateX: iconShift }, { scale: armed ? 1.2 : 1 }] }}
        >
          <QueueIcon color={colors.card} />
        </Animated.View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...responder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

/** Spotify-like "add to queue": three lines, the last one a plus. */
export function QueueIcon({ color = colors.ink, size = 24 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M3 6h14M3 11h14M3 16h8M17 13v8M13 17h8"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.md, overflow: "hidden" },
  under: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.queueSoft,
    justifyContent: "center",
    paddingLeft: 22,
  },
  underArmed: { backgroundColor: colors.queue },
});
