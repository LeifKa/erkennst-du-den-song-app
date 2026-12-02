import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { PopIn } from "../effects";
import { useGameConnection } from "../GameConnection";
import { playSfx } from "../sound";
import { fonts, space, teamColor, teamInk } from "../theme";
import { Button, ErrorText, Screen } from "../ui";
import { ConnectionBanner, SettingsOverview, TeamCard } from "./parts";

// Waiting lobby of a team (= this device). From here on the whole phone is
// the team color. The settings are shown, not edited — only the host
// changes them. The game starts once every team is ready and the host
// presses start.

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
  const color = me?.color ?? 0;
  const ink = teamInk(color);
  const ready = !!me?.ready;
  const others = lobby.teams.filter((t) => t.id !== myId);
  const active = lobby.teams.filter((t) => t.connected);
  const readyCount = active.filter((t) => t.ready).length;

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
      <StatusBar style={ink === "#FFFFFF" ? "light" : "dark"} />
      <ConnectionBanner />
      <Screen
        background={teamColor(color)}
        footer={
          <>
            <Button
              title={ready ? "Bereit. Doch noch nicht?" : "Wir sind bereit"}
              size="lg"
              variant={ready ? "secondary" : "primary"}
              onPress={toggleReady}
              busy={busy}
              style={ready ? styles.readyButton : undefined}
            />
            <Button title="Lobby verlassen" variant="ghost" tint={ink} onPress={leave} />
          </>
        }
      >
        {me && (
          <PopIn>
            <View style={styles.hero}>
              <Text style={[styles.heroLabel, { color: ink }]}>Ihr spielt als</Text>
              <Text style={[styles.heroName, { color: ink }]} numberOfLines={2}>
                {me.name}
              </Text>
              <Text style={[styles.heroCode, { color: ink }]}>Lobby {lobby.code}</Text>
            </View>
          </PopIn>
        )}

        <View style={styles.status}>
          <Text style={[styles.statusCount, { color: ink }]}>
            {readyCount}/{active.length}
          </Text>
          <Text style={[styles.statusText, { color: ink }]}>
            {ready
              ? readyCount === active.length
                ? "Alle bereit. Gleich startet der Host."
                : "Teams bereit. Wartet auf die anderen."
              : "Teams bereit. Tippt unten, wenn ihr loslegen wollt."}
          </Text>
        </View>

        <Text style={[styles.heading, { color: ink }]}>So wird gespielt</Text>
        <SettingsOverview settings={lobby.settings} />

        <Text style={[styles.heading, { color: ink }]}>Andere Teams</Text>
        {others.length === 0 && (
          <Text style={[styles.statusText, { color: ink }]}>
            Noch keine anderen Teams da. Sagt ihnen den Code {lobby.code}.
          </Text>
        )}
        {others.map((team) => (
          <TeamCard key={team.id} team={team} />
        ))}
        <ErrorText>{error}</ErrorText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 2, paddingTop: space.xl, paddingBottom: space.md },
  heroLabel: { fontFamily: fonts.medium, fontSize: 16, opacity: 0.8 },
  heroName: { fontFamily: fonts.bold, fontSize: 44, lineHeight: 50, textAlign: "center" },
  heroCode: { fontFamily: fonts.medium, fontSize: 15, opacity: 0.7, letterSpacing: 1 },
  status: { flexDirection: "row", alignItems: "center", gap: space.md },
  statusCount: { fontFamily: fonts.bold, fontSize: 30 },
  statusText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, opacity: 0.85 },
  heading: { fontFamily: fonts.bold, fontSize: 19, marginTop: space.xs },
  readyButton: { backgroundColor: "#FFFFFF" },
});
