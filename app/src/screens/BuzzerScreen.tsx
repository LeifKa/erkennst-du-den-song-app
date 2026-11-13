import { useEffect, useRef, useState } from "react";
import { BackHandler, Dimensions, StyleSheet, Text, View } from "react-native";
import { BuzzerButton, Confetti, PopIn, Shake, type BuzzerLook } from "../effects";
import type { LobbyState, Outcome } from "../engine/protocol";
import { useGameConnection, useGameEvents } from "../GameConnection";
import { buzzHaptic, errorHaptic, playSfx, successHaptic } from "../sound";
import { colors, fonts, space, teamColor } from "../theme";
import { useCountdown } from "../useCountdown";
import { Button, Row, Screen, TeamDot } from "../ui";
import { ConnectionBanner, RoundCounter, Scoreboard, SongCard } from "./parts";

// Leaves room for status, reveal card and scoreboard on small phones.
const BUZZER_SIZE = Math.min(260, Math.round(Dimensions.get("window").height * 0.32));

const OUTCOME_TEXT: Record<Outcome, string> = {
  correct: "richtig! 🎉",
  wrong: "leider falsch",
};

export function BuzzerScreen() {
  const { lobby, myId, status, request, leave } = useGameConnection();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confetti, setConfetti] = useState(0);
  const [shake, setShake] = useState(0);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdown = useCountdown(lobby?.round.answerRemainingMs ?? null);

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
      showFeedback("Der Host hat seine Bewertung zurückgenommen");
      return;
    }
    if (msg.t !== "result") return;
    const { buzzer, outcome, points } = msg.result;
    const who = buzzer.teamId === myId ? "Ihr" : buzzer.name;
    showFeedback(`${who}: ${OUTCOME_TEXT[outcome]}${points > 1 ? ` (+${points})` : ""}`);
    if (outcome === "correct") {
      playSfx("correct");
      successHaptic();
      setConfetti((c) => c + 1);
    } else {
      playSfx("wrong");
      if (buzzer.teamId === myId) errorHaptic();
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
  const teamAnswering = round.phase === "answering" && round.buzzer?.teamId === myId;

  let look: BuzzerLook = "disabled";
  let label = "BUZZ";
  let sublabel: string | undefined;
  if (status === "open" && round.phase === "open" && !lockedOut) look = "ready";
  else if (teamAnswering) {
    look = "mine";
    label = `${countdown ?? ""}`;
    sublabel = "Sagt die Antwort!";
  } else if (lockedOut) {
    look = "locked";
    label = "🔒";
  }

  return (
    <>
      <ConnectionBanner />
      <Screen scroll={false}>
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

        <Text style={[styles.status, teamAnswering && { color: colors.primary }]}>
          {statusText(lobby, myId, lockedOut, countdown)}
        </Text>

        <View style={styles.center}>
          <Shake trigger={shake}>
            <BuzzerButton look={look} label={label} sublabel={sublabel} onBuzz={onBuzz} size={BUZZER_SIZE} />
          </Shake>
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
    </>
  );
}

function statusText(lobby: LobbyState, myId: string, lockedOut: boolean, countdown: number | null): string {
  const { round } = lobby;
  switch (round.phase) {
    case "idle":
      return "Gleich geht's los …";
    case "open":
      return lockedOut ? "Ihr seid diese Runde raus" : "Song läuft — drückt, wenn ihr ihn kennt!";
    case "answering": {
      // The countdown is only a hint: at 0 the host still decides.
      const time = countdown === 0 ? "Zeit um — der Host entscheidet" : `${countdown ?? "?"} s`;
      return round.buzzer?.teamId === myId ? `Ihr seid dran! ${time}` : `${round.buzzer?.name} antwortet … ${time}`;
    }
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
  status: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink, textAlign: "center", minHeight: 52, marginTop: space.sm },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  feedback: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink, textAlign: "center", minHeight: 26 },
  leave: { marginTop: -4 },
});
