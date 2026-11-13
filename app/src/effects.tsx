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

// ---------- judgment flash ----------

export type FlashKind = "correct" | "wrong" | "undone";

const FLASH: Record<FlashKind, { icon: string; text: string; color: string }> = {
  correct: { icon: "✓", text: "Richtig!", color: colors.mint },
  wrong: { icon: "✗", text: "Falsch!", color: colors.danger },
  undone: { icon: "↩", text: "Zurückgenommen", color: colors.yellow },
};

/**
 * Big stamp over the whole screen right after the host judged: pops in,
 * stays a moment, fades out. Shown on every device at the same time.
 */
export function JudgmentFlash({ flash }: { flash: { kind: FlashKind; id: number } | null }) {
  if (!flash) return null;
  return <FlashStamp key={flash.id} kind={flash.kind} />;
}

function FlashStamp({ kind }: { kind: FlashKind }) {
  const scale = useRef(new Animated.Value(0.3)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
      Animated.delay(900),
      Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity]);
  const { icon, text, color } = FLASH[kind];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, flashStyles.center]}>
      <Animated.View style={[flashStyles.stamp, { backgroundColor: color, opacity, transform: [{ scale }, { rotate: "-6deg" }] }]}>
        <Text style={flashStyles.icon}>{icon}</Text>
        <Text style={flashStyles.text}>{text}</Text>
      </Animated.View>
    </View>
  );
}

const flashStyles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  stamp: {
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 34,
    borderRadius: 28,
    borderWidth: 4,
    borderBottomWidth: 12,
    borderColor: colors.ink,
  },
  icon: { fontFamily: fonts.bold, fontSize: 84, lineHeight: 92, color: colors.ink },
  text: { fontFamily: fonts.bold, fontSize: 30, color: colors.ink },
});

// ---------- victory ----------

const CELEBRATION_MS = 7000;

/**
 * Full-screen party on the winning team's phone: their team color, a
 * bouncing trophy and several confetti waves. Disappears by itself (or on
 * tap) and leaves the podium behind it.
 */
export function WinnerCelebration({ color, teamName }: { color: string; teamName: string }) {
  const [visible, setVisible] = useState(true);
  const [wave, setWave] = useState(1);
  const bounce = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(enter, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounce, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(bounce, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    // A new wave replaces the previous one, so wait until it has nearly fallen through.
    const waves = setInterval(() => setWave((w) => w + 1), 2100);
    const end = setTimeout(() => setVisible(false), CELEBRATION_MS);
    return () => {
      loop.stop();
      clearInterval(waves);
      clearTimeout(end);
    };
  }, [bounce, enter]);

  if (!visible) return null;
  return (
    <Pressable style={[StyleSheet.absoluteFill, winStyles.backdrop, { backgroundColor: color }]} onPress={() => setVisible(false)}>
      <Animated.View style={[winStyles.center, { opacity: enter, transform: [{ scale: enter }] }]}>
        <Animated.Text
          style={[
            winStyles.trophy,
            {
              transform: [
                { translateY: bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -36] }) },
                { rotate: bounce.interpolate({ inputRange: [0, 1], outputRange: ["-8deg", "8deg"] }) },
              ],
            },
          ]}
        >
          🏆
        </Animated.Text>
        <Text style={winStyles.title}>Ihr habt gewonnen!</Text>
        <Text style={winStyles.name} numberOfLines={2}>
          {teamName}
        </Text>
        <Text style={winStyles.hint}>Tippen zum Weiter</Text>
      </Animated.View>
      <Confetti trigger={wave} />
    </Pressable>
  );
}

const winStyles = StyleSheet.create({
  backdrop: { alignItems: "center", justifyContent: "center", padding: 24 },
  center: { alignItems: "center", gap: 8 },
  trophy: { fontSize: 130 },
  title: { fontFamily: fonts.bold, fontSize: 38, color: colors.ink, textAlign: "center" },
  name: { fontFamily: fonts.bold, fontSize: 26, color: colors.ink, textAlign: "center", opacity: 0.8 },
  hint: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink, opacity: 0.6, marginTop: 24 },
});

// ---------- answer timer ----------

/**
 * The big countdown the buzzing team sees instead of its buzzer. Pulses in
 * the last seconds; at 0 it stays put — the host decides, not the clock.
 */
export function BigTimer({ seconds, size, caption }: { seconds: number; size: number; caption: string }) {
  const pulse = useRef(new Animated.Value(1)).current;
  const urgent = seconds > 0 && seconds <= 3;
  useEffect(() => {
    if (!urgent) return;
    pulse.setValue(1.08);
    Animated.spring(pulse, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }).start();
  }, [seconds, urgent, pulse]);
  return (
    <Animated.View
      style={[
        buzzerStyles.button,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.card, transform: [{ scale: pulse }] },
      ]}
    >
      <Text style={[buzzerStyles.labelDark, { fontFamily: fonts.bold, fontSize: size * 0.42, lineHeight: size * 0.5 }]}>
        {seconds}
      </Text>
      <Text style={[buzzerStyles.sublabel, { textAlign: "center", paddingHorizontal: size * 0.12 }]}>{caption}</Text>
    </Animated.View>
  );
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

