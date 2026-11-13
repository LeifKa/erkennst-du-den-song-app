import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { useGameConnection } from "../GameConnection";
import { playSfx } from "../sound";
import { colors, fonts } from "../theme";
import { Body, Button, Card, ErrorText, Heading, Screen } from "../ui";
import { ConnectionBanner, settingsLabels, TeamCard } from "./parts";

// Waiting lobby of a team (= this device). The settings are shown, not
// edited — only the host changes them. The game starts once every team is
// ready and the host presses start.

export function PlayerLobbyScreen() {
  const { lobby, myId, request, leave } = useGameConnection();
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
  const me = lobby.teams.find((t) => t.id === myId);
  const ready = !!me?.ready;
  const others = lobby.teams.filter((t) => t.id !== myId);

  async function toggleReady() {
    setBusy(true);
    setError(null);
    try {
      await request({ t: "team:ready", ready: !ready });
      if (!ready) playSfx("pop");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ConnectionBanner />
      <Screen
        footer={
          <>
            <Button
              title={ready ? "Bereit ✓ (tippen zum Zurücknehmen)" : "Wir sind bereit!"}
              icon={ready ? undefined : "🙌"}
              size="lg"
              variant={ready ? "secondary" : "primary"}
              onPress={toggleReady}
              busy={busy}
            />
            <Button title="Lobby verlassen" variant="ghost" onPress={leave} />
          </>
        }
      >
        <View style={styles.header}>
          <Text style={styles.codeLabel}>Lobby</Text>
          <Text style={styles.code}>{lobby.code}</Text>
          <Body muted>{ready ? "Warte, bis alle bereit sind und der Host startet …" : "Drückt auf „Bereit“, wenn ihr loslegen wollt!"}</Body>
        </View>

        {me && <TeamCard team={me} mine />}

        <Heading>Spieleinstellungen</Heading>
        <Card color={colors.faint}>
          {settingsLabels(lobby.settings).map((label) => (
            <Text key={label} style={styles.setting}>
              {label}
            </Text>
          ))}
        </Card>

        <Heading>Andere Teams</Heading>
        {others.length === 0 && <Body muted>Noch keine anderen Teams da.</Body>}
        {others.map((team) => (
          <TeamCard key={team.id} team={team} />
        ))}
        <ErrorText>{error}</ErrorText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "center", gap: 2, marginTop: 8 },
  codeLabel: { fontFamily: fonts.medium, color: colors.muted, fontSize: 14, textTransform: "uppercase", letterSpacing: 2 },
  code: { fontFamily: fonts.bold, fontSize: 52, letterSpacing: 10, color: colors.ink },
  setting: { fontFamily: fonts.medium, fontSize: 17, color: colors.ink, paddingVertical: 2 },
});
