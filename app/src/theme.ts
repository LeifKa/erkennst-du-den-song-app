// Design tokens.
//
// Two worlds:
//  - Host and menus: plain and light. White page, soft grey surfaces instead
//    of outlines, one accent — the buzzer red.
//  - Team phones: the whole screen is the team color, so you can see across
//    the room who is who. The buzzer on top is the same red for everyone;
//    the team colors are picked to stand out against that red (no reds,
//    oranges or pinks).

export const colors = {
  bg: "#FFFFFF",
  /** Grouped content (cards, lists) on the white page. */
  surface: "#F3F3F6",
  /** Pure white, for content on colored backgrounds and text on the accent. */
  card: "#FFFFFF",
  ink: "#17171C",
  muted: "#6C6E7A",
  /** Dividers and inactive tracks. */
  faint: "#E4E5EA",
  /** The buzzer red — the one accent color. */
  primary: "#E3202E",
  primaryPressed: "#B8141F",
  /** Pale accent for "this needs your attention" cards. */
  accentSoft: "#FDECEC",
  success: "#13A05A",
  successSoft: "#E3F6EC",
  danger: "#E3202E",
  /** Swipe-to-queue strip — Spotify's green, so the gesture feels familiar. */
  queue: "#1DB954",
  /** The strip before the threshold is reached. */
  queueSoft: "#7FD6A0",
  disabled: "#D7D8DE",
};

/** A team color plus the text color that reads on it. */
export type TeamColor = { bg: string; ink: string; name: string };

/** Team colors, indexed by Team.color from the server (MAX_TEAMS = 8). */
export const teamPalette: TeamColor[] = [
  { name: "Blau", bg: "#2F6BFF", ink: "#FFFFFF" },
  { name: "Gelb", bg: "#FFC928", ink: "#2A2100" },
  { name: "Türkis", bg: "#14B8A6", ink: "#04312C" },
  { name: "Violett", bg: "#7C4DFF", ink: "#FFFFFF" },
  { name: "Grün", bg: "#2DB563", ink: "#062B15" },
  { name: "Himmel", bg: "#5CC8FF", ink: "#06293D" },
  { name: "Limette", bg: "#B6DE45", ink: "#1E2A00" },
  { name: "Nacht", bg: "#1F2B5C", ink: "#FFFFFF" },
];

export const teamColors = teamPalette.map((t) => t.bg);

export function teamColor(index: number): string {
  return teamPalette[index % teamPalette.length].bg;
}

export function teamInk(index: number): string {
  return teamPalette[index % teamPalette.length].ink;
}

/** Text color on a team background, slightly faded (secondary text). */
export function teamInkMuted(index: number): string {
  return teamInk(index) + "B3";
}

/**
 * Answer countdown color: green while there is plenty of time, yellow in
 * the middle, red at the end (and it stays red at 0).
 * `fraction` = remaining / total, 1 → 0.
 */
export function answerColor(fraction: number): string {
  const f = Math.min(1, Math.max(0, fraction));
  const green: Rgb = [19, 160, 90];
  const yellow: Rgb = [245, 176, 0];
  const red: Rgb = [227, 32, 46];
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

export const radius = { sm: 10, md: 14, lg: 22, pill: 999 };
/** Outlines are gone; kept as hairlines so older styles stay valid. */
export const border = { width: 0, edge: 0 };
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
