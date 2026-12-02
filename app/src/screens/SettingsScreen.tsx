import { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { runningVersion, updateNow } from "../appVersion";
import { useMusic } from "../host/Music";
import { APP_DOWNLOAD_URL } from "../net/links";
import { canDiscover, canHostOnDevice, isExpoGo } from "../native";
import { spotifyRedirectUri } from "../spotify/auth";
import {
  loadName,
  loadCustomSpotifyClientId,
  loadServerAddress,
  saveName,
  saveServerAddress,
  saveSpotifyClientId,
} from "../storage";
import { colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Heading, Input, Label, Screen } from "../ui";

export function SettingsScreen() {
  const music = useMusic();
  const [name, setName] = useState("");
  const [clientId, setClientId] = useState("");
  const [address, setAddress] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  useEffect(() => {
    loadName().then(setName);
    loadCustomSpotifyClientId().then(setClientId);
    loadServerAddress().then(setAddress);
  }, []);

  async function onSave() {
    await saveName(name.trim());
    await saveSpotifyClientId(clientId);
    await saveServerAddress(address.trim());
    await music.refresh();
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function onUpdate() {
    setUpdating(true);
    setUpdateMessage(null);
    try {
      setUpdateMessage(await updateNow());
    } catch (e) {
      setUpdateMessage(`Update fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUpdating(false);
    }
  }

  async function onSpotify() {
    setError(null);
    try {
      if (music.loggedIn) await music.logout();
      else {
        await onSave();
        await music.login();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Screen footer={<Button title={saved ? "Gespeichert ✓" : "Speichern"} onPress={onSave} />}>
      <Label>Dein Name</Label>
      <Input value={name} onChangeText={setName} placeholder="z. B. Leif" maxLength={24} />

      <Heading>Spotify (für Hosts)</Heading>
      <Card>
        <Body>
          Nur der Host braucht Spotify Premium. Dein Spotify-Konto muss vom App-Betreiber freigeschaltet sein (max. 5
          Konten). Wird die Anmeldung abgelehnt, fehlt die Freischaltung.
        </Body>
        <Button
          title={music.loggedIn ? "Von Spotify abmelden" : "Bei Spotify anmelden"}
          size="sm"
          variant="secondary"
          onPress={onSpotify}
        />
        <ErrorText>{error}</ErrorText>
      </Card>

      <Card color={colors.surface}>
        <Body muted style={styles.small}>
          Optional, eigene Spotify-App: Auf{" "}
          <Text style={styles.link} onPress={() => Linking.openURL("https://developer.spotify.com/dashboard")}>
            developer.spotify.com/dashboard
          </Text>{" "}
          eine App anlegen (API: „Web API“), diese Redirect-URI eintragen und die Client-ID hier einfügen. Leer lassen =
          eingebaute App.
        </Body>
        <Text selectable style={styles.mono}>
          {spotifyRedirectUri()}
        </Text>
        <Input
          value={clientId}
          onChangeText={setClientId}
          placeholder="Eigene Client-ID (optional)"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Card>

      <Heading>Netzwerk</Heading>
      <Card color={colors.surface}>
        <Body>
          Hosten auf diesem Handy: {canHostOnDevice ? "✓ verfügbar" : "✗ nicht verfügbar"}
          {"\n"}Lobby-Suche (mDNS): {canDiscover ? "✓ verfügbar" : "✗ nicht verfügbar"}
        </Body>
        {isExpoGo && (
          <Body muted style={styles.small}>
            Du nutzt Expo Go. Für Hosten auf dem Handy und die Lobby-Suche brauchst du den Development Build (siehe
            README).
          </Body>
        )}
        <Label>Dev-Server-Adresse</Label>
        <Input
          value={address}
          onChangeText={setAddress}
          placeholder="192.168.0.42:3000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Body muted style={styles.small}>
          Wird zum Hosten genutzt, wenn das Handy selbst keinen Server starten kann (PC: „npm run dev“).
        </Body>
      </Card>

      <Heading>App weitergeben</Heading>
      <Card color={colors.surface} style={styles.center}>
        <View style={styles.qr}>
          <QRCode value={APP_DOWNLOAD_URL} size={160} color={colors.ink} backgroundColor={colors.card} />
        </View>
        <Body muted style={[styles.small, styles.centerText]}>
          Immer die neueste Android-App. Zum Mitspielen reicht auch der Browser: einfach den Lobby-QR-Code scannen.
        </Body>
      </Card>

      <Heading>App-Version</Heading>
      <Card color={colors.surface}>
        <Text selectable style={styles.mono}>
          {runningVersion()}
        </Text>
        <Button title="Nach Update suchen" size="sm" variant="secondary" busy={updating} onPress={onUpdate} />
        {updateMessage && <Body muted>{updateMessage}</Body>}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { color: colors.primary, fontFamily: fonts.bold, textDecorationLine: "underline" },
  mono: {
    fontFamily: "monospace",
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.faint,
    padding: 8,
    borderRadius: 8,
  },
  small: { fontSize: 13 },
  center: { alignItems: "center" },
  centerText: { textAlign: "center" },
  qr: { padding: space.sm, backgroundColor: colors.card, borderRadius: radius.md },
});
