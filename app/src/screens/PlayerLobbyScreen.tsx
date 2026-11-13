import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { PopIn } from "../effects";
import { useGameConnection } from "../GameConnection";
import { playSfx } from "../sound";
import { border, colors, fonts, radius, space, teamColor } from "../theme";
import { Body, Button, ErrorText, Heading, Screen } from "../ui";
import { ConnectionBanner, SettingsOverview, TeamCard } from "./parts";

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
      <ConnectionBanner />
      <Screen
        footer={
          <>
            <Button
              title={ready ? "Bereit ✓  (nochmal tippen = doch nicht)" : "Wir sind bereit!"}
              icon={ready ? undefined : "🙌"}
              size="lg"
              variant={ready ? "success" : "primary"}
              onPress={toggleReady}
              busy={busy}
            />
            <Button title="Lobby verlassen" variant="ghost" onPress={leave} />
          </>
        }
      >
        {me && (
          <PopIn>
            <View style={[styles.hero, { backgroundColor: teamColor(me.color) }]}>
              <Text style={styles.heroLabel}>Ihr seid</Text>
              <Text style={styles.heroName} numberOfLines={2}>
                {me.name}
              </Text>
              <Text style={styles.heroCode}>Lobby {lobby.code}</Text>
            </View>
          </PopIn>
        )}

        <View style={styles.status}>
          <Text style={styles.statusCount}>
            {readyCount} / {active.length}
          </Text>
          <Body muted style={styles.statusText}>
            {ready
              ? readyCount === active.length
                ? "Alle bereit — gleich startet der Host!"
                : "Teams bereit. Wartet auf die anderen …"
              : "Teams bereit. Tippt unten, wenn ihr loslegen wollt!"}
          </Body>
        </View>

        <Heading>So wird gespielt</Heading>
        <SettingsOverview settings={lobby.settings} />

        <Heading>Andere Teams</Heading>
        {others.length === 0 && <Body muted>Noch keine anderen Teams da — sagt ihnen den Code {lobby.code}!</Body>}
        {others.map((team) => (
          <TeamCard key={team.id} team={team} />
        ))}
        <ErrorText>{error}</ErrorText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: 2,
    paddingVertical: space.lg,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    transform: [{ rotate: "-1.5deg" }],
    marginTop: space.sm,
  },
  heroLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink, textTransform: "uppercase", letterSpacing: 2 },
  heroName: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, color: colors.ink, textAlign: "center" },
  heroCode: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink, opacity: 0.7, letterSpacing: 1 },
  status: { flexDirection: "row", alignItems: "center", gap: space.md },
  statusCount: { fontFamily: fonts.bold, fontSize: 30, color: colors.ink },
  statusText: { flex: 1 },
});
