import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useMusic } from "../host/Music";
import type { ScreenProps } from "../navigation";
import type { Playlist, Track } from "../spotify/api";
import { border, colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Heading, Input, Label, Row, Screen, Segmented } from "../ui";

// Quick picks built from Spotify search filters. Search is the only way to get
// songs from outside your own playlists in Spotify's developer mode (2026).
const PRESETS: { label: string; query: string }[] = [
  { label: "60er", query: "year:1960-1969" },
  { label: "70er", query: "year:1970-1979" },
  { label: "80er", query: "year:1980-1989" },
  { label: "90er", query: "year:1990-1999" },
  { label: "2000er", query: "year:2000-2009" },
  { label: "2010er", query: "year:2010-2019" },
  { label: "Aktuell", query: "year:2023-2026" },
  { label: "Deutschpop", query: "genre:german pop" },
  { label: "Deutschrap", query: "genre:german hip hop" },
  { label: "Rock", query: "genre:rock" },
  { label: "Schlager", query: "genre:schlager" },
  { label: "Disney", query: "genre:disney" },
];

export function MusicSourceScreen({ navigation }: ScreenProps<"MusicSource">) {
  const music = useMusic();
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    music.refresh();
  }, []);

  useEffect(() => {
    if (!music.api) return;
    music.api
      .myPlaylists()
      .then(setPlaylists)
      .catch((e: Error) => setError(e.message));
  }, [music.loggedIn, music.clientId]);

  async function choose(label: string, load: () => Promise<Track[]>) {
    setLoading(label);
    setError(null);
    try {
      const tracks = await load();
      if (tracks.length === 0) throw new Error("Keine abspielbaren Songs gefunden");
      music.setSource({ label, tracks });
      navigation.goBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(null);
    }
  }

  async function onLogin() {
    setError(null);
    try {
      await music.login();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  if (!music.clientId) {
    return (
      <Screen>
        <Card color={colors.yellow}>
          <Heading>Spotify einrichten</Heading>
          <Body>
            Für Spotify brauchst du eine eigene, kostenlose Client-ID aus dem Spotify-Developer-Dashboard. Trag
            sie in den Einstellungen ein — die Anleitung steht dort.
          </Body>
          <Button title="Zu den Einstellungen" size="sm" variant="secondary" onPress={() => navigation.navigate("Settings")} />
        </Card>
        <NoSpotify onPress={() => (music.setSource(null), navigation.goBack())} />
      </Screen>
    );
  }

  if (!music.loggedIn) {
    return (
      <Screen>
        <Card>
          <Heading>Mit Spotify verbinden</Heading>
          <Body>Die App steuert die Spotify-App auf diesem Handy. Dafür brauchst du Spotify Premium.</Body>
          <Button title="Bei Spotify anmelden" icon="🎧" onPress={onLogin} />
        </Card>
        <ErrorText>{error}</ErrorText>
        <NoSpotify onPress={() => (music.setSource(null), navigation.goBack())} />
      </Screen>
    );
  }

  const api = music.api!;
  const readable = playlists?.filter((p) => p.readable) ?? [];
  const others = playlists?.filter((p) => !p.readable) ?? [];

  return (
    <Screen>
      {loading && (
        <Card color={colors.yellow}>
          <Row>
            <ActivityIndicator color={colors.ink} />
            <Body>Lade „{loading}“ …</Body>
          </Row>
        </Card>
      )}
      <ErrorText>{error}</ErrorText>

      <Label>Startpunkt im Song</Label>
      <Segmented
        value={music.startMode}
        onChange={music.setStartMode}
        options={[
          { value: "random", label: "Zufällig (schwerer)" },
          { value: "beginning", label: "Von Anfang an" },
        ]}
      />

      <Heading>Schnellauswahl</Heading>
      <View style={styles.presets}>
        {PRESETS.map((p) => (
          <Pressable
            key={p.label}
            disabled={!!loading}
            onPress={() => choose(p.label, () => api.searchTracks(p.query, 80))}
            style={({ pressed }) => [styles.preset, pressed && styles.presetPressed]}
          >
            <Text style={styles.presetText}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <Label>Eigene Suche</Label>
      <Row>
        <Input
          style={styles.flex}
          value={query}
          onChangeText={setQuery}
          placeholder="z. B. ABBA oder year:1995"
          autoCorrect={false}
          onSubmitEditing={() => query.trim() && choose(query.trim(), () => api.searchTracks(query.trim(), 60))}
        />
        <Button
          title="Los"
          size="sm"
          disabled={!query.trim() || !!loading}
          onPress={() => choose(query.trim(), () => api.searchTracks(query.trim(), 60))}
        />
      </Row>

      <Heading>Deine Musik</Heading>
      <PlaylistRow name="Lieblingssongs" subtitle="Deine gespeicherten Songs" onPress={() => choose("Lieblingssongs", () => api.likedTracks())} />
      {playlists === null && !error && <ActivityIndicator color={colors.primary} />}
      {readable.map((p) => (
        <PlaylistRow
          key={p.id}
          name={p.name}
          subtitle={`${p.trackCount} Songs`}
          imageUrl={p.imageUrl}
          onPress={() => choose(p.name, () => api.playlistTracks(p.id))}
        />
      ))}
      {others.length > 0 && (
        <Body muted style={styles.small}>
          {others.length} gefolgte Playlists ausgeblendet: Spotify gibt deren Songs an Hobby-Apps nicht mehr heraus.
          Tipp: In Spotify „Zu anderer Playlist hinzufügen“ → eigene Kopie anlegen.
        </Body>
      )}

      <NoSpotify onPress={() => (music.setSource(null), navigation.goBack())} />
      <Button title="Von Spotify abmelden" variant="ghost" onPress={music.logout} />
    </Screen>
  );
}

function PlaylistRow({
  name,
  subtitle,
  imageUrl,
  onPress,
}: {
  name: string;
  subtitle: string;
  imageUrl?: string | null;
  onPress(): void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.playlist, pressed && styles.presetPressed]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]}>
          <Text style={styles.thumbNote}>♥</Text>
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.playlistName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.playlistSub}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

function NoSpotify({ onPress }: { onPress(): void }) {
  return <Button title="Ohne Spotify spielen" variant="ghost" onPress={onPress} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  small: { fontSize: 13 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  preset: {
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderBottomWidth: 5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  presetPressed: { borderBottomWidth: border.width, marginTop: 5 - border.width },
  presetText: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  playlist: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderBottomWidth: 5,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 10,
  },
  thumb: { width: 52, height: 52, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.ink },
  thumbEmpty: { backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  thumbNote: { fontSize: 24, color: colors.card },
  playlistName: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  playlistSub: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
});
