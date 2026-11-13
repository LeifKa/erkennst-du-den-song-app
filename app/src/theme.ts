// Design tokens. "Schlicht, aber verspielt": warm paper background, one ink
// color for text and outlines, bright candy accents, rounded Fredoka font and
// chunky outlined shapes with a thick bottom edge that squishes when pressed.

export const colors = {
  bg: "#FFF6E9",
  card: "#FFFFFF",
  ink: "#2B2340",
  muted: "#7A6F8F",
  faint: "#EFE6D8",
  primary: "#FF5C8A",
  yellow: "#FFC84A",
  mint: "#34D1A0",
  sky: "#4DA8FF",
  lilac: "#A98BFF",
  danger: "#FF6B6B",
  disabled: "#D9D0C3",
};

/** Team colors, indexed by Team.color from the server (MAX_TEAMS = 8). */
export const teamColors = [
  "#FF5C8A",
  "#4DA8FF",
  "#FFC84A",
  "#34D1A0",
  "#A98BFF",
  "#FF8A4C",
  "#2EC4D6",
  "#B5D33D",
];

export function teamColor(index: number): string {
  return teamColors[index % teamColors.length];
}

/**
 * Answer countdown color: green while there is plenty of time, yellow in
 * the middle, red at the end (and it stays red at 0).
 * `fraction` = remaining / total, 1 → 0.
 */
export function answerColor(fraction: number): string {
  const f = Math.min(1, Math.max(0, fraction));
  const green: Rgb = [52, 209, 160];
  const yellow: Rgb = [255, 200, 74];
  const red: Rgb = [255, 107, 107];
  return f > 0.5 ? mix(yellow, green, (f - 0.5) * 2) : mix(red, yellow, f * 2);
}

type Rgb = [number, number, number];

/** Linear blend from a (t = 0) to b (t = 1). */
function mix(a: Rgb, b: Rgb, t: number): string {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export const fonts = {
  regular: "Fredoka_400Regular",
  medium: "Fredoka_500Medium",
  bold: "Fredoka_700Bold",
};

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const border = { width: 2.5, edge: 6 }; // edge = the chunky bottom "3D" border
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
