import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { useGameConnection } from "../GameConnection";
import { playSfx } from "../sound";
import { colors, fonts } from "../theme";
import { Body, Button, Card, Chip, ErrorText, Heading, Input, Label, Row, Screen } from "../ui";
import { ConnectionBanner, SCORING_LABEL, TeamCard } from "./parts";

// Team selection. Also shown during a running game to latecomers who have
// no team yet — without a team there's no buzzer.

export function PlayerLobbyScreen() {
  const { lobby, myId, request, leave } = useGameConnection();
  const [teamName, setTeamName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only this screen on the stack: Android back = leave the lobby.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  if (!lobby) return null;
  const me = lobby.players.find((p) => p.id === myId);
  const myTeamId = me?.teamId ?? null;
  const canSwitch = lobby.phase === "lobby" || !myTeamId;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      playSfx("pop");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function onCreateTeam() {
    const name = teamName.trim();
    if (!name) return;
    act(async () => {
      await request({ t: "team:create", name });
      setTeamName("");
    });
  }

  return (
    <>
      <ConnectionBanner />
      <Screen footer={<Button title="Lobby verlassen" variant="ghost" onPress={leave} />}>
        <View style={styles.header}>
          <Text style={styles.codeLabel}>Lobby</Text>
          <Text style={styles.code}>{lobby.code}</Text>
          <Body muted>{myTeamId ? "Warte, bis der Host das Spiel startet …" : "Wähle ein Team oder gründe eins!"}</Body>
        </View>

        <Row style={styles.chips}>
          <Chip label={`${lobby.settings.totalRounds} Runden`} />
          <Chip label={`${lobby.settings.answerTimeSec} s Antwortzeit`} />
          <Chip label={SCORING_LABEL[lobby.settings.scoring]} />
        </Row>

        <Heading>Teams</Heading>
        {lobby.teams.length === 0 && <Body muted>Noch keine Teams — sei die/der Erste!</Body>}
        {lobby.teams.map((team) => {
          const mine = team.id === myTeamId;
          const full = lobby.players.filter((p) => p.teamId === team.id).length >= lobby.settings.maxTeamSize;
          return (
            <TeamCard
              key={team.id}
              lobby={lobby}
              team={team}
              mine={mine}
              footer={
                mine ? (
                  <Text style={styles.mine}>⭐ Dein Team</Text>
                ) : canSwitch ? (
                  <Button
                    title={full ? "Team ist voll" : "Beitreten"}
                    size="sm"
                    variant="secondary"
                    disabled={full || busy}
                    onPress={() => act(() => request({ t: "team:join", teamId: team.id }))}
                  />
                ) : null
              }
            />
          );
        })}

        {canSwitch && (
          <Card color={colors.faint}>
            <Label>Neues Team gründen</Label>
            <Row>
              <Input
                style={styles.flex}
                value={teamName}
                onChangeText={setTeamName}
                placeholder="Teamname"
                maxLength={24}
                onSubmitEditing={onCreateTeam}
              />
              <Button title="Los" size="sm" onPress={onCreateTeam} disabled={!teamName.trim() || busy} />
            </Row>
          </Card>
        )}
        <ErrorText>{error}</ErrorText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: "center", gap: 2, marginTop: 8 },
  codeLabel: { fontFamily: fonts.medium, color: colors.muted, fontSize: 14, textTransform: "uppercase", letterSpacing: 2 },
  code: { fontFamily: fonts.bold, fontSize: 52, letterSpacing: 10, color: colors.ink },
  chips: { flexWrap: "wrap", justifyContent: "center" },
  mine: { fontFamily: fonts.bold, color: colors.ink, fontSize: 15 },
});
