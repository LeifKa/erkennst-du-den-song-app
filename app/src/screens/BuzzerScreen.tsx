import { useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGameConnection } from "../GameConnection";
import type { BuzzAcceptedEvent } from "../types";

export function BuzzerScreen() {
  const { socket, state, lobby, leave } = useGameConnection();
  const [feedback, setFeedback] = useState("");
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connected = state === "connected";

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
    const onAccepted = (event: BuzzAcceptedEvent) => {
      showFeedback(event.socketId === socket.id ? "Du warst dran!" : `${event.name} hat gebuzzert`);
    };
    socket.on("lobby:buzz:accepted", onAccepted);
    return () => {
      socket.off("lobby:buzz:accepted", onAccepted);
    };
  }, [socket]);

  function showFeedback(text: string) {
    setFeedback(text);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(""), 2000);
  }

  function onBuzz() {
    if (!socket || !connected) return;
    socket.emit("lobby:buzz");
  }

  if (!lobby) return null; // navigator is about to swap back to JoinScreen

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
            <Text key={p.socketId} style={[styles.player, p.socketId === socket?.id && styles.me]}>
              {p.name}
            </Text>
          ))}
        </View>

        <View style={styles.spacer} />

        <Pressable
          style={({ pressed }) => [
            styles.buzz,
            !connected && styles.buzzDisabled,
            pressed && connected && styles.buzzPressed,
          ]}
          onPress={onBuzz}
          disabled={!connected}
        >
          <Text style={styles.buzzText}>BUZZ</Text>
        </Pressable>

        <Text style={styles.feedback}>{feedback}</Text>

        <Pressable style={styles.leaveBtn} onPress={leave}>
          <Text style={styles.leaveBtnText}>Lobby verlassen</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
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
  spacer: { flex: 1 },
  buzz: {
    backgroundColor: "#d4145a",
    borderRadius: 16,
    paddingVertical: 56,
    alignItems: "center",
    marginBottom: 8,
  },
  buzzDisabled: { backgroundColor: "#888" },
  buzzPressed: { backgroundColor: "#a30f44" },
  buzzText: { color: "white", fontSize: 36, fontWeight: "800", letterSpacing: 4 },
  feedback: { textAlign: "center", color: "#0a7c2e", fontWeight: "600", minHeight: 20 },
  leaveBtn: { alignItems: "center", paddingVertical: 10 },
  leaveBtnText: { color: "#555", fontSize: 15, textDecorationLine: "underline" },
});
