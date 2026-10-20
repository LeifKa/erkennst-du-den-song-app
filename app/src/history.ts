import AsyncStorage from "@react-native-async-storage/async-storage";
import type { LobbyState, SongInfo } from "./engine/protocol";

// Session history: a local cache of past games on this device. No server,
// no account — each phone remembers the games it took part in. Stored as one
// JSON array in AsyncStorage; small enough (a few KB per game) for that.

const KEY = "sessionHistory";
const MAX_SESSIONS = 50;

export interface SessionTeam {
  name: string;
  color: number;
  score: number;
  members: string[];
}

export interface SessionRecord {
  /** = LobbyState.gameId, so updating the same game twice doesn't duplicate it. */
  id: string;
  date: number;
  code: string;
  role: "host" | "player";
  /** Name of my team (players only). */
  myTeam: string | null;
  finished: boolean;
  teams: SessionTeam[]; // sorted by score, best first
  rounds: { number: number; song: SongInfo | null; winner: string | null; points: number }[];
}

export async function loadSessions(): Promise<SessionRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SessionRecord[]) : [];
  } catch {
    return [];
  }
}

/** Saves (or updates) the game in `lobby`. Games without a single played round are not worth keeping. */
export async function recordSession(
  lobby: LobbyState,
  role: "host" | "player",
  myId: string,
): Promise<void> {
  if (lobby.phase === "lobby" || lobby.history.length === 0) return;
  const teamName = (id: string | null) => lobby.teams.find((t) => t.id === id)?.name ?? null;
  const me = lobby.players.find((p) => p.id === myId);
  const sessions = await loadSessions();
  const previous = sessions.find((s) => s.id === lobby.gameId);
  const record: SessionRecord = {
    id: lobby.gameId,
    date: previous?.date ?? Date.now(),
    code: lobby.code,
    role,
    myTeam: teamName(me?.teamId ?? null),
    finished: lobby.phase === "finished",
    teams: lobby.teams
      .map((t) => ({
        name: t.name,
        color: t.color,
        score: t.score,
        members: lobby.players.filter((p) => p.teamId === t.id).map((p) => p.name),
      }))
      .sort((a, b) => b.score - a.score),
    rounds: lobby.history.map((r) => ({
      number: r.number,
      song: r.song,
      winner: teamName(r.winnerTeamId),
      points: r.points,
    })),
  };
  const rest = sessions.filter((s) => s.id !== record.id);
  await AsyncStorage.setItem(KEY, JSON.stringify([record, ...rest].slice(0, MAX_SESSIONS)));
}

export async function deleteSession(id: string): Promise<void> {
  const sessions = (await loadSessions()).filter((s) => s.id !== id);
  await AsyncStorage.setItem(KEY, JSON.stringify(sessions));
}

export async function clearSessions(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
