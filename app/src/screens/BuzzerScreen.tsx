import { useEffect, useRef, useState } from "react";
import { BackHandler, Dimensions, StyleSheet, Text, View } from "react-native";
import { BigTimer, BuzzerButton, Confetti, JudgmentFlash, PopIn, Shake, type BuzzerLook, type FlashKind } from "../effects";
import type { LobbyState } from "../engine/protocol";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { buzzHaptic, errorHaptic, playSfx, successHaptic } from "../sound";
import { answerColor, border, colors, fonts, radius, space, teamColor } from "../theme";
import { useAnswerTimer, type AnswerTimer } from "../useCountdown";
import { Button, Row, Screen, TeamDot } from "../ui";
import { ConnectionBanner, RoundCounter, Scoreboard, SongCard } from "./parts";

// Leaves room for status, reveal card and scoreboard on small phones.
const BUZZER_SIZE = Math.min(260, Math.round(Dimensions.get("window").height * 0.32));

// The team's phone during the game (this device = one team).
//  - open:      big buzzer, live
//  - answering: the buzzing team gets a big countdown and the whole screen
//               fades green → yellow → red; everyone else sees a grey buzzer
//               and a small countdown
//  - judged:    a stamp (✓ / ✗) on all devices, confetti or shake

export function BuzzerScreen() {
  const { lobby, myId, status, request, leave } = useGameConnection();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(0);
  const [shake, setShake] = useState(0);
  const [flash, setFlash] = useState<{ kind: FlashKind; id: number } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timer = useAnswerTimer(lobby?.round.answerRemainingMs ?? null, (lobby?.settings.answerTimeSec ?? 0) * 1000);

  // Only this screen on the stack: Android back = leave the lobby.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  useGameEvents((msg) => {
    if (msg.t === "undone") {
      setFlash((f) => ({ kind: "undone", id: (f?.id ?? 0) + 1 }));
      return;
    }
    if (msg.t !== "result") return;
    const { buzzer, outcome, points } = msg.result;
    const mine = buzzer.teamId === myId;
    setFlash((f) => ({ kind: outcome, id: (f?.id ?? 0) + 1 }));
    showFeedback(`${mine ? "Ihr" : buzzer.name}: ${outcome === "correct" ? "richtig! 🎉" : "leider falsch"}${points > 1 ? ` (+${points})` : ""}`);
    if (outcome === "correct") {
      playSfx("correct");
      successHaptic();
      setConfetti((c) => c + 1);
    } else {
      playSfx("wrong");
      if (mine) errorHaptic();
      setShake((s) => s + 1);
    }
  });

  function showFeedback(text: string) {
    setFeedback(text);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 3000);
  }

  function onBuzz() {
    // Haptic immediately — feels instant even before the server answers.
    buzzHaptic();
    request({ t: "buzz" })
      .then(() => playSfx("buzz"))
      .catch((e: Error) => showFeedback(e.message));
  }

  if (!lobby) return null;
  const { round } = lobby;
  const myTeam = lobby.teams.find((t) => t.id === myId);
  const lockedOut = round.lockedTeams.includes(myId);
  const answering = round.phase === "answering";
  const weAnswer = answering && round.buzzer?.teamId === myId;
  const othersAnswer = answering && !weAnswer;

  let look: BuzzerLook = "disabled";
  let label = "BUZZ";
  if (status === "open" && round.phase === "open" && !lockedOut) look = "ready";
  else if (lockedOut) {
    look = "locked";
    label = "🔒";
  }

  return (
    <>
      <ConnectionBanner />
      <Screen scroll={false} background={weAnswer && timer ? answerColor(timer.fraction) : undefined}>
        <Row style={styles.top}>
          {myTeam && (
            <Row style={styles.myTeam}>
              <TeamDot color={myTeam.color} size={16} />
              <Text style={styles.myTeamName} numberOfLines={1}>
                {myTeam.name}
              </Text>
              <Text style={[styles.myScore, { backgroundColor: teamColor(myTeam.color) }]}>{myTeam.score}</Text>
            </Row>
          )}
          <RoundCounter lobby={lobby} />
        </Row>

        <Text style={styles.status}>{statusText(lobby, myId, lockedOut, timer)}</Text>

        <View style={styles.center}>
          {weAnswer && timer ? (
            <BigTimer
              seconds={timer.seconds}
              size={BUZZER_SIZE}
              caption={timer.seconds > 0 ? "Sagt die Antwort!" : "Zeit um — der Host entscheidet"}
            />
          ) : (
            <Shake trigger={shake}>
              <BuzzerButton look={look} label={label} onBuzz={onBuzz} size={BUZZER_SIZE} />
            </Shake>
          )}
          {othersAnswer && round.buzzer && timer && (
            <PopIn>
              <View style={[styles.smallTimer, { backgroundColor: answerColor(timer.fraction) }]}>
                <Text style={styles.smallTimerText} numberOfLines={1}>
                  ⏱ {round.buzzer.name} antwortet · {timer.seconds} s
                </Text>
              </View>
            </PopIn>
          )}
        </View>

        <Text style={styles.feedback}>{feedback ?? ""}</Text>

        {round.phase === "resolved" && round.song ? (
          <PopIn key={round.number}>
            <SongCard song={round.song} caption={`Runde ${round.number} — Auflösung`} />
          </PopIn>
        ) : (
          <Scoreboard lobby={lobby} highlightTeamId={myTeam?.id} limit={3} />
        )}

        <Button title="Lobby verlassen" variant="ghost" onPress={leave} style={styles.leave} />
      </Screen>
      <Confetti trigger={confetti} />
      <JudgmentFlash flash={flash} />
    </>
  );
}

function statusText(lobby: LobbyState, myId: string, lockedOut: boolean, timer: AnswerTimer | null): string {
  const { round } = lobby;
  switch (round.phase) {
    case "idle":
      return "Gleich geht's los …";
    case "open":
      return lockedOut ? "Ihr seid diese Runde raus" : "Song läuft — drückt, wenn ihr ihn kennt!";
    case "answering":
      if (round.buzzer?.teamId === myId) return "Ihr seid dran!";
      return timer?.seconds === 0 ? "Zeit um — der Host entscheidet" : "Ein anderes Team antwortet …";
    case "resolved": {
      const last = lobby.history.at(-1);
      const winner = lobby.teams.find((t) => t.id === last?.winnerTeamId);
      return winner ? `Punkt für ${winner.name}!` : "Diesmal hat's keiner erkannt";
    }
  }
}

const styles = StyleSheet.create({
  top: { justifyContent: "space-between" },
  myTeam: { flex: 1, gap: 6 },
  myTeamName: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink, flexShrink: 1 },
  myScore: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.ink,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 12,
    paddingHorizontal: 8,
    overflow: "hidden",
  },
  status: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, textAlign: "center", minHeight: 52, marginTop: space.sm },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md },
  smallTimer: {
    borderWidth: border.width,
    borderColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  smallTimerText: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  feedback: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink, textAlign: "center", minHeight: 26 },
  leave: { marginTop: -4 },
});
