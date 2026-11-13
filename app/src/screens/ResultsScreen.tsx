import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { Confetti, PopIn } from "../effects";
import { useGameConnection } from "../GameConnection";
import { playSfx } from "../sound";
import { border, colors, fonts, radius, space, teamColor } from "../theme";
import { Body, Button, Card, Heading, Screen } from "../ui";
import { teamsByScore } from "./parts";

export function ResultsScreen() {
  const { lobby, role, myId, request, leave } = useGameConnection();
  const [confetti, setConfetti] = useState(0);

  useEffect(() => {
    playSfx("fanfare");
    const t = setTimeout(() => setConfetti(1), 400);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  if (!lobby) return null;
  const ranking = teamsByScore(lobby);
  const myTeam = lobby.teams.find((t) => t.id === myId);
  const readyCount = lobby.teams.filter((t) => t.ready && t.connected).length;
  const podium = [ranking[1], ranking[0], ranking[2]]; // 2nd, 1st, 3rd — classic podium order
  const tie = ranking.length > 1 && ranking[0].score === ranking[1].score;

  return (
    <>
      <Screen
        footer={
          role === "host" ? (
            <>
              <Button
                title={`Zurück in die Lobby (${readyCount}/${lobby.teams.filter((t) => t.connected).length} bereit)`}
                icon="🔁"
                size="lg"
                onPress={() => request({ t: "game:restart" })}
              />
              <Button title="Lobby schließen" variant="ghost" onPress={leave} />
            </>
          ) : (
            <>
              {/* "Weiter" = ready for the next game; the host brings everyone back to the lobby. */}
              <Button
                title={myTeam?.ready ? "Warte auf den Host …" : "Weiter"}
                icon="👉"
                size="lg"
                disabled={!!myTeam?.ready}
                onPress={() => request({ t: "team:ready", ready: true }).catch(() => {})}
              />
              <Button title="Zurück zum Start" variant="ghost" onPress={leave} />
            </>
          )
        }
      >
        <Text style={styles.title}>{tie ? "Unentschieden!" : `${ranking[0]?.name ?? "—"} gewinnt!`}</Text>

        <View style={styles.podium}>
          {podium.map((team, i) =>
            team ? (
              <PopIn key={team.id} delay={[300, 0, 500][i]}>
                <View style={styles.place}>
                  <Text style={styles.medal}>{["🥈", "🥇", "🥉"][i]}</Text>
                  <Text style={styles.placeName} numberOfLines={2}>
                    {team.name}
                  </Text>
                  <View
                    style={[
                      styles.block,
                      { height: [90, 130, 64][i], backgroundColor: teamColor(team.color) },
                    ]}
                  >
                    <Text style={styles.blockScore}>{team.score}</Text>
                  </View>
                </View>
              </PopIn>
            ) : (
              <View key={i} style={styles.place} />
            ),
          )}
        </View>

        {ranking.length > 3 && (
          <Card>
            {ranking.slice(3).map((team, i) => (
              <Body key={team.id}>
                {i + 4}. {team.name} — {team.score} P.
              </Body>
            ))}
          </Card>
        )}


        <Heading>Gespielte Songs</Heading>
        <Card>
          {lobby.history.length === 0 && <Body muted>Keine Runde gespielt.</Body>}
          {lobby.history.map((r) => (
            <View key={r.number} style={styles.songRow}>
              <Text style={styles.songNo}>{r.number}</Text>
              <View style={styles.flex}>
                <Body numberOfLines={1}>{r.song ? `${r.song.title} — ${r.song.artist}` : "Song ohne Angabe"}</Body>
                <Body muted style={styles.small}>
                  {r.winnerTeamId
                    ? `${lobby.teams.find((t) => t.id === r.winnerTeamId)?.name ?? "?"} (+${r.points})`
                    : "nicht erkannt"}
                </Body>
              </View>
            </View>
          ))}
        </Card>
        <Body muted style={styles.small}>Dieses Spiel ist unter „Vergangene Spiele“ gespeichert.</Body>
      </Screen>
      <Confetti trigger={confetti} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold, color: colors.ink },
  small: { fontSize: 13 },
  title: { fontFamily: fonts.bold, fontSize: 32, color: colors.ink, textAlign: "center", marginTop: space.md },
  podium: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: space.sm, marginVertical: space.md },
  place: { width: 100, alignItems: "center", gap: 4 },
  medal: { fontSize: 34 },
  placeName: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink, textAlign: "center" },
  block: {
    width: "100%",
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    alignItems: "center",
    paddingTop: 8,
  },
  blockScore: { fontFamily: fonts.bold, fontSize: 26, color: colors.ink },
  songRow: { flexDirection: "row", gap: space.sm, alignItems: "center", paddingVertical: 4 },
  songNo: { fontFamily: fonts.bold, fontSize: 16, color: colors.muted, width: 24 },
});
