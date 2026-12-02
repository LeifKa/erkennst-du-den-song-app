import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, FlatList, Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useMusic } from "../host/Music";
import { QueueIcon, SwipeToQueue } from "../host/SwipeToQueue";
import type { ScreenProps, TrackList } from "../navigation";
import type { SpotifyApi, Track } from "../spotify/api";
import { successHaptic } from "../sound";
import { border, colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Input } from "../ui";

// The songs of one playlist / the liked songs / a search, Spotify-style:
// cover, title, artist. Two ways to use it:
//  - tap a song: it comes next (front of the queue), back to the game,
//  - swipe a song to the right (like in Spotify): it joins the end of the
//    queue and you stay in the list — works while a round is running,
//  - "als Zufalls-Pool": the whole list becomes the pool for 🎲.
// Songs played in this session are marked, so nothing repeats by accident.

function load(api: SpotifyApi, list: TrackList): Promise<Track[]> {
  switch (list.kind) {
    case "liked":
      return api.likedTracks();
    case "playlist":
      return api.playlistTracks(list.id);
    case "search":
      return api.searchTracks(list.query, 80);
  }
}

export function MusicTracksScreen({ navigation, route }: ScreenProps<"MusicTracks">) {
  const { list } = route.params;
  const music = useMusic();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [swiping, setSwiping] = useState(false);
  const toast = useToast();

  useEffect(() => {
    navigation.setOptions({ title: list.label });
    if (!music.api) return;
    load(music.api, list)
      .then(setTracks)
      .catch((e: Error) => setError(e.message));
  }, [list]);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!tracks || !f) return tracks ?? [];
    return tracks.filter((t) => t.title.toLowerCase().includes(f) || t.artist.toLowerCase().includes(f));
  }, [tracks, filter]);

  function pick(track: Track) {
    music.playNext(track);
    // Back to the lobby / game screen, where the song now waits for Play.
    navigation.popToTop();
  }

  function enqueue(track: Track) {
    if (music.addToQueue(track)) {
      successHaptic();
      toast.show(`„${track.title}“ zur Warteschlange hinzugefügt`);
    } else toast.show("Ist schon in der Warteschlange");
  }

  function takeAsPool() {
    if (!tracks?.length) return;
    music.setSource({ label: list.label, tracks });
    navigation.popToTop();
  }

  return (
    <View style={styles.flex}>
    <FlatList
      style={styles.list}
      scrollEnabled={!swiping}
      contentContainerStyle={styles.content}
      data={shown}
      keyExtractor={(t, i) => `${t.uri}-${i}`}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          {tracks === null && !error && <ActivityIndicator color={colors.primary} />}
          <ErrorText>{error}</ErrorText>
          {tracks && tracks.length === 0 && <Body muted>Keine abspielbaren Songs gefunden.</Body>}
          {tracks && tracks.length > 0 && (
            <>
              <Card color={colors.accentSoft}>
                <Body>
                  <Text style={styles.bold}>Antippen</Text> = kommt als Nächstes dran.{"\n"}
                  <Text style={styles.bold}>Nach rechts wischen</Text> = hinten in die Warteschlange, du bleibst in
                  der Liste. Nur du siehst die Songs.
                </Body>
                <Button
                  title={`Alle ${tracks.length} als Zufalls-Pool 🎲`}
                  size="sm"
                  variant="secondary"
                  onPress={takeAsPool}
                />
              </Card>
              <Input value={filter} onChangeText={setFilter} placeholder="In der Liste suchen …" autoCorrect={false} />
              <Text style={styles.attribution}>Songs und Cover von Spotify</Text>
            </>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <SwipeToQueue onQueue={() => enqueue(item)} onSwipingChange={setSwiping}>
          <TrackRow
            track={item}
            played={music.played.has(item.uri)}
            queuePosition={music.upNext.findIndex((t) => t.uri === item.uri)}
            onPress={() => pick(item)}
          />
        </SwipeToQueue>
      )}
    />
    <Toast toast={toast} />
    </View>
  );
}

// ---------- snackbar ("Zur Warteschlange hinzugefügt") ----------

const NATIVE = Platform.OS !== "web";

function useToast() {
  const opacity = useRef(new Animated.Value(0)).current;
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  function show(message: string) {
    setText(message);
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: NATIVE }).start();
    timer.current = setTimeout(
      () => Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: NATIVE }).start(),
      1800,
    );
  }
  return { opacity, text, show };
}

function Toast({ toast }: { toast: ReturnType<typeof useToast> }) {
  const lift = toast.opacity.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, { opacity: toast.opacity, transform: [{ translateY: lift }] }]}
    >
      <QueueIcon color={colors.queue} size={20} />
      <Text style={styles.toastText} numberOfLines={2}>
        {toast.text}
      </Text>
    </Animated.View>
  );
}

function TrackRow({
  track,
  played,
  queuePosition,
  onPress,
}: {
  track: Track;
  played: boolean;
  /** Index in the queue, -1 if not queued. */
  queuePosition: number;
  onPress(): void;
}) {
  const queued = queuePosition >= 0;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, played && styles.rowPlayed, queued && styles.rowQueued, pressed && styles.rowPressed]}
    >
      {track.coverUrl ? (
        <Image source={{ uri: track.coverUrl }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.coverEmpty]}>
          <Text style={styles.coverNote}>♪</Text>
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.title} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={styles.artist} numberOfLines={1}>
          {track.artist}
        </Text>
      </View>
      {queued ? (
        <Text style={[styles.badge, styles.badgeQueued]}>
          {queuePosition === 0 ? "als Nächstes" : `Warteschlange ${queuePosition + 1}`}
        </Text>
      ) : played ? (
        <Text style={styles.badge}>gespielt</Text>
      ) : (
        <Text style={styles.time}>{formatDuration(track.durationMs)}</Text>
      )}
    </Pressable>
  );
}

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold },
  list: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.md, gap: space.sm, paddingBottom: space.xl },
  header: { gap: space.sm, marginBottom: space.xs },
  attribution: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, textAlign: "right" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 8,
  },
  rowPlayed: { opacity: 0.5 },
  rowQueued: { backgroundColor: colors.successSoft },
  rowPressed: { transform: [{ scale: 0.98 }], opacity: 0.85 },
  cover: { width: 48, height: 48, borderRadius: radius.sm },
  coverEmpty: { backgroundColor: colors.faint, alignItems: "center", justifyContent: "center" },
  coverNote: { fontSize: 22, color: colors.card },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  artist: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  time: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
  badge: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.ink,
    borderWidth: border.width - 0.5,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  badgeQueued: { backgroundColor: colors.card, color: colors.success },
  toast: {
    position: "absolute",
    left: space.md,
    right: space.md,
    bottom: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
  },
  toastText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.card },
});
