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
import { colors, fonts, radius, space, teamColor } from "./theme";

// Small set of building blocks every screen is made of. Keeping the look in
// here means screens only describe *what* they show.
//
// Look: flat and light. Grouping comes from soft grey surfaces, not from
// outlines; the buzzer red is the only strong color (main button, links).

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

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Card({
  children,
  style,
  color = colors.surface,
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
  secondary: colors.surface,
  success: colors.success,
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
  tint,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  icon?: string;
  size?: "sm" | "md" | "lg";
  /** Text color of a ghost button (e.g. on a team-colored screen). */
  tint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || busy;
  if (variant === "ghost") {
    return (
      <Pressable onPress={onPress} disabled={inactive} style={[styles.ghost, style]} hitSlop={8}>
        <Text style={[styles.ghostText, tint ? { color: tint } : null, inactive && styles.muted]}>{title}</Text>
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
        pressed && variant === "primary" && { backgroundColor: colors.primaryPressed },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={light ? colors.ink : colors.card} />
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
  hint,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled,
}: {
  label: string;
  /** Small grey line under the label. */
  hint?: string;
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
      <View style={styles.flex}>
        <Body>{label}</Body>
        {hint ? <Text style={styles.stepperHint}>{hint}</Text> : null}
      </View>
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

export function Chip({ label, color = colors.surface }: { label: string; color?: string }) {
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
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  card: { borderRadius: radius.lg, padding: space.md, gap: space.sm },
  title: { fontFamily: fonts.bold, fontSize: 32, color: colors.ink, lineHeight: 38 },
  heading: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink, marginTop: space.xs },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.ink },
  muted: { color: colors.muted },
  label: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, marginBottom: -6 },
  button: {
    borderRadius: radius.md,
    paddingVertical: 13,
    paddingHorizontal: space.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 54,
  },
  buttonSm: { paddingVertical: 6, minHeight: 40, borderRadius: radius.sm },
  buttonLg: { paddingVertical: 16, minHeight: 62, borderRadius: radius.lg - 4 },
  // Pressed: the button gives way a little under the finger.
  pressed: { transform: [{ scale: 0.97 }] },
  buttonText: { fontFamily: fonts.medium, fontSize: 18, color: colors.ink },
  buttonTextSm: { fontSize: 15 },
  buttonTextLg: { fontSize: 20 },
  buttonTextOnColor: { color: colors.card },
  ghost: { alignItems: "center", paddingVertical: space.sm },
  ghostText: { fontFamily: fonts.medium, fontSize: 16, color: colors.muted },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 13,
    fontFamily: fonts.medium,
    fontSize: 17,
    color: colors.ink,
  },
  inputBig: { fontFamily: fonts.bold, fontSize: 34, letterSpacing: 10, textAlign: "center" },
  stepper: { paddingVertical: 2 },
  stepperValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink, minWidth: 54, textAlign: "center" },
  stepperHint: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  stepperUnit: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  roundText: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink, lineHeight: 22 },
  segmented: {
    flexDirection: "row",
    borderRadius: radius.md,
    padding: 3,
    backgroundColor: colors.faint,
  },
  segment: { flex: 1, paddingVertical: 9, paddingHorizontal: 4, alignItems: "center", borderRadius: radius.md - 3 },
  segmentActive: { backgroundColor: colors.card },
  segmentText: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted },
  segmentTextActive: { color: colors.ink },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  error: { fontFamily: fonts.medium, fontSize: 15, color: colors.danger, textAlign: "center" },
});
