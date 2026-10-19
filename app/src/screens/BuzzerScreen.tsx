import { useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGameConnection } from "../GameConnection";
import type { AckReply, RoundResultEvent, RoundState } from "../types";
import { useCountdown } from "../useCountdown";

const OUTCOME_TEXT: Record<RoundResultEvent["outcome"], string> = {
  correct: "richtig!",
  wrong: "falsch",
  timeout: "Zeit abgelaufen",
};

export function BuzzerScreen() {
  const { socket, state, lobby, leave } = useGameConnection();
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connected = state === "connected";
  const round = lobby?.round;
  const countdown = useCountdown(round?.answerRemainingMs ?? null);
  const myId = socket?.id;

  // The buzzer is the only screen on the stack while in a lobby, so Android's
  // back button would close the app. Treat it as "leave lobby" instead.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  useEffect(() => {
    if (!socket) return;
    const onResult = (result: RoundResultEvent) => {
      const who = result.player.socketId === socket.id ? "Du" : result.player.name;
      showFeedback(`${who}: ${OUTCOME_TEXT[result.outcome]}`, result.outcome !== "correct");
    };
    socket.on("round:result", onResult);
    return () => {
      socket.off("round:result", onResult);
    };
  }, [socket]);

  function showFeedback(text: string, error = false) {
    setFeedback({ text, error });
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 2500);
  }

  function onBuzz() {
    if (!socket || !connected) return;
    socket.emit("lobby:buzz", (reply: AckReply<null>) => {
      if (reply.ok) Vibration.vibrate(150);
      else showFeedback(reply.error, true);
    });
  }

  if (!lobby || !round) return null; // navigator is about to swap back to JoinScreen

  const lockedOut = myId !== undefined && round.lockedOut.includes(myId);
  const canBuzz = connected && round.phase === "open" && !lockedOut;
  const iAmAnswering = round.phase === "answering" && round.buzzer?.socketId === myId;

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <View style={styles.container}>
        <Text style={styles.code}>{lobby.code}</Text>
        <Text style={[styles.status, connected ? styles.statusConnected : styles.statusError]}>
          {connected ? "verbunden" : "Verbindung unterbrochen…"}
        </Text>

        <Text style={styles.label}>Spieler ({lobby.players.length})</Text>
        <View style={styles.players}>
          {lobby.players.map((p) => (
            <Text
              key={p.socketId}
              style={[
                styles.player,
                p.socketId === myId && styles.me,
                round.lockedOut.includes(p.socketId) && styles.locked,
              ]}
            >
              {p.name}
            </Text>
          ))}
        </View>

        <View style={styles.spacer} />

        <Text style={[styles.round, iAmAnswering && styles.roundMine]}>
          {roundText(round, myId, lockedOut, countdown)}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.buzz,
            !canBuzz && styles.buzzDisabled,
            iAmAnswering && styles.buzzMine,
            pressed && canBuzz && styles.buzzPressed,
          ]}
          onPress={onBuzz}
          disabled={!canBuzz}
        >
          <Text style={styles.buzzText}>{iAmAnswering ? `${countdown ?? ""}` : "BUZZ"}</Text>
        </Pressable>

        <Text style={[styles.feedback, feedback?.error && styles.feedbackError]}>
          {feedback?.text ?? ""}
        </Text>

        <Pressable style={styles.leaveBtn} onPress={leave}>
          <Text style={styles.leaveBtnText}>Lobby verlassen</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function roundText(
  round: RoundState,
  myId: string | undefined,
  lockedOut: boolean,
  countdown: number | null,
): string {
  switch (round.phase) {
    case "idle":
      return "Warte auf die erste Runde …";
    case "open":
      return lockedOut ? "Du bist für diese Runde gesperrt" : `Runde ${round.number}: Buzzer offen!`;
    case "answering":
      return round.buzzer?.socketId === myId
        ? `Du bist dran! Sag Titel/Interpret (${countdown ?? "?"}s)`
        : `${round.buzzer?.name} antwortet … ${countdown ?? "?"}s`;
    case "resolved":
      return round.buzzer
        ? `${round.buzzer.socketId === myId ? "Du hast" : `${round.buzzer.name} hat`} es erraten!`
        : "Niemand hat es erraten";
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  container: { flex: 1, padding: 20, gap: 8 },
  code: { fontSize: 40, fontWeight: "800", letterSpacing: 10, textAlign: "center" },
  status: { textAlign: "center", fontSize: 14 },
  statusConnected: { color: "#0a7c2e" },
  statusError: { color: "#c41a1a" },
  label: { fontSize: 13, color: "#555", marginTop: 16 },
  players: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  player: {
    backgroundColor: "#f0f0f0",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 14,
    overflow: "hidden",
  },
  me: { backgroundColor: "#fbd3e2", fontWeight: "700" },
  locked: { color: "#999", textDecorationLine: "line-through" },
  spacer: { flex: 1 },
  round: { textAlign: "center", fontSize: 17, fontWeight: "600", minHeight: 24, marginBottom: 8 },
  roundMine: { color: "#d4145a" },
  buzz: {
    backgroundColor: "#d4145a",
    borderRadius: 16,
    paddingVertical: 56,
    alignItems: "center",
    marginBottom: 8,
  },
  buzzDisabled: { backgroundColor: "#888" },
  buzzMine: { backgroundColor: "#f39c12" },
  buzzPressed: { backgroundColor: "#a30f44" },
  buzzText: { color: "white", fontSize: 36, fontWeight: "800", letterSpacing: 4 },
  feedback: { textAlign: "center", color: "#0a7c2e", fontWeight: "600", minHeight: 20 },
  feedbackError: { color: "#c41a1a" },
  leaveBtn: { alignItems: "center", paddingVertical: 10 },
  leaveBtnText: { color: "#555", fontSize: 15, textDecorationLine: "underline" },
});
