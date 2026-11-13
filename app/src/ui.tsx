import { type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { border, colors, fonts, radius, space, teamColor } from "./theme";

// Small set of building blocks every screen is made of. Keeping the look in
// here means screens only describe *what* they show.

// ---------- layout ----------

export function Screen({
  children,
  scroll = true,
  footer,
  background,
}: {
  children: ReactNode;
  scroll?: boolean;
  /** Pinned below the scroll area (main action buttons). */
  footer?: ReactNode;
  /** Replaces the paper background (e.g. the answer countdown color). */
  background?: string;
}) {
  return (
    <SafeAreaView style={[styles.screen, background ? { backgroundColor: background } : null]} edges={["top", "bottom"]}>
      <Notes />
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex]}>{children}</View>
      )}
      {footer && <View style={styles.footer}>{footer}</View>}
    </SafeAreaView>
  );
}

/** Faint music notes in the background — the "verspielt" part, kept quiet. */
function Notes() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Text style={[styles.note, { top: 70, right: 24, transform: [{ rotate: "14deg" }] }]}>♪</Text>
      <Text style={[styles.note, { top: 260, left: 14, fontSize: 40, transform: [{ rotate: "-12deg" }] }]}>♫</Text>
      <Text style={[styles.note, { bottom: 120, right: 40, fontSize: 34 }]}>♩</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Card({
  children,
  style,
  color = colors.card,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  color?: string;
}) {
  return <View style={[styles.card, { backgroundColor: color }, style]}>{children}</View>;
}

// ---------- text ----------

export function Title({ children, style, ...rest }: TextProps & { children: ReactNode }) {
  return (
    <Text style={[styles.title, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Heading({ children, style, ...rest }: TextProps & { children: ReactNode }) {
  return (
    <Text style={[styles.heading, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Body({ children, style, muted, ...rest }: TextProps & { children: ReactNode; muted?: boolean }) {
  return (
    <Text style={[styles.body, muted && styles.muted, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

// ---------- controls ----------

type ButtonVariant = "primary" | "secondary" | "success" | "danger" | "ghost";

const BUTTON_COLORS: Record<ButtonVariant, string> = {
  primary: colors.primary,
  secondary: colors.card,
  success: colors.mint,
  danger: colors.danger,
  ghost: "transparent",
};

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
  busy,
  icon,
  size = "md",
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  icon?: string;
  size?: "sm" | "md" | "lg";
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || busy;
  if (variant === "ghost") {
    return (
      <Pressable onPress={onPress} disabled={inactive} style={[styles.ghost, style]} hitSlop={8}>
        <Text style={[styles.ghostText, inactive && styles.muted]}>{title}</Text>
      </Pressable>
    );
  }
  const light = variant === "secondary";
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        size === "sm" && styles.buttonSm,
        size === "lg" && styles.buttonLg,
        { backgroundColor: inactive ? colors.disabled : BUTTON_COLORS[variant] },
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.ink} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            size === "sm" && styles.buttonTextSm,
            size === "lg" && styles.buttonTextLg,
            !light && !inactive && styles.buttonTextOnColor,
          ]}
          numberOfLines={1}
        >
          {icon ? `${icon}  ${title}` : title}
        </Text>
      )}
    </Pressable>
  );
}

export function Input(props: TextInputProps & { big?: boolean }) {
  const { big, style, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      style={[styles.input, big && styles.inputBig, style]}
      {...rest}
    />
  );
}

/** − value + control for numeric settings. */
export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange(v: number): void;
  disabled?: boolean;
}) {
  return (
    <Row style={styles.stepper}>
      <Body style={styles.flex}>{label}</Body>
      <RoundButton label="−" onPress={() => onChange(Math.max(min, value - step))} disabled={disabled || value <= min} />
      <Text style={styles.stepperValue}>
        {value}
        {unit ? <Text style={styles.stepperUnit}> {unit}</Text> : null}
      </Text>
      <RoundButton label="+" onPress={() => onChange(Math.min(max, value + step))} disabled={disabled || value >= max} />
    </Row>
  );
}

function RoundButton({ label, onPress, disabled }: { label: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.round, disabled && { opacity: 0.35 }, pressed && styles.pressed]}
    >
      <Text style={styles.roundText}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange(v: T): void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, color = colors.faint }: { label: string; color?: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: color }]}>
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

export function TeamDot({ color, size = 14 }: { color: number; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: teamColor(color),
        borderWidth: 2,
        borderColor: colors.ink,
      }}
    />
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.md + 4, gap: space.md, paddingBottom: space.xl },
  footer: { paddingHorizontal: space.md + 4, paddingBottom: space.md, paddingTop: space.sm, gap: space.sm },
  note: { position: "absolute", fontSize: 48, color: colors.ink, opacity: 0.06 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  card: {
    borderRadius: radius.lg,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    padding: space.md,
    gap: space.sm,
  },
  title: { fontFamily: fonts.bold, fontSize: 34, color: colors.ink, lineHeight: 40 },
  heading: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  muted: { color: colors.muted },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: -4,
  },
  button: {
    borderRadius: radius.md,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    paddingVertical: 13,
    paddingHorizontal: space.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 56,
  },
  buttonSm: { paddingVertical: 6, minHeight: 40, borderBottomWidth: 4 },
  buttonLg: { paddingVertical: 18, minHeight: 68 },
  // Pressed: the thick bottom edge collapses and the button "sinks in".
  pressed: { borderBottomWidth: border.width, marginTop: border.edge - border.width },
  buttonText: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink },
  buttonTextSm: { fontSize: 15 },
  buttonTextLg: { fontSize: 22 },
  buttonTextOnColor: { color: colors.card },
  ghost: { alignItems: "center", paddingVertical: space.sm },
  ghostText: { fontFamily: fonts.medium, fontSize: 16, color: colors.muted, textDecorationLine: "underline" },
  input: {
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontFamily: fonts.medium,
    fontSize: 17,
    color: colors.ink,
  },
  inputBig: { fontFamily: fonts.bold, fontSize: 34, letterSpacing: 10, textAlign: "center" },
  stepper: { paddingVertical: 2 },
  stepperValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink, minWidth: 54, textAlign: "center" },
  stepperUnit: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: border.width,
    borderBottomWidth: 4,
    borderColor: colors.ink,
    backgroundColor: colors.yellow,
    alignItems: "center",
    justifyContent: "center",
  },
  roundText: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink, lineHeight: 22 },
  segmented: {
    flexDirection: "row",
    borderWidth: border.width,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.card,
  },
  segment: { flex: 1, paddingVertical: 10, paddingHorizontal: 4, alignItems: "center" },
  segmentActive: { backgroundColor: colors.yellow },
  segmentText: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted },
  segmentTextActive: { color: colors.ink, fontFamily: fonts.bold },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  error: { fontFamily: fonts.medium, fontSize: 15, color: colors.danger, textAlign: "center" },
});
