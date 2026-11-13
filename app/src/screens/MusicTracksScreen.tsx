import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useMusic } from "../host/Music";
import type { ScreenProps, TrackList } from "../navigation";
import type { SpotifyApi, Track } from "../spotify/api";
import { border, colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Input } from "../ui";

// The songs of one playlist / the liked songs / a search, Spotify-style:
// cover, title, artist. Two ways to use it:
//  - tap a song: it is lined up for the next round,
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
    music.queue(track);
    // Back to the lobby / game screen, where the song now waits for Play.
    navigation.popToTop();
  }

  function takeAsPool() {
    if (!tracks?.length) return;
    music.setSource({ label: list.label, tracks });
    navigation.popToTop();
  }

  return (
    <FlatList
      style={styles.list}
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
              <Card color={colors.yellow + "55"}>
                <Body>
                  <Text style={styles.bold}>Song antippen</Text> = er kommt als Nächstes dran (nur du siehst ihn).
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
        <TrackRow
          track={item}
          played={music.played.has(item.uri)}
          queued={music.queued?.uri === item.uri}
          onPress={() => pick(item)}
        />
      )}
    />
  );
}

function TrackRow({
  track,
  played,
  queued,
  onPress,
}: {
  track: Track;
  played: boolean;
  queued: boolean;
  onPress(): void;
}) {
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
        <Text style={styles.badge}>als Nächstes</Text>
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
    backgroundColor: colors.card,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 8,
  },
  rowPlayed: { opacity: 0.5 },
  rowQueued: { backgroundColor: colors.yellow + "88" },
  rowPressed: { borderBottomWidth: 2, marginTop: 2 },
  cover: { width: 48, height: 48, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.ink },
  coverEmpty: { backgroundColor: colors.lilac, alignItems: "center", justifyContent: "center" },
  coverNote: { fontSize: 22, color: colors.card },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  artist: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted },
  time: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
  badge: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.ink,
    borderWidth: border.width - 0.5,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
    backgroundColor: colors.card,
  },
});
