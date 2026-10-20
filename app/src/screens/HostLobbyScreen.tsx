import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useState } from "react";
import { Alert, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SETTINGS_LIMITS, type ScoringMode, type Settings } from "../engine/protocol";
import { useGameConnection } from "../GameConnection";
import { useMusic } from "../host/Music";
import { buildJoinLink } from "../links";
import type { ScreenProps } from "../navigation";
import { colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Heading, Label, Row, Screen, Segmented, Stepper } from "../ui";
import { ConnectionBanner, TeamCard } from "./parts";

export function HostLobbyScreen({ navigation }: ScreenProps<"HostLobby">) {
  useKeepAwake(); // the host phone is the server: it must not go to sleep
  const { lobby, hostInfo, request, leave } = useGameConnection();
  const music = useMusic();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmClose();
      return true;
    });
    return () => sub.remove();
  }, []);

  if (!lobby) return null;
  const settings = lobby.settings;
  const link = hostInfo?.ip ? buildJoinLink({ host: hostInfo.ip, port: hostInfo.port, code: lobby.code }) : null;
  const playersWithTeam = lobby.players.filter((p) => p.teamId).length;
  const loners = lobby.players.filter((p) => !p.teamId);

  function confirmClose() {
    Alert.alert("Lobby schließen?", "Alle Spieler fliegen raus.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Schließen", style: "destructive", onPress: leave },
    ]);
  }

  function update(patch: Partial<Settings>) {
    request({ t: "host:settings", settings: patch }).catch((e: Error) => setError(e.message));
  }

  function kick(playerId: string, name: string) {
    Alert.alert(`${name} entfernen?`, undefined, [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Entfernen",
        style: "destructive",
        onPress: () => request({ t: "host:kick", playerId }).catch((e: Error) => setError(e.message)),
      },
    ]);
  }

  async function onStart() {
    setBusy(true);
    setError(null);
    try {
      await request({ t: "game:start" });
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
              title={playersWithTeam === 0 ? "Warte auf Teams …" : "Spiel starten"}
              icon="🚀"
              size="lg"
              onPress={onStart}
              busy={busy}
              disabled={playersWithTeam === 0}
            />
            <Button title="Lobby schließen" variant="ghost" onPress={confirmClose} />
          </>
        }
      >
        <Card style={styles.joinCard}>
          <Text style={styles.code}>{lobby.code}</Text>
          {link ? (
            <View style={styles.qr}>
              <QRCode value={link} size={170} color={colors.ink} backgroundColor={colors.card} />
            </View>
          ) : (
            <Body muted style={styles.center}>
              Kein WLAN erkannt — Spieler brauchen die Adresse dieses Geräts.
            </Body>
          )}
          <Body muted style={styles.center}>
            QR-Code scannen oder in der App unter „Mitspielen“ wählen
            {hostInfo?.ip ? `\n${hostInfo.ip}:${hostInfo.port}` : ""}
            {hostInfo && !hostInfo.embedded ? " (Dev-Server)" : ""}
          </Body>
        </Card>

        <Heading>
          Teams <Text style={styles.count}>({lobby.players.length} Spieler)</Text>
        </Heading>
        {lobby.teams.length === 0 && <Body muted>Noch keine Teams. Spieler gründen sie beim Beitreten.</Body>}
        {lobby.teams.map((team) => (
          <TeamCard
            key={team.id}
            lobby={lobby}
            team={team}
            hideMembers
            footer={
              <Row style={styles.kickRow}>
                {lobby.players
                  .filter((p) => p.teamId === team.id)
                  .map((p) => (
                    <Pressable key={p.id} onLongPress={() => kick(p.id, p.name)} style={styles.kickChip}>
                      <Text style={styles.kickText}>{p.name} ✕</Text>
                    </Pressable>
                  ))}
              </Row>
            }
          />
        ))}
        {loners.length > 0 && <Body muted>Ohne Team: {loners.map((p) => p.name).join(", ")}</Body>}
        {lobby.players.length > 0 && <Body muted style={styles.hint}>Lange auf einen Namen drücken, um zu entfernen.</Body>}

        <Heading>Musik</Heading>
        <Card color={music.source ? colors.mint + "40" : colors.card}>
          <Body>
            {music.source
              ? `🎧 ${music.source.label} · ${music.source.tracks.length} Songs`
              : music.loggedIn
                ? "Noch keine Playlist gewählt"
                : "Ohne Spotify: Du spielst die Songs selbst ab und startest Runden per Knopf."}
          </Body>
          <Button
            title={music.source ? "Andere Musik wählen" : "Musik wählen"}
            size="sm"
            variant="secondary"
            onPress={() => navigation.navigate("MusicSource")}
          />
        </Card>

        <Heading>Einstellungen</Heading>
        <Card>
          <Stepper
            label="Max. Teamgröße"
            value={settings.maxTeamSize}
            {...SETTINGS_LIMITS.maxTeamSize}
            onChange={(v) => update({ maxTeamSize: v })}
          />
          <Stepper
            label="Runden"
            value={settings.totalRounds}
            {...SETTINGS_LIMITS.totalRounds}
            onChange={(v) => update({ totalRounds: v })}
          />
          <Stepper
            label="Antwortzeit"
            unit="s"
            step={5}
            value={settings.answerTimeSec}
            {...SETTINGS_LIMITS.answerTimeSec}
            onChange={(v) => update({ answerTimeSec: v })}
          />
          <Label>Bewertung</Label>
          <Segmented<ScoringMode>
            value={settings.scoring}
            onChange={(v) => update({ scoring: v })}
            options={[
              { value: "either", label: "Titel o. Interpret" },
              { value: "both", label: "Beides" },
              { value: "split", label: "Je Teil 1 P." },
            ]}
          />
        </Card>
        <ErrorText>{error}</ErrorText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  joinCard: { alignItems: "center", backgroundColor: colors.card },
  code: { fontFamily: fonts.bold, fontSize: 56, letterSpacing: 12, color: colors.ink },
  qr: { padding: space.sm, backgroundColor: colors.card, borderRadius: radius.md },
  center: { textAlign: "center" },
  count: { fontFamily: fonts.regular, fontSize: 16, color: colors.muted },
  kickRow: { flexWrap: "wrap", gap: 6 },
  kickChip: { backgroundColor: colors.faint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  kickText: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
  hint: { fontSize: 13 },
});
