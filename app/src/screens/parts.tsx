import { useState, type ReactNode } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import type { LobbyState, Settings, SongInfo, Team } from "../engine/protocol";
import type { BuzzInfo } from "../effects";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { border, colors, fonts, radius, space, teamColor } from "../theme";
import { Card, Chip, Row, TeamDot } from "../ui";

// Game-specific pieces shared by host and player screens.

export const SCORING_LABEL: Record<LobbyState["settings"]["scoring"], string> = {
  either: "Titel oder Interpret",
  both: "Titel und Interpret",
  split: "Punkte je Teil",
};

export function teamsByScore(lobby: LobbyState): Team[] {
  return [...lobby.teams].sort((a, b) => b.score - a.score);
}

const SCORING_SHORT: Record<Settings["scoring"], string> = {
  either: "Titel oder Interpret",
  both: "Titel + Interpret",
  split: "Je Teil 1 Punkt",
};

const SCORING_HINT: Record<Settings["scoring"], string> = {
  either: "Titel oder Interpret richtig = 1 Punkt",
  both: "Nur Titel und Interpret zusammen = 1 Punkt",
  split: "Titel und Interpret bringen je 1 Punkt",
};

/** The game settings at a glance, read-only (team lobby). */
export function SettingsOverview({ settings }: { settings: Settings }) {
  const tiles = [
    settings.winMode === "points"
      ? { icon: "🏁", value: `${settings.targetPoints}`, caption: "Punkte zum Sieg" }
      : { icon: "🏁", value: `${settings.totalRounds}`, caption: "Runden" },
    { icon: "⏱", value: `${settings.answerTimeSec} s`, caption: "Antwortzeit nach Buzzer" },
    { icon: "🎯", value: SCORING_SHORT[settings.scoring], caption: "zählt", small: true },
  ];
  return (
    <Card style={styles.overview}>
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <View key={tile.caption} style={styles.tile}>
            <Text style={styles.tileIcon}>{tile.icon}</Text>
            <View style={styles.tileValueBox}>
              <Text style={[styles.tileValue, tile.small && styles.tileValueSmall]} numberOfLines={2}>
                {tile.value}
              </Text>
            </View>
            <Text style={styles.tileCaption}>{tile.caption}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.hint}>
        {settings.winMode === "points"
          ? `Das erste Team mit ${settings.targetPoints} Punkten gewinnt.`
          : `Nach ${settings.totalRounds} Runden gewinnt das Team mit den meisten Punkten.`}{" "}
        {SCORING_HINT[settings.scoring]}. Nur der Host kann das ändern.
      </Text>
    </Card>
  );
}

/** Compact list of teams with scores. */
export function Scoreboard({
  lobby,
  highlightTeamId,
  limit,
}: {
  lobby: LobbyState;
  highlightTeamId?: string | null;
  /** Show only the best `limit` teams (plus the highlighted one). */
  limit?: number;
}) {
  const locked = new Set(lobby.round.lockedTeams);
  return (
    <View style={styles.board}>
      {teamsByScore(lobby).map((team, i) => ({ team, i })).filter(({ team, i }) => limit === undefined || i < limit || team.id === highlightTeamId).map(({ team, i }) => (
        <View
          key={team.id}
          style={[
            styles.boardRow,
            team.id === highlightTeamId && { backgroundColor: teamColor(team.color) + "33" },
            i > 0 && styles.boardDivider,
          ]}
        >
          <Text style={styles.rank}>{i + 1}</Text>
          <TeamDot color={team.color} />
          <Text style={[styles.teamName, locked.has(team.id) && styles.lockedName]} numberOfLines={1}>
            {team.name}
          </Text>
          <Text style={styles.score}>{team.score}</Text>
        </View>
      ))}
    </View>
  );
}

/** One team with its ready state (lobby screens). */
export function TeamCard({ team, mine, footer }: { team: Team; mine?: boolean; footer?: ReactNode }) {
  const status = !team.connected ? "offline" : team.ready ? "✓ bereit" : "wartet …";
  return (
    <Card color={mine ? teamColor(team.color) + "40" : colors.surface} style={styles.teamCard}>
      <Row>
        <TeamDot color={team.color} size={18} />
        <Text style={styles.teamCardName} numberOfLines={1}>
          {team.name}
          {mine ? "  ⭐" : ""}
        </Text>
        <Chip label={status} color={team.ready && team.connected ? colors.successSoft : undefined} />
      </Row>
      {footer}
    </Card>
  );
}

export function SongCard({ song, caption }: { song: SongInfo; caption?: string }) {
  return (
    <Card style={styles.song}>
      {song.coverUrl ? (
        <Image source={{ uri: song.coverUrl }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.coverEmpty]}>
          <Text style={styles.coverNote}>♪</Text>
        </View>
      )}
      <View style={styles.flex}>
        {caption ? <Text style={styles.caption}>{caption}</Text> : null}
        <Text style={styles.songTitle} numberOfLines={2}>
          {song.title || "Unbekannter Titel"}
        </Text>
        <Text style={styles.songArtist} numberOfLines={2}>
          {song.artist}
        </Text>
      </View>
    </Card>
  );
}

/** Who just buzzed — feeds the BuzzReveal wave on every device. */
export function useBuzzReveal(): BuzzInfo | null {
  const { lobby, myId } = useGameConnection();
  const [buzz, setBuzz] = useState<BuzzInfo | null>(null);
  useGameEvents((msg) => {
    if (msg.t !== "buzzed") return;
    const team = lobby?.teams.find((t) => t.id === msg.buzzer.teamId);
    setBuzz((b) => ({
      id: (b?.id ?? 0) + 1,
      name: msg.buzzer.name,
      color: team?.color ?? 0,
      mine: msg.buzzer.teamId === myId,
    }));
  });
  return buzz;
}

/** Shown while the connection is being re-established. */
export function ConnectionBanner() {
  const { status } = useGameConnection();
  if (status !== "reconnecting" && status !== "connecting") return null;
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>Verbindung wird wiederhergestellt …</Text>
    </View>
  );
}

export function roundLabel(lobby: LobbyState): string {
  const { settings } = lobby;
  const round = Math.max(lobby.round.number, 1);
  return settings.winMode === "rounds"
    ? `Runde ${round} von ${settings.totalRounds}`
    : `Runde ${round}, Ziel ${settings.targetPoints} Punkte`;
}

export function RoundCounter({ lobby }: { lobby: LobbyState }) {
  return <Chip label={roundLabel(lobby)} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  board: {
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  boardRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: 10 },
  boardDivider: { borderTopWidth: 1.5, borderTopColor: colors.faint },
  rank: { fontFamily: fonts.bold, fontSize: 15, color: colors.muted, width: 18 },
  teamName: { flex: 1, fontFamily: fonts.medium, fontSize: 17, color: colors.ink },
  lockedName: { color: colors.muted, textDecorationLine: "line-through" },
  score: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  teamCard: { gap: 6 },
  overview: { gap: space.md },
  tiles: { flexDirection: "row", gap: space.sm },
  tile: {
    backgroundColor: colors.card,
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: space.sm + 2,
    paddingHorizontal: 4,
    borderRadius: radius.md,
  },
  tileIcon: { fontSize: 22 },
  tileValue: { fontFamily: fonts.bold, fontSize: 26, color: colors.ink, textAlign: "center" },
  tileValueBox: { minHeight: 40, justifyContent: "center" },
  tileValueSmall: { fontSize: 15, lineHeight: 19 },
  tileCaption: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, textAlign: "center" },
  hint: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted, lineHeight: 19 },
  teamCardName: { flex: 1, fontFamily: fonts.bold, fontSize: 19, color: colors.ink },
  song: { flexDirection: "row", alignItems: "center", gap: space.md },
  cover: { width: 76, height: 76, borderRadius: radius.sm },
  coverEmpty: { backgroundColor: colors.faint, alignItems: "center", justifyContent: "center" },
  coverNote: { fontSize: 36, color: colors.card },
  caption: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, textTransform: "uppercase", letterSpacing: 1 },
  songTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink },
  songArtist: { fontFamily: fonts.regular, fontSize: 16, color: colors.muted },
  banner: { backgroundColor: colors.accentSoft, paddingVertical: 6 },
  bannerText: { fontFamily: fonts.medium, textAlign: "center", color: colors.ink },
});
