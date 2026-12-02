import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Dimensions, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useReducedMotion } from "./motion";
import { answerColor, colors, fonts, teamColor, teamColors, teamInk } from "./theme";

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
        color: i % 4 === 0 ? colors.primary : teamColors[i % teamColors.length],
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
  correct: { icon: "✓", text: "Richtig", color: colors.success },
  wrong: { icon: "✗", text: "Falsch", color: colors.danger },
  undone: { icon: "↩", text: "Zurückgenommen", color: colors.muted },
};

/**
 * Stamp over the whole screen right after the host judged: pops in, stays
 * a moment, fades out. Shown on every device at the same time.
 */
export function JudgmentFlash({ flash }: { flash: { kind: FlashKind; id: number } | null }) {
  if (!flash) return null;
  return <FlashStamp key={flash.id} kind={flash.kind} />;
}

function FlashStamp({ kind }: { kind: FlashKind }) {
  const scale = useRef(new Animated.Value(0.6)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
      Animated.delay(900),
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity]);
  const { icon, text, color } = FLASH[kind];
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, flashStyles.center, { opacity }]}>
      <Animated.View style={[flashStyles.stamp, { transform: [{ scale }] }]}>
        <View style={[flashStyles.iconDisk, { backgroundColor: color }]}>
          <Text style={flashStyles.icon}>{icon}</Text>
        </View>
        <Text style={[flashStyles.text, { color }]}>{text}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const flashStyles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,15,20,0.25)" },
  stamp: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 24,
    paddingHorizontal: 40,
    borderRadius: 28,
    backgroundColor: colors.card,
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  iconDisk: { width: 92, height: 92, borderRadius: 46, alignItems: "center", justifyContent: "center" },
  icon: { fontFamily: fonts.bold, fontSize: 54, lineHeight: 62, color: colors.card },
  text: { fontFamily: fonts.bold, fontSize: 28 },
});

// ---------- buzz reveal ----------

export type BuzzInfo = { id: number; name: string; color: number; mine: boolean };

/**
 * The moment someone buzzes: a circle in the buzzing team's color grows
 * from the middle until it covers the screen, shows the team name, then
 * fades. Everyone in the room sees at once who was first.
 */
export function BuzzReveal({ buzz }: { buzz: BuzzInfo | null }) {
  if (!buzz) return null;
  return <BuzzWave key={buzz.id} name={buzz.name} color={buzz.color} mine={buzz.mine} />;
}

function BuzzWave({ name, color, mine }: { name: string; color: number; mine: boolean }) {
  const reduced = useReducedMotion();
  const { width, height } = Dimensions.get("window");
  const diameter = Math.hypot(width, height) * 1.05;
  const grow = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Reduced motion: no growing circle, the color simply appears.
    const anim = Animated.sequence([
      Animated.timing(grow, {
        toValue: 1,
        duration: reduced ? 1 : 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.delay(650),
      Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]);
    // Only a finished run hides the wave; stop() (re-render, unmount) must not.
    anim.start(({ finished }) => finished && setDone(true));
    return () => anim.stop();
  }, [grow, fade, reduced]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, revealStyles.center, { opacity: fade }]}>
      <Animated.View
        style={{
          position: "absolute",
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: teamColor(color),
          transform: [{ scale: grow }],
        }}
      />
      <Animated.View style={{ alignItems: "center", opacity: grow, paddingHorizontal: 24 }}>
        <Text style={[revealStyles.small, { color: teamInk(color) }]}>{mine ? "Ihr wart am schnellsten" : "Gebuzzert hat"}</Text>
        <Text style={[revealStyles.name, { color: teamInk(color) }]} numberOfLines={2}>
          {name}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const revealStyles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  small: { fontFamily: fonts.medium, fontSize: 18, opacity: 0.8 },
  name: { fontFamily: fonts.bold, fontSize: 42, lineHeight: 48, textAlign: "center" },
});

// ---------- victory ----------

const CELEBRATION_MS = 7000;

/**
 * Full-screen party on the winning team's phone: their team color, a
 * bouncing trophy and several confetti waves. Disappears by itself (or on
 * tap) and leaves the podium behind it.
 */
export function WinnerCelebration({ color, teamName }: { color: number; teamName: string }) {
  const [visible, setVisible] = useState(true);
  const [wave, setWave] = useState(1);
  const bounce = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  const ink = teamInk(color);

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
    <Pressable
      style={[StyleSheet.absoluteFill, winStyles.backdrop, { backgroundColor: teamColor(color) }]}
      onPress={() => setVisible(false)}
    >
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
        <Text style={[winStyles.title, { color: ink }]}>Ihr habt gewonnen!</Text>
        <Text style={[winStyles.name, { color: ink }]} numberOfLines={2}>
          {teamName}
        </Text>
        <Text style={[winStyles.hint, { color: ink }]}>Tippen zum Weiter</Text>
      </Animated.View>
      <Confetti trigger={wave} />
    </Pressable>
  );
}

const winStyles = StyleSheet.create({
  backdrop: { alignItems: "center", justifyContent: "center", padding: 24 },
  center: { alignItems: "center", gap: 8 },
  trophy: { fontSize: 130 },
  title: { fontFamily: fonts.bold, fontSize: 38, textAlign: "center" },
  name: { fontFamily: fonts.bold, fontSize: 26, textAlign: "center", opacity: 0.85 },
  hint: { fontFamily: fonts.medium, fontSize: 15, opacity: 0.65, marginTop: 24 },
});

// ---------- answer timer ----------

/**
 * The countdown the buzzing team sees instead of its buzzer: a white disk
 * with a ring that runs empty and turns from green to red. At 0 it stays
 * put — the host decides, not the clock.
 */
export function BigTimer({
  seconds,
  fraction,
  size,
  caption,
}: {
  seconds: number;
  fraction: number;
  size: number;
  caption: string;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  const urgent = seconds > 0 && seconds <= 3;
  useEffect(() => {
    if (!urgent) return;
    pulse.setValue(1.06);
    Animated.spring(pulse, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }).start();
  }, [seconds, urgent, pulse]);

  const stroke = size * 0.06;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  const color = answerColor(f);

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ scale: pulse }] }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r + stroke / 2} fill={colors.card} />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.faint} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - f)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={timerStyles.center}>
        <Text style={[timerStyles.seconds, { fontSize: size * 0.36, lineHeight: size * 0.42, color }]}>{seconds}</Text>
        <Text style={[timerStyles.caption, { paddingHorizontal: size * 0.16 }]}>{caption}</Text>
      </View>
    </Animated.View>
  );
}

const timerStyles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  seconds: { fontFamily: fonts.bold },
  caption: { fontFamily: fonts.medium, fontSize: 15, color: colors.muted, textAlign: "center" },
});
