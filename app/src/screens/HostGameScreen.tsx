import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useRef, useState } from "react";
import { Alert, BackHandler, StyleSheet, Text, View } from "react-native";
import { Confetti, PopIn } from "../effects";
import type { RoundPhase } from "../engine/protocol";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { useMusic } from "../host/Music";
import type { ScreenProps } from "../navigation";
import { playSfx } from "../sound";
import { NoDeviceError, type Track } from "../spotify/api";
import { colors, fonts, space, teamColor } from "../theme";
import { useCountdown } from "../useCountdown";
import { Body, Button, Card, ErrorText, Row, Screen, TeamDot } from "../ui";
import { ConnectionBanner, RoundCounter, Scoreboard, SongCard } from "./parts";

export function HostGameScreen({ navigation }: ScreenProps<"HostGame">) {
  useKeepAwake();
  const { lobby, request } = useGameConnection();
  const music = useMusic();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSpotifyApp, setNeedsSpotifyApp] = useState(false);
  const [confetti, setConfetti] = useState(0);
  const countdown = useCountdown(lobby?.round.answerRemainingMs ?? null);
  const phase = lobby?.round.phase;
  const prevPhase = useRef<RoundPhase | undefined>(phase);
  const retryTrack = useRef<Track | null>(null);
  const spotifyActive = !!music.source;

  // Back button would leave the game by accident — ask first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmFinish();
      return true;
    });
    return () => sub.remove();
  }, []);

  // The music follows the round: pause while someone answers, continue when
  // the buzzers reopen, and keep playing for the reveal.
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (!spotifyActive || prev === phase) return;
    if (phase === "answering") music.pause();
    else if (prev === "answering" && (phase === "open" || phase === "resolved")) music.resume();
  }, [phase]);

  useGameEvents((msg) => {
    // Host phone hangs on the Bluetooth speaker: effects here are heard by everyone.
    if (msg.t === "buzzed") playSfx("buzz");
    if (msg.t === "result") {
      if (msg.result.outcome === "correct") {
        playSfx("correct");
        setConfetti((c) => c + 1);
      } else playSfx("wrong");
    }
  });

  if (!lobby) return null;
  const { round, settings } = lobby;
  const decided = lobby.decided; // win condition reached: no more songs
  const running = round.phase === "open" || round.phase === "answering";
  const buzzTeam = lobby.teams.find((t) => t.id === round.buzzer?.teamId);

  function confirmFinish() {
    Alert.alert("Spiel beenden?", "Es geht direkt zur Siegerehrung.", [
      { text: "Weiterspielen", style: "cancel" },
      { text: "Beenden", style: "destructive", onPress: () => act(() => request({ t: "game:finish" })) },
    ]);
  }

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function nextRound() {
    act(async () => {
      setNeedsSpotifyApp(false);
      if (!spotifyActive) {
        await request({ t: "round:start", song: null });
        return;
      }
      // Music first, buzzers second: if Spotify can't play, the round
      // doesn't open and the same song is tried again next time.
      const track = retryTrack.current ?? music.takeNext();
      if (!track) throw new Error("Keine Songs mehr in der Playlist — wähle neue Musik.");
      try {
        await music.play(track);
      } catch (e) {
        retryTrack.current = track;
        if (e instanceof NoDeviceError) setNeedsSpotifyApp(true);
        throw e;
      }
      retryTrack.current = null;
      await request({
        t: "round:start",
        song: { title: track.title, artist: track.artist, coverUrl: track.coverUrl },
      });
    });
  }

  const judge = (points: number) => act(() => request({ t: "round:judge", points }));

  return (
    <>
      <ConnectionBanner />
      <Screen
        footer={
          <>
            {round.phase === "answering" ? (
              <JudgeButtons scoring={settings.scoring} onJudge={judge} busy={busy} />
            ) : running ? (
              <Button title="Auflösen / Überspringen" icon="⏭" variant="secondary" onPress={() => act(() => request({ t: "round:skip" }))} busy={busy} />
            ) : decided ? (
              <Button title="Zur Siegerehrung" icon="🏆" size="lg" onPress={() => act(() => request({ t: "game:finish" }))} busy={busy} />
            ) : (
              <Button
                title={round.number === 0 ? "Erster Song!" : "Nächster Song"}
                icon="▶"
                size="lg"
                onPress={nextRound}
                busy={busy}
              />
            )}
            {round.canUndo && (
              <Button
                title="Letzte Bewertung rückgängig"
                icon="↩"
                variant="secondary"
                size="sm"
                onPress={() => act(() => request({ t: "round:undo" }))}
                busy={busy}
              />
            )}
            <Button title="Spiel beenden" variant="ghost" onPress={confirmFinish} />
          </>
        }
      >
        <Row style={styles.top}>
          <RoundCounter lobby={lobby} />
          {spotifyActive && <Text style={styles.remaining}>{music.remaining} Songs übrig</Text>}
        </Row>

        <PhaseCard
          phase={round.phase}
          buzzerName={round.buzzer?.name}
          teamColorIndex={buzzTeam?.color}
          countdown={countdown}
          winner={lobby.teams.find((t) => t.id === lobby.history.at(-1)?.winnerTeamId)?.name}
        />

        {spotifyActive && music.current && round.phase !== "idle" && (
          <PopIn key={music.current.uri}>
            <SongCard
              song={music.current}
              caption={round.phase === "resolved" ? "Auflösung" : "Nur für dich sichtbar 🤫"}
            />
          </PopIn>
        )}
        {!spotifyActive && round.phase === "idle" && (
          <Body muted>Ohne Spotify: Spiel den Song selbst ab und tippe dann auf „Erster Song!“.</Body>
        )}
        {spotifyActive && running && (
          <Row>
            <Button title="Pause" icon="⏸" size="sm" variant="secondary" style={styles.flex} onPress={music.pause} />
            <Button title="Weiter" icon="▶" size="sm" variant="secondary" style={styles.flex} onPress={music.resume} />
          </Row>
        )}

        <Scoreboard lobby={lobby} highlightTeamId={round.phase === "answering" ? round.buzzer?.teamId : null} />

        <ErrorText>{error ?? music.error}</ErrorText>
        {needsSpotifyApp && <Button title="Spotify öffnen" size="sm" variant="secondary" onPress={music.openSpotifyApp} />}
        {!running && (
          <Button title="Musik ändern" variant="ghost" onPress={() => navigation.navigate("MusicSource")} />
        )}
      </Screen>
      <Confetti trigger={confetti} />
    </>
  );
}

function PhaseCard({
  phase,
  buzzerName,
  teamColorIndex,
  countdown,
  winner,
}: {
  phase: RoundPhase;
  buzzerName?: string;
  teamColorIndex?: number;
  countdown: number | null;
  winner?: string;
}) {
  switch (phase) {
    case "idle":
      return (
        <Card color={colors.yellow}>
          <Text style={styles.big}>Bereit? 🎶</Text>
          <Body>Alle Buzzer sind scharf, sobald du den ersten Song startest.</Body>
        </Card>
      );
    case "open":
      return (
        <Card color={colors.sky + "55"}>
          <Text style={styles.big}>Buzzer offen!</Text>
          <Body>Der Song läuft — wer drückt zuerst?</Body>
        </Card>
      );
    case "answering":
      return (
        <Card color={teamColorIndex !== undefined ? teamColor(teamColorIndex) + "55" : colors.card}>
          <Row>
            {teamColorIndex !== undefined && <TeamDot color={teamColorIndex} size={22} />}
            <Text style={[styles.big, styles.flex]} numberOfLines={1}>
              {buzzerName}
            </Text>
            <Text style={styles.countdown}>{countdown ?? ""}</Text>
          </Row>
          <Body>
            {countdown === 0 ? "Zeit um — du entscheidest trotzdem." : "Antwort anhören und bewerten."}
          </Body>
        </Card>
      );
    case "resolved":
      return (
        <Card color={colors.mint + "55"}>
          <Text style={styles.big}>{winner ? `Punkt für ${winner}! 🎉` : "Keiner hat's erkannt"}</Text>
        </Card>
      );
  }
}

function JudgeButtons({
  scoring,
  onJudge,
  busy,
}: {
  scoring: "either" | "both" | "split";
  onJudge(points: number): void;
  busy: boolean;
}) {
  if (scoring === "split") {
    return (
      <View style={styles.judge}>
        <Button title="Falsch" icon="✗" variant="danger" style={styles.flex} onPress={() => onJudge(0)} disabled={busy} />
        <Button title="1 Teil" variant="secondary" style={styles.flex} onPress={() => onJudge(1)} disabled={busy} />
        <Button title="Beides" icon="✓" variant="success" style={styles.flex} onPress={() => onJudge(2)} disabled={busy} />
      </View>
    );
  }
  return (
    <View style={styles.judge}>
      <Button title="Falsch" icon="✗" variant="danger" size="lg" style={styles.flex} onPress={() => onJudge(0)} disabled={busy} />
      <Button title="Richtig" icon="✓" variant="success" size="lg" style={styles.flex} onPress={() => onJudge(1)} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { justifyContent: "space-between" },
  remaining: { fontFamily: fonts.medium, color: colors.muted, fontSize: 14 },
  big: { fontFamily: fonts.bold, fontSize: 26, color: colors.ink },
  countdown: { fontFamily: fonts.bold, fontSize: 34, color: colors.ink, minWidth: 44, textAlign: "right" },
  judge: { flexDirection: "row", gap: space.sm, alignItems: "flex-end" },
});
