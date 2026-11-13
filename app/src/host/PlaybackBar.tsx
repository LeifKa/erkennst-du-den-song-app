import { useEffect, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { border, colors, fonts, radius, space } from "../theme";
import { positionAt, useMusic } from "./Music";

// Host's player controls: play/pause, 10 s back, and a seek slider.
// Built from plain Views and a PanResponder — no slider library, so no new
// native module and no new app build needed.

const KNOB = 26;

export function PlaybackBar() {
  const { playback, pause, resume, seek } = useMusic();
  const [now, setNow] = useState(Date.now());
  const [width, setWidth] = useState(0);
  /** Position while the finger is on the slider (ms); null when not dragging. */
  const [dragMs, setDragMs] = useState<number | null>(null);
  const widthRef = useRef(0);
  const durationRef = useRef(0);

  // Re-render twice a second while playing, so time and knob move.
  useEffect(() => {
    if (!playback?.playing) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [playback?.playing]);

  durationRef.current = playback?.durationMs ?? 0;
  const positionMs = dragMs ?? (playback ? positionAt(playback, now) : 0);

  // Created once; reads the current width/duration through refs.
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => setDragMs(toMs(e.nativeEvent.locationX)),
      onPanResponderMove: (e) => setDragMs(toMs(e.nativeEvent.locationX)),
      onPanResponderRelease: (e) => {
        const ms = toMs(e.nativeEvent.locationX);
        setDragMs(null);
        seekRef.current(ms);
      },
      onPanResponderTerminate: () => setDragMs(null),
    }),
  ).current;
  const seekRef = useRef(seek);
  seekRef.current = seek;

  function toMs(x: number): number {
    const w = widthRef.current;
    if (w <= 0) return 0;
    return (Math.min(Math.max(0, x), w) / w) * durationRef.current;
  }

  function onLayout(e: LayoutChangeEvent) {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  }

  if (!playback) return null;
  const fraction = playback.durationMs > 0 ? positionMs / playback.durationMs : 0;

  return (
    <View style={styles.box}>
      <View style={styles.buttons}>
        <RoundButton label="↺ 10" onPress={() => seek(positionMs - 10_000)} />
        <RoundButton
          big
          label={playback.playing ? "⏸" : "▶"}
          onPress={() => (playback.playing ? pause() : resume())}
        />
        <RoundButton label="10 ↻" onPress={() => seek(positionMs + 10_000)} />
      </View>
      {/* The touch area is taller than the visible track: easier to hit. */}
      <View style={styles.touch} onLayout={onLayout} {...pan.panHandlers}>
        <View pointerEvents="none" style={styles.track}>
          <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
        </View>
        <View pointerEvents="none" style={[styles.knob, { left: fraction * width - KNOB / 2 }]} />
      </View>
      <View style={styles.times}>
        <Text style={styles.time}>{formatTime(positionMs)}</Text>
        <Text style={styles.time}>{formatTime(playback.durationMs)}</Text>
      </View>
    </View>
  );
}

function RoundButton({ label, onPress, big }: { label: string; onPress(): void; big?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.round, big && styles.roundBig, pressed && styles.pressed]}
    >
      <Text style={[styles.roundText, big && styles.roundTextBig]}>{label}</Text>
    </Pressable>
  );
}

function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  buttons: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: space.lg },
  round: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: border.width,
    borderBottomWidth: 5,
    borderColor: colors.ink,
    backgroundColor: colors.faint,
    alignItems: "center",
    justifyContent: "center",
  },
  roundBig: { width: 70, height: 70, borderRadius: 35, backgroundColor: colors.yellow },
  pressed: { borderBottomWidth: border.width, marginTop: 5 - border.width },
  roundText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  roundTextBig: { fontSize: 28 },
  touch: { height: 36, justifyContent: "center" },
  track: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.faint,
    borderWidth: 2,
    borderColor: colors.ink,
    overflow: "hidden",
  },
  fill: { height: "100%", backgroundColor: colors.primary },
  knob: {
    position: "absolute",
    top: (36 - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderColor: colors.ink,
  },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: -6 },
  time: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
});
