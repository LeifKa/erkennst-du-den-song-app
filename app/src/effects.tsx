import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Dimensions, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, teamColors } from "./theme";

// Animations, built on React Native's own Animated API (no extra native
// dependency). useNativeDriver moves the work off the JS thread, so the
// buzzer stays responsive while confetti rains.

// ---------- confetti ----------

const PIECES = 46;

/** Fires a confetti burst every time `trigger` changes (and is > 0). */
export function Confetti({ trigger }: { trigger: number }) {
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (trigger > 0) setBurst((b) => b + 1);
  }, [trigger]);
  if (burst === 0) return null;
  return <ConfettiBurst key={burst} />;
}

function ConfettiBurst() {
  const { width, height } = Dimensions.get("window");
  const progress = useRef(new Animated.Value(0)).current;
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => ({
        x: Math.random() * width,
        drift: (Math.random() - 0.5) * 160,
        delay: 0.01 + Math.random() * 0.25,
        spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540),
        size: 8 + Math.random() * 8,
        round: i % 3 === 0,
        color: teamColors[i % teamColors.length],
      })),
    [width],
  );

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 2200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [progress]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => {
        const local = progress.interpolate({
          inputRange: [0, p.delay, 1],
          outputRange: [0, 0, 1],
        });
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: p.x,
              top: -20,
              width: p.size,
              height: p.round ? p.size : p.size * 1.6,
              borderRadius: p.round ? p.size / 2 : 2,
              backgroundColor: p.color,
              opacity: local.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateY: local.interpolate({ inputRange: [0, 1], outputRange: [0, height + 40] }) },
                { translateX: local.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
                { rotate: local.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.spin}deg`] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

// ---------- shake ----------

/** Wraps children and shakes them horizontally whenever `trigger` changes. */
export function Shake({ trigger, children }: { trigger: number; children: ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (trigger === 0) return;
    const step = (to: number) => Animated.timing(x, { toValue: to, duration: 55, useNativeDriver: true });
    Animated.sequence([step(-12), step(12), step(-9), step(9), step(-4), step(0)]).start();
  }, [trigger, x]);
  return <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
}

// ---------- pop-in ----------

/** Bouncy scale-in on mount (for reveal cards, results). */
export function PopIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const s = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(s, { toValue: 1, delay, friction: 5, tension: 120, useNativeDriver: true }).start();
  }, [s, delay]);
  return <Animated.View style={{ transform: [{ scale: s }], opacity: s }}>{children}</Animated.View>;
}

// ---------- the buzzer ----------

export type BuzzerLook = "ready" | "disabled" | "mine" | "locked";

const BUZZER_COLORS: Record<BuzzerLook, string> = {
  ready: colors.primary,
  disabled: colors.disabled,
  mine: colors.yellow,
  locked: colors.disabled,
};

/**
 * The big round buzzer. Breathes gently while open, squishes on press.
 * onPressIn instead of onPress: the buzz goes out the moment the finger
 * touches the glass — every millisecond counts when the server decides
 * by arrival order.
 */
export function BuzzerButton({
  look,
  label,
  sublabel,
  onBuzz,
  size = 260,
}: {
  look: BuzzerLook;
  label: string;
  sublabel?: string;
  onBuzz(): void;
  size?: number;
}) {
  const breathe = useRef(new Animated.Value(1)).current;
  const press = useRef(new Animated.Value(1)).current;
  const enabled = look === "ready";

  useEffect(() => {
    if (!enabled) {
      breathe.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1.05, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [enabled, breathe]);

  const squish = (to: number) =>
    Animated.spring(press, { toValue: to, friction: 4, tension: 300, useNativeDriver: true }).start();

  return (
    <Animated.View style={{ transform: [{ scale: Animated.multiply(breathe, press) }] }}>
      <Pressable
        disabled={!enabled}
        onPressIn={() => {
          squish(0.9);
          onBuzz();
        }}
        onPressOut={() => squish(1)}
        style={[
          buzzerStyles.button,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: BUZZER_COLORS[look],
          },
        ]}
      >
        <View style={[buzzerStyles.shine, { width: size * 0.5, height: size * 0.18, borderRadius: size }]} />
        <Text style={[buzzerStyles.label, look !== "ready" && buzzerStyles.labelDark, { fontSize: size * 0.2 }]}>
          {label}
        </Text>
        {sublabel ? <Text style={buzzerStyles.sublabel}>{sublabel}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const buzzerStyles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderBottomWidth: 12,
    borderColor: colors.ink,
  },
  shine: { position: "absolute", top: "14%", backgroundColor: "rgba(255,255,255,0.35)" },
  label: { fontFamily: fonts.bold, color: colors.card, letterSpacing: 4 },
  labelDark: { color: colors.ink },
  sublabel: { fontFamily: fonts.medium, color: colors.ink, fontSize: 16, marginTop: -4 },
});

