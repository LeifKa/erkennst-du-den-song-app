import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Dimensions, StyleSheet, Text, View } from "react-native";
import { Buzzer, type BuzzerLook } from "../Buzzer";
import { BigTimer, BuzzReveal, Confetti, JudgmentFlash, PopIn, Shake, type FlashKind } from "../effects";
import type { LobbyState } from "../engine/protocol";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { buzzHaptic, errorHaptic, playSfx, successHaptic } from "../sound";
import { answerColor, colors, fonts, radius, space, teamColor, teamInk } from "../theme";
import { useAnswerTimer, type AnswerTimer } from "../useCountdown";
import { Button, Row, Screen } from "../ui";
import { ConnectionBanner, Scoreboard, SongCard, roundLabel, useBuzzReveal } from "./parts";

// Leaves room for status, reveal card and scoreboard on small phones.
const BUZZER_SIZE = Math.min(290, Math.round(Dimensions.get("window").width * 0.74));
const TIMER_SIZE = Math.min(250, Math.round(Dimensions.get("window").height * 0.3));

// The team's phone during the game (this device = one team). The whole
// screen is the team color, so the room can see who is who; the red buzzer
// on top is the same for everyone.
//  - open:      buzzer raised and pulsing
//  - answering: someone buzzed → a wave in their color sweeps over every
//               phone. The buzzing team gets a countdown ring, everyone
//               else a lowered buzzer and a small countdown.
//  - judged:    a stamp (✓ / ✗) on all devices, confetti or shake

export function BuzzerScreen() {
  const { lobby, myId, status, request, leave } = useGameConnection();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(0);
  const [shake, setShake] = useState(0);
  const [flash, setFlash] = useState<{ kind: FlashKind; id: number } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timer = useAnswerTimer(lobby?.round.answerRemainingMs ?? null, (lobby?.settings.answerTimeSec ?? 0) * 1000);
  const buzz = useBuzzReveal();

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
    showFeedback(`${mine ? "Ihr" : buzzer.name}: ${outcome === "correct" ? "richtig" : "leider falsch"}${points > 1 ? ` (+${points})` : ""}`);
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
  const color = myTeam?.color ?? 0;
  const ink = teamInk(color);
  const lockedOut = round.lockedTeams.includes(myId);
  const answering = round.phase === "answering";
  const weAnswer = answering && round.buzzer?.teamId === myId;
  const othersAnswer = answering && !weAnswer;

  let look: BuzzerLook = "disabled";
  let label = "BUZZ";
  if (status === "open" && round.phase === "open" && !lockedOut) look = "ready";
  else if (lockedOut) {
    look = "locked";
    label = "RAUS";
  }

  return (
    <>
      <StatusBar style={ink === "#FFFFFF" ? "light" : "dark"} />
      <ConnectionBanner />
      <Screen scroll={false} background={teamColor(color)}>
        <Row style={styles.top}>
          <View style={styles.flex}>
            <Text style={[styles.teamName, { color: ink }]} numberOfLines={1}>
              {myTeam?.name ?? "Euer Team"}
            </Text>
            <Text style={[styles.round, { color: ink }]}>{roundLabel(lobby)}</Text>
          </View>
          <View style={styles.scoreBox}>
            <Text style={[styles.score, { color: ink }]}>{myTeam?.score ?? 0}</Text>
            <Text style={[styles.scoreCaption, { color: ink }]}>Punkte</Text>
          </View>
        </Row>

        <Text style={[styles.status, { color: ink }]}>{statusText(lobby, myId, lockedOut, timer)}</Text>

        <View style={styles.center}>
          {weAnswer && timer ? (
            <PopIn>
              <BigTimer
                seconds={timer.seconds}
                fraction={timer.fraction}
                size={TIMER_SIZE}
                caption={timer.seconds > 0 ? "Sagt die Antwort" : "Zeit um, der Host entscheidet"}
              />
            </PopIn>
          ) : (
            <Shake trigger={shake}>
              <Buzzer look={look} label={label} onBuzz={onBuzz} size={BUZZER_SIZE} />
            </Shake>
          )}
          {othersAnswer && round.buzzer && timer && (
            <PopIn>
              <View style={styles.smallTimer}>
                <View style={[styles.timerDot, { backgroundColor: answerColor(timer.fraction) }]} />
                <Text style={styles.smallTimerText} numberOfLines={1}>
                  {round.buzzer.name} antwortet, {timer.seconds} s
                </Text>
              </View>
            </PopIn>
          )}
        </View>

        <Text style={[styles.feedback, { color: ink }]}>{feedback ?? ""}</Text>

        {round.phase === "resolved" && round.song ? (
          <PopIn key={round.number}>
            <SongCard song={round.song} caption={`Runde ${round.number}: Auflösung`} />
          </PopIn>
        ) : (
          <Scoreboard lobby={lobby} highlightTeamId={myTeam?.id} limit={3} />
        )}

        <Button title="Lobby verlassen" variant="ghost" tint={ink} onPress={leave} style={styles.leave} />
      </Screen>
      <BuzzReveal buzz={buzz} />
      <Confetti trigger={confetti} />
      <JudgmentFlash flash={flash} />
    </>
  );
}

function statusText(lobby: LobbyState, myId: string, lockedOut: boolean, timer: AnswerTimer | null): string {
  const { round } = lobby;
  switch (round.phase) {
    case "idle":
      return "Gleich geht's los";
    case "open":
      return lockedOut ? "Ihr seid diese Runde raus" : "Drückt, sobald ihr den Song kennt";
    case "answering":
      if (round.buzzer?.teamId === myId) return "Ihr seid dran!";
      return timer?.seconds === 0 ? "Zeit um, der Host entscheidet" : "Ein anderes Team antwortet";
    case "resolved": {
      const last = lobby.history.at(-1);
      const winner = lobby.teams.find((t) => t.id === last?.winnerTeamId);
      return winner ? `Punkt für ${winner.name}` : "Diesmal hat's keiner erkannt";
    }
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { alignItems: "flex-start" },
  teamName: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32 },
  round: { fontFamily: fonts.medium, fontSize: 14, opacity: 0.75 },
  scoreBox: { alignItems: "flex-end" },
  score: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 44 },
  scoreCaption: { fontFamily: fonts.medium, fontSize: 13, opacity: 0.75, marginTop: -4 },
  status: { fontFamily: fonts.bold, fontSize: 21, textAlign: "center", minHeight: 30, marginTop: space.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md },
  smallTimer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  timerDot: { width: 10, height: 10, borderRadius: 5 },
  smallTimerText: { fontFamily: fonts.medium, fontSize: 16, color: colors.ink },
  feedback: { fontFamily: fonts.bold, fontSize: 18, textAlign: "center", minHeight: 26 },
  leave: { marginTop: -4 },
});
