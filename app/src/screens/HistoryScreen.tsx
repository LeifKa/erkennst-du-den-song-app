import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { clearSessions, deleteSession, loadSessions, type SessionRecord } from "../history";
import type { ScreenProps } from "../navigation";
import { border, colors, fonts, radius, space, teamColor } from "../theme";
import { Body, Button, Card, Chip, Heading, Row, Screen, TeamDot } from "../ui";

function formatDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function HistoryScreen({ navigation }: ScreenProps<"History">) {
  const [sessions, setSessions] = useState<SessionRecord[] | null>(null);

  // Reload whenever the screen comes back into view (e.g. after deleting one).
  useFocusEffect(
    useCallback(() => {
      loadSessions().then(setSessions);
    }, []),
  );

  function onClear() {
    Alert.alert("Alle Spiele löschen?", "Der Verlauf auf diesem Handy wird geleert.", [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Löschen",
        style: "destructive",
        onPress: () => clearSessions().then(() => setSessions([])),
      },
    ]);
  }

  if (sessions === null) return <Screen>{null}</Screen>;

  return (
    <Screen>
      {sessions.length === 0 ? (
        <Card color={colors.faint}>
          <Body muted>
            Noch keine Spiele. Sobald ein Spiel mit mindestens einer Runde endet, landet es hier — nur auf diesem
            Handy, ganz ohne Account.
          </Body>
        </Card>
      ) : (
        sessions.map((s) => {
          const winner = s.teams[0];
          return (
            <Pressable
              key={s.id}
              onPress={() => navigation.navigate("HistoryDetail", { id: s.id })}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <Row style={styles.between}>
                <Text style={styles.date}>{formatDate(s.date)}</Text>
                <Chip label={s.role === "host" ? "Host" : (s.myTeam ?? "Spieler")} color={s.role === "host" ? colors.yellow : colors.faint} />
              </Row>
              {winner && (
                <Row>
                  <Text style={styles.trophy}>🏆</Text>
                  <TeamDot color={winner.color} />
                  <Text style={styles.winner} numberOfLines={1}>
                    {winner.name} · {winner.score} P.
                  </Text>
                </Row>
              )}
              <Body muted style={styles.small}>
                {s.rounds.length} Songs · {s.teams.length} Teams{s.finished ? "" : " · abgebrochen"}
              </Body>
            </Pressable>
          );
        })
      )}
      {sessions.length > 0 && <Button title="Verlauf löschen" variant="ghost" onPress={onClear} />}
    </Screen>
  );
}

export function HistoryDetailScreen({ navigation, route }: ScreenProps<"HistoryDetail">) {
  const [session, setSession] = useState<SessionRecord | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadSessions().then((all) => setSession(all.find((s) => s.id === route.params.id) ?? null));
    }, [route.params.id]),
  );

  if (!session) return <Screen>{null}</Screen>;

  return (
    <Screen
      footer={
        <Button
          title="Dieses Spiel löschen"
          variant="ghost"
          onPress={() => deleteSession(session.id).then(() => navigation.goBack())}
        />
      }
    >
      <Body muted>
        {formatDate(session.date)} · Lobby {session.code}
        {session.finished ? "" : " · abgebrochen"}
      </Body>
      <Heading>Endstand</Heading>
      <View style={styles.board}>
        {session.teams.map((t, i) => (
          <View key={t.name} style={[styles.boardRow, { backgroundColor: teamColor(t.color) + (i === 0 ? "55" : "22") }]}>
            <Text style={styles.rank}>{i + 1}.</Text>
            <View style={styles.flex}>
              <Text style={styles.teamName}>
                {t.name}
                {t.name === session.myTeam ? "  ⭐" : ""}
              </Text>
              {t.members?.length ? <Text style={styles.members}>{t.members.join(", ")}</Text> : null}
            </View>
            <Text style={styles.score}>{t.score}</Text>
          </View>
        ))}
      </View>
      <Heading>Songs</Heading>
      <Card>
        {session.rounds.map((r) => (
          <View key={r.number} style={styles.songRow}>
            <Text style={styles.rank}>{r.number}</Text>
            <View style={styles.flex}>
              <Body numberOfLines={1}>{r.song ? `${r.song.title} — ${r.song.artist}` : "Song ohne Angabe"}</Body>
              <Body muted style={styles.small}>
                {r.winner ? `${r.winner} (+${r.points})` : "nicht erkannt"}
              </Body>
            </View>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { justifyContent: "space-between" },
  small: { fontSize: 13 },
  item: {
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 6,
  },
  pressed: { borderBottomWidth: border.width, marginTop: border.edge - border.width },
  date: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  trophy: { fontSize: 18 },
  winner: { fontFamily: fonts.medium, fontSize: 17, color: colors.ink, flex: 1 },
  board: {
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.card,
  },
  boardRow: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md },
  rank: { fontFamily: fonts.bold, fontSize: 16, color: colors.muted, width: 26 },
  teamName: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  members: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  score: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink },
  songRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 4 },
});
