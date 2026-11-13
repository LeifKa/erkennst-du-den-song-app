import type { ReactNode } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import type { LobbyState, Settings, SongInfo, Team } from "../engine/protocol";
import { useGameConnection } from "../GameConnection";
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

/** The game settings as short labels (shown to teams, read-only). */
export function settingsLabels(settings: Settings): string[] {
  return [
    settings.winMode === "points" ? `🏁 ${settings.targetPoints} Punkte zum Sieg` : `🏁 ${settings.totalRounds} Runden`,
    `⏱ ${settings.answerTimeSec} s Antwortzeit`,
    `✅ ${SCORING_LABEL[settings.scoring]}`,
  ];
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
    <Card color={mine ? teamColor(team.color) + "40" : colors.card} style={styles.teamCard}>
      <Row>
        <TeamDot color={team.color} size={18} />
        <Text style={styles.teamCardName} numberOfLines={1}>
          {team.name}
          {mine ? "  ⭐" : ""}
        </Text>
        <Chip label={status} color={team.ready && team.connected ? colors.mint : undefined} />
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

export function RoundCounter({ lobby }: { lobby: LobbyState }) {
  const { settings } = lobby;
  const round = Math.max(lobby.round.number, 1);
  return (
    <Chip
      label={
        settings.winMode === "rounds"
          ? `Runde ${round} / ${settings.totalRounds}`
          : `Runde ${round} · Ziel ${settings.targetPoints} P.`
      }
      color={colors.yellow}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  board: {
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    overflow: "hidden",
  },
  boardRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: 10 },
  boardDivider: { borderTopWidth: 1.5, borderTopColor: colors.faint },
  rank: { fontFamily: fonts.bold, fontSize: 15, color: colors.muted, width: 18 },
  teamName: { flex: 1, fontFamily: fonts.medium, fontSize: 17, color: colors.ink },
  lockedName: { color: colors.muted, textDecorationLine: "line-through" },
  score: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  teamCard: { gap: 6 },
  teamCardName: { flex: 1, fontFamily: fonts.bold, fontSize: 19, color: colors.ink },
  song: { flexDirection: "row", alignItems: "center", gap: space.md },
  cover: { width: 76, height: 76, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.ink },
  coverEmpty: { backgroundColor: colors.lilac, alignItems: "center", justifyContent: "center" },
  coverNote: { fontSize: 36, color: colors.card },
  caption: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, textTransform: "uppercase", letterSpacing: 1 },
  songTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink },
  songArtist: { fontFamily: fonts.regular, fontSize: 16, color: colors.muted },
  banner: { backgroundColor: colors.yellow, paddingVertical: 6, borderBottomWidth: 2, borderColor: colors.ink },
  bannerText: { fontFamily: fonts.medium, textAlign: "center", color: colors.ink },
});
