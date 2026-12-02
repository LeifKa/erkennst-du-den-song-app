import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useState } from "react";
import { Alert, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SETTINGS_LIMITS, type ScoringMode, type Settings, type WinMode } from "../engine/protocol";
import { useGameConnection } from "../GameConnection";
import { useMusic } from "../host/Music";
import { buildWebJoinLink } from "../net/links";
import type { ScreenProps } from "../navigation";
import { colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Heading, Label, Screen, Segmented, Stepper } from "../ui";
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
  const link = hostInfo?.ip ? buildWebJoinLink({ host: hostInfo.ip, port: hostInfo.port, code: lobby.code }) : null;
  const activeTeams = lobby.teams.filter((t) => t.connected);
  const readyTeams = activeTeams.filter((t) => t.ready).length;
  const solo = lobby.teams.length === 0; // the host tries the app alone
  const canStart = solo || (activeTeams.length > 0 && readyTeams === activeTeams.length);

  function confirmClose() {
    Alert.alert("Lobby schließen?", "Alle Spieler fliegen raus.", [
      { text: "Abbrechen", style: "cancel" },
      { text: "Schließen", style: "destructive", onPress: leave },
    ]);
  }

  function update(patch: Partial<Settings>) {
    request({ t: "host:settings", settings: patch }).catch((e: Error) => setError(e.message));
  }

  function kick(teamId: string, name: string) {
    Alert.alert(`${name} entfernen?`, undefined, [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Entfernen",
        style: "destructive",
        onPress: () => request({ t: "host:kick", teamId }).catch((e: Error) => setError(e.message)),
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
              title={
                solo
                  ? "Ohne Teams starten (Test)"
                  : activeTeams.length === 0
                    ? "Warte auf Teams …"
                    : canStart
                      ? "Spiel starten"
                      : `Warte auf Teams (${readyTeams}/${activeTeams.length} bereit)`
              }
              icon="🚀"
              size="lg"
              onPress={onStart}
              busy={busy}
              disabled={!canStart}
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
            Mit der Handykamera scannen: Der Buzzer läuft im Browser, auch ohne App und auf dem iPhone. Mit
            App: „Mitspielen“ → QR-Code scannen.
            {hostInfo?.ip ? `\n${hostInfo.ip}:${hostInfo.port}` : ""}
            {hostInfo && !hostInfo.embedded ? " (Dev-Server)" : ""}
          </Body>
        </Card>

        <Heading>
          Teams <Text style={styles.count}>({lobby.teams.length})</Text>
        </Heading>
        {lobby.teams.length === 0 && <Body muted>Noch keine Teams. Jedes Handy, das beitritt, ist ein Team.</Body>}
        {lobby.teams.map((team) => (
          <Pressable key={team.id} onLongPress={() => kick(team.id, team.name)}>
            <TeamCard team={team} />
          </Pressable>
        ))}
        {lobby.teams.length > 0 && <Body muted style={styles.hint}>Lange auf ein Team drücken, um es zu entfernen.</Body>}

        <Heading>Musik</Heading>
        <Card color={music.source || music.queued ? colors.successSoft : colors.surface}>
          <Body>
            {music.source
              ? `🎲 Zufalls-Pool: ${music.source.label} · ${music.source.tracks.length} Songs`
              : music.loggedIn
                ? "Noch keine Musik gewählt — du kannst auch während des Spiels Songs einzeln aussuchen."
                : "Ohne Spotify: Du spielst die Songs selbst ab und startest Runden per Knopf."}
            {music.queued ? `\n▶ Erster Song: ${music.queued.title} — ${music.queued.artist}` : ""}
            {music.upNext.length > 1 ? `\n+ ${music.upNext.length - 1} weitere in der Warteschlange` : ""}
          </Body>
          <Button
            title={music.source || music.queued ? "Musik ändern" : "Musik wählen"}
            size="sm"
            variant="secondary"
            onPress={() => navigation.navigate("MusicSource")}
          />
        </Card>

        <Heading>Einstellungen</Heading>
        <Card>
          <Label>Wer gewinnt?</Label>
          <Segmented<WinMode>
            value={settings.winMode}
            onChange={(v) => update({ winMode: v })}
            options={[
              { value: "points", label: "Zuerst X Punkte" },
              { value: "rounds", label: "Feste Runden" },
            ]}
          />
          {settings.winMode === "points" ? (
            <Stepper
              label="Punkte zum Sieg"
              value={settings.targetPoints}
              {...SETTINGS_LIMITS.targetPoints}
              onChange={(v) => update({ targetPoints: v })}
            />
          ) : (
            <Stepper
              label="Runden"
              value={settings.totalRounds}
              {...SETTINGS_LIMITS.totalRounds}
              onChange={(v) => update({ totalRounds: v })}
            />
          )}
          <Stepper
            label="Antwortzeit"
            hint="ab dem Buzzern"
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
  joinCard: { alignItems: "center", backgroundColor: colors.surface },
  code: { fontFamily: fonts.bold, fontSize: 56, letterSpacing: 12, color: colors.ink },
  qr: { padding: space.sm, backgroundColor: colors.surface, borderRadius: radius.md },
  center: { textAlign: "center" },
  count: { fontFamily: fonts.regular, fontSize: 16, color: colors.muted },
  hint: { fontSize: 13 },
});
