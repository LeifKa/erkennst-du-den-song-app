import { useEffect, useId, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, RadialGradient, Stop } from "react-native-svg";
import { useReducedMotion } from "./motion";
import { fonts } from "./theme";

// The red game-show buzzer, seen from above — the same on every team phone.
//
// Layers (all in a 200 × 200 box, scaled to `size`):
//   1. housing: dark round base with a bevelled edge and four screws,
//      a brushed chrome collar and the dark gap around the cap
//   2. the red cap: a domed disk with a soft highlight. This is the only
//      part that moves: pressed, it shrinks a little into the gap and
//      gets darker, as if it sank away from the light.
// A red ring spreads around the base while the buzzer is live.

export type BuzzerLook = "ready" | "disabled" | "locked";

const VB = 200;
const C = VB / 2;
const HOUSING_R = 96;
const COLLAR_R = 74;
const GAP_R = 68;
const CAP_R = 64;
const SCREW_R = 85;

/** Cap scale and darkness per state; "pressed" while the finger is down. */
const CAP: Record<BuzzerLook | "pressed", { scale: number; dark: number }> = {
  ready: { scale: 1, dark: 0 },
  pressed: { scale: 0.92, dark: 0.28 },
  disabled: { scale: 0.97, dark: 0.32 },
  locked: { scale: 0.93, dark: 0.55 },
};

export function Buzzer({
  look,
  label = "BUZZ",
  onBuzz,
  size = 260,
}: {
  look: BuzzerLook;
  label?: string;
  onBuzz(): void;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const lastFire = useRef(0);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const unit = size / VB;
  const enabled = look === "ready";

  const scale = useRef(new Animated.Value(CAP[look].scale)).current;
  const dark = useRef(new Animated.Value(CAP[look].dark)).current;
  const ring = useRef(new Animated.Value(0)).current;

  function moveCap(to: BuzzerLook | "pressed", fast = false) {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: CAP[to].scale,
        friction: fast ? 7 : 5,
        tension: fast ? 420 : 140,
        useNativeDriver: true,
      }),
      Animated.timing(dark, {
        toValue: CAP[to].dark,
        duration: fast ? 60 : 220,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }

  // A state change (round opens, team locked out) moves the cap too.
  useEffect(() => {
    moveCap(look);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);

  // While the buzzer is live, a red ring keeps spreading from the base.
  useEffect(() => {
    if (!enabled || reduced) {
      ring.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [enabled, reduced, ring]);

  function fire() {
    const now = Date.now();
    if (now - lastFire.current < 500) return;
    lastFire.current = now;
    moveCap("pressed", true);
    onBuzz();
  }

  return (
    <Pressable
      disabled={!enabled}
      // onPressIn, not onPress: the buzz goes out the moment the finger
      // touches the glass. The server decides by arrival order.
      // onPress as a backup: in the browser a very short click (mouse,
      // trackpad tap) can skip onPressIn. The time check stops a double buzz.
      onPressIn={fire}
      onPress={fire}
      onPressOut={() => moveCap(look)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      style={{ width: size, height: size }}
    >
      {/* Purely visual layers: they must not take the touch from the Pressable
          (react-native-svg claims touches on web otherwise). */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {enabled && !reduced && (
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] }),
                transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.22] }) }],
              },
            ]}
          >
            <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
              <Circle cx={C} cy={C} r={HOUSING_R - 2} stroke="#E3202E" strokeWidth={4} fill="none" />
            </Svg>
          </Animated.View>
        )}

        {/* 1 — housing */}
        <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`base${id}`} cx="45%" cy="40%" rx="60%" ry="60%">
              <Stop offset="0" stopColor="#3B3C46" />
              <Stop offset="1" stopColor="#15161B" />
            </RadialGradient>
            <LinearGradient id={`bevel${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#6A6C78" />
              <Stop offset="0.5" stopColor="#2A2B33" />
              <Stop offset="1" stopColor="#08080B" />
            </LinearGradient>
            <LinearGradient id={`chrome${id}`} x1="0.1" y1="0" x2="0.9" y2="1">
              <Stop offset="0" stopColor="#FAFAFC" />
              <Stop offset="0.35" stopColor="#B9BCC5" />
              <Stop offset="0.55" stopColor="#E9EAEE" />
              <Stop offset="1" stopColor="#7F828C" />
            </LinearGradient>
            <LinearGradient id={`inner${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#5B5E68" />
              <Stop offset="1" stopColor="#F2F3F6" />
            </LinearGradient>
          </Defs>
          <Circle cx={C} cy={C} r={HOUSING_R} fill={`url(#base${id})`} />
          <Circle cx={C} cy={C} r={HOUSING_R - 1.5} stroke={`url(#bevel${id})`} strokeWidth={3} fill="none" />
          {[45, 135, 225, 315].map((deg) => (
            <Screw key={deg} deg={deg} />
          ))}
          <Circle cx={C} cy={C} r={COLLAR_R} fill={`url(#chrome${id})`} />
          {/* inner edge of the collar: lit from the bottom right, like a groove */}
          <Circle cx={C} cy={C} r={GAP_R + 2} stroke={`url(#inner${id})`} strokeWidth={2.5} fill="none" />
          <Circle cx={C} cy={C} r={GAP_R} fill="#09090C" />
        </Svg>

        {/* 2 — the red cap */}
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale }] }]}>
          <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
            <Defs>
              <RadialGradient id={`cap${id}`} cx="42%" cy="38%" rx="64%" ry="64%">
                <Stop offset="0" stopColor="#FF6E74" />
                <Stop offset="0.55" stopColor="#E3202E" />
                <Stop offset="1" stopColor="#A10C17" />
              </RadialGradient>
              <RadialGradient id={`shine${id}`} cx="38%" cy="30%" rx="38%" ry="26%">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={C} cy={C} r={CAP_R} fill={`url(#cap${id})`} />
            <Circle cx={C} cy={C} r={CAP_R} fill={`url(#shine${id})`} />
            {/* raised rim around the face of the cap */}
            <Circle cx={C} cy={C} r={CAP_R - 7} stroke="#8E0A14" strokeOpacity={0.35} strokeWidth={2} fill="none" />
            <Circle cx={C} cy={C} r={CAP_R - 5.5} stroke="#FF9AA0" strokeOpacity={0.35} strokeWidth={1} fill="none" />
          </Svg>
          {/* darkens the cap while pressed or locked */}
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: dark }]}>
            <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
              <Circle cx={C} cy={C} r={CAP_R} fill="#2A0006" />
            </Svg>
          </Animated.View>
          <View style={styles.labelBox}>
            <Text numberOfLines={1} style={[styles.label, { fontSize: 30 * unit, letterSpacing: 2.5 * unit }]}>
              {label}
            </Text>
          </View>
        </Animated.View>
      </View>
    </Pressable>
  );
}

/** A small slotted screw on the base, slot turned a bit differently each time. */
function Screw({ deg }: { deg: number }) {
  const rad = (deg * Math.PI) / 180;
  const x = C + SCREW_R * Math.cos(rad);
  const y = C + SCREW_R * Math.sin(rad);
  return (
    <G>
      <Circle cx={x} cy={y} r={3.6} fill="#9A9DA6" />
      <Circle cx={x} cy={y} r={3.6} stroke="#4B4D56" strokeWidth={0.8} fill="none" />
      <Line
        x1={x - 2.4}
        y1={y}
        x2={x + 2.4}
        y2={y}
        stroke="#3C3E46"
        strokeWidth={1.1}
        transform={`rotate(${deg * 0.7 + 20} ${x} ${y})`}
      />
    </G>
  );
}

const styles = StyleSheet.create({
  labelBox: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  label: {
    fontFamily: fonts.bold,
    color: "#FFF0F1",
    textShadowColor: "rgba(90,0,8,0.5)",
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 0,
  },
});
