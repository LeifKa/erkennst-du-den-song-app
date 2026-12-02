import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useRef, useState } from "react";
import { Alert, BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { BuzzReveal, Confetti, JudgmentFlash, PopIn, type FlashKind } from "../effects";
import type { RoundPhase } from "../engine/protocol";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { useMusic } from "../host/Music";
import { PlaybackBar } from "../host/PlaybackBar";
import { QueueIcon } from "../host/SwipeToQueue";
import type { ScreenProps } from "../navigation";
import { playSfx } from "../sound";
import { NoDeviceError } from "../spotify/api";
import type { Track } from "../spotify/api";
import { answerColor, colors, fonts, radius, space } from "../theme";
import { useAnswerTimer } from "../useCountdown";
import { Body, Button, Card, ErrorText, Row, Screen, TeamDot } from "../ui";
import { ConnectionBanner, RoundCounter, Scoreboard, SongCard, useBuzzReveal } from "./parts";

/** After "wrong" the stamp animation runs first, then the music goes on. */
const RESUME_DELAY_MS = 1300;

// The host's game screen. A round with Spotify:
//   1. line up songs (random from the pool, or hand-picked into the queue) —
//      only the host sees them; the queue can be filled while a song plays,
//   2. press Play: the music starts and the buzzers open (round:start),
//   3. play/pause/seek as you like; on a buzz the music pauses by itself,
//   4. judge right/wrong whenever you want (the countdown is only a hint);
//      after "wrong" the music continues by itself, undo fixes a misclick.
// Without Spotify the host plays music from anywhere and just opens the buzzers.

export function HostGameScreen({ navigation }: ScreenProps<"HostGame">) {
  useKeepAwake();
  const { lobby, request } = useGameConnection();
  const music = useMusic();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsSpotifyApp, setNeedsSpotifyApp] = useState(false);
  const [confetti, setConfetti] = useState(0);
  const [flash, setFlash] = useState<{ kind: FlashKind; id: number } | null>(null);
  const buzz = useBuzzReveal();
  const timer = useAnswerTimer(lobby?.round.answerRemainingMs ?? null, (lobby?.settings.answerTimeSec ?? 0) * 1000);
  const phase = lobby?.round.phase;
  const prevPhase = useRef<RoundPhase | undefined>(phase);
  /** Was the music playing when the buzz paused it? Only then resume it afterwards. */
  const pausedByBuzz = useRef(false);
  const spotifyActive = !!music.source || !!music.queued || !!music.current;

  // Back button would leave the game by accident — ask first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmFinish();
      return true;
    });
    return () => sub.remove();
  }, []);

  // The music follows the round: pause while a team answers, continue when
  // the buzzers reopen (after the stamp), and keep playing for the reveal.
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (!spotifyActive || prev === phase) return;
    if (phase === "answering") {
      // Only set, never cleared here: after an undo within the resume delay
      // the music is still paused by the earlier buzz and must come back later.
      if (music.playback?.playing) {
        pausedByBuzz.current = true;
        music.pause();
      }
      return;
    }
    if (prev === "answering" && (phase === "open" || phase === "resolved") && pausedByBuzz.current) {
      const t = setTimeout(() => {
        pausedByBuzz.current = false;
        music.resume();
      }, RESUME_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [phase]);

  useGameEvents((msg) => {
    // Host phone hangs on the Bluetooth speaker: effects here are heard by everyone.
    if (msg.t === "buzzed") {
      playSfx("buzz");
      // Picking songs for the queue meanwhile? Back here, an answer needs judging.
      if (!navigation.isFocused()) navigation.popTo("HostGame");
    }
    if (msg.t === "undone") setFlash((f) => ({ kind: "undone", id: (f?.id ?? 0) + 1 }));
    if (msg.t === "result") {
      setFlash((f) => ({ kind: msg.result.outcome, id: (f?.id ?? 0) + 1 }));
      if (msg.result.outcome === "correct") {
        playSfx("correct");
        setConfetti((c) => c + 1);
      } else playSfx("wrong");
    }
  });

  if (!lobby) return null;
  const { round, settings } = lobby;
  const running = round.phase === "open" || round.phase === "answering";
  const betweenRounds = !running && !lobby.decided;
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

  /** Play the lined-up song and open the buzzers. Music first: if Spotify can't play, no round opens. */
  function playAndOpen() {
    act(async () => {
      setNeedsSpotifyApp(false);
      if (!spotifyActive) {
        await request({ t: "round:start", song: null });
        return;
      }
      try {
        const track = await music.playQueued();
        await request({
          t: "round:start",
          song: { title: track.title, artist: track.artist, coverUrl: track.coverUrl },
        });
      } catch (e) {
        if (e instanceof NoDeviceError) setNeedsSpotifyApp(true);
        throw e;
      }
    });
  }

  function lineUpRandom() {
    setError(null);
    if (!music.queueRandom()) setError("Keine Songs mehr im Pool — wähle neue Musik.");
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
            ) : lobby.decided ? (
              <Button title="Zur Siegerehrung" icon="🏆" size="lg" onPress={() => act(() => request({ t: "game:finish" }))} busy={busy} />
            ) : !spotifyActive ? (
              <Button title={round.number === 0 ? "Erste Runde starten" : "Nächste Runde starten"} icon="▶" size="lg" onPress={playAndOpen} busy={busy} />
            ) : music.queued ? (
              <Button title="Abspielen — Buzzer gehen auf" icon="▶" size="lg" onPress={playAndOpen} busy={busy} />
            ) : music.source && music.remaining > 0 ? (
              <Button title={round.number === 0 ? "Ersten Song auslosen" : "Nächsten Song auslosen"} icon="🎲" size="lg" onPress={lineUpRandom} />
            ) : (
              <Button title="Nächsten Song aussuchen" icon="🔍" size="lg" onPress={() => navigation.navigate("MusicSource")} />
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
          {music.source && <Text style={styles.remaining}>{music.remaining} Songs im Pool</Text>}
        </Row>

        <PhaseCard
          phase={round.phase}
          buzzerName={round.buzzer?.name}
          teamColorIndex={buzzTeam?.color}
          seconds={timer?.seconds ?? null}
          fraction={timer?.fraction ?? 1}
          winner={lobby.teams.find((t) => t.id === lobby.history.at(-1)?.winnerTeamId)?.name}
          decided={lobby.decided}
        />

        {/* Running or just resolved: the song of this round, with the player controls. */}
        {spotifyActive && music.current && round.phase !== "idle" && !(betweenRounds && music.queued) && (
          <PopIn key={music.current.uri}>
            <SongCard
              song={music.current}
              caption={round.phase === "resolved" ? "Auflösung" : "Läuft gerade — nur für dich sichtbar 🤫"}
            />
          </PopIn>
        )}
        {spotifyActive && music.playback && (running || round.phase === "resolved") && <PlaybackBar />}

        {/* Between rounds: the lined-up song, only the host sees it. */}
        {betweenRounds && music.queued && (
          <PopIn key={music.queued.uri}>
            <SongCard song={music.queued} caption="Als Nächstes — nur für dich sichtbar 🤫" />
          </PopIn>
        )}
        {/* Queue: everything after the song shown above (between rounds the first one is that song). */}
        {spotifyActive && (
          <UpNext
            tracks={betweenRounds ? music.upNext.slice(1) : music.upNext}
            title={betweenRounds ? "Danach" : "Als Nächstes"}
            onRemove={music.removeFromQueue}
          />
        )}
        {music.loggedIn && !lobby.decided && (
          <Row>
            {music.source && music.remaining > 0 && (
              <Button
                title={music.nextIsRandom ? "Anderer Zufallssong" : "Zufallssong"}
                icon="🎲"
                size="sm"
                variant="secondary"
                style={styles.flex}
                onPress={lineUpRandom}
              />
            )}
            <Button
              title={running ? "Songs einreihen" : "Song aussuchen"}
              icon="🔍"
              size="sm"
              variant="secondary"
              style={styles.flex}
              onPress={() => navigation.navigate("MusicSource")}
            />
          </Row>
        )}
        {!spotifyActive && round.phase !== "open" && round.phase !== "answering" && (
          <Body muted>Ohne Spotify: Spiel den Song selbst ab und öffne dann die Buzzer.</Body>
        )}

        {lobby.teams.length === 0 ? (
          <Body muted>Testspiel ohne Teams. Mit Code {lobby.code} kann jederzeit ein Team dazukommen.</Body>
        ) : (
          <Scoreboard lobby={lobby} highlightTeamId={round.phase === "answering" ? round.buzzer?.teamId : null} />
        )}

        <ErrorText>{error ?? music.error}</ErrorText>
        {needsSpotifyApp && <Button title="Spotify öffnen" size="sm" variant="secondary" onPress={music.openSpotifyApp} />}
        {!running && <Button title="Musik ändern" variant="ghost" onPress={() => navigation.navigate("MusicSource")} />}
      </Screen>
      <Confetti trigger={confetti} />
      <BuzzReveal buzz={buzz} />
      <JudgmentFlash flash={flash} />
    </>
  );
}

/** The queue below the current song: title — artist, ✕ removes. */
function UpNext({ tracks, title, onRemove }: { tracks: readonly Track[]; title: string; onRemove(uri: string): void }) {
  if (tracks.length === 0) return null;
  return (
    <Card>
      <Row>
        <QueueIcon size={20} color={colors.muted} />
        <Text style={styles.queueTitle}>
          {title} · {tracks.length}
        </Text>
      </Row>
      {tracks.map((t, i) => (
        <Row key={t.uri} style={styles.queueRow}>
          <Text style={styles.queueIndex}>{i + 1}</Text>
          <Text style={styles.queueSong} numberOfLines={1}>
            {t.title} <Text style={styles.queueArtist}>— {t.artist}</Text>
          </Text>
          <Pressable
            onPress={() => onRemove(t.uri)}
            hitSlop={10}
            accessibilityLabel={`${t.title} aus der Warteschlange entfernen`}
            style={({ pressed }) => [styles.queueRemove, pressed && styles.pressed]}
          >
            <Text style={styles.queueRemoveText}>✕</Text>
          </Pressable>
        </Row>
      ))}
    </Card>
  );
}

function PhaseCard({
  phase,
  buzzerName,
  teamColorIndex,
  seconds,
  fraction,
  winner,
  decided,
}: {
  phase: RoundPhase;
  buzzerName?: string;
  teamColorIndex?: number;
  seconds: number | null;
  fraction: number;
  winner?: string;
  decided: boolean;
}) {
  if (decided && phase !== "open" && phase !== "answering") {
    return (
      <Card color={colors.accentSoft}>
        <Text style={styles.big}>Entschieden! 🏆</Text>
        <Body>Ein Team hat das Ziel erreicht. Ab zur Siegerehrung — oder nimm die letzte Bewertung zurück.</Body>
      </Card>
    );
  }
  switch (phase) {
    case "idle":
      return (
        <Card color={colors.accentSoft}>
          <Text style={styles.big}>Bereit? 🎶</Text>
          <Body>Lose einen Song aus. Die Buzzer gehen auf, sobald du ihn abspielst.</Body>
        </Card>
      );
    case "open":
      return (
        <Card color={colors.surface}>
          <Text style={styles.big}>Buzzer offen!</Text>
          <Body>Der Song läuft — wer drückt zuerst?</Body>
        </Card>
      );
    case "answering":
      return (
        <Card color={answerColor(fraction)}>
          <Row>
            {teamColorIndex !== undefined && <TeamDot color={teamColorIndex} size={22} />}
            <Text style={[styles.big, styles.flex]} numberOfLines={1}>
              {buzzerName}
            </Text>
            <Text style={styles.countdown}>{seconds ?? ""}</Text>
          </Row>
          <Body>{seconds === 0 ? "Zeit um — du entscheidest trotzdem." : "Antwort anhören und bewerten."}</Body>
        </Card>
      );
    case "resolved":
      return (
        <Card color={colors.successSoft}>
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
  queueTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.muted },
  queueRow: { gap: space.sm },
  queueIndex: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, width: 18, textAlign: "right" },
  queueSong: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  queueArtist: { fontFamily: fonts.regular, color: colors.muted },
  queueRemove: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
  },
  queueRemoveText: { fontSize: 13, color: colors.muted },
  pressed: { opacity: 0.6 },
});
