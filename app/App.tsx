import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { loadServerUrl, saveServerUrl } from "./src/storage";
import { useSocket } from "./src/useSocket";

export default function App() {
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [feedback, setFeedback] = useState("");
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadServerUrl().then(setServerUrl);
  }, []);

  const { socket, socketId, state, lastError } = useSocket(serverUrl, enabled);
  const connected = state === "connected";

  function onUrlBlur() {
    if (serverUrl) saveServerUrl(serverUrl);
  }

  function toggleConnect() {
    setEnabled((prev) => !prev);
  }

  function onBuzz() {
    if (!socket || !connected) return;
    const trimmed = name.trim() || "anonymous";
    socket.emit("lobby:buzz", { name: trimmed });
    setFeedback(`Buzz gesendet (${trimmed})`);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(""), 2000);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.container}>
          <Text style={styles.title}>Erkennst du den Song</Text>

          <Text style={styles.label}>Server-URL</Text>
          <TextInput
            style={styles.input}
            value={serverUrl ?? ""}
            onChangeText={setServerUrl}
            onBlur={onUrlBlur}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.x.x:3000"
            editable={!enabled}
          />

          <Text style={styles.label}>Dein Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            autoCorrect={false}
            placeholder="z.B. Leif"
          />

          <Pressable
            style={[styles.connectBtn, enabled && styles.connectBtnActive]}
            onPress={toggleConnect}
          >
            <Text style={styles.connectBtnText}>
              {enabled ? "Trennen" : "Verbinden"}
            </Text>
          </Pressable>

          <Text style={[styles.status, statusStyle(state)]}>
            {statusText(state, socketId, lastError)}
          </Text>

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
        </View>
        <StatusBar style="auto" />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function statusText(
  state: ReturnType<typeof useSocket>["state"],
  socketId: string | null,
  lastError: string | null,
): string {
  switch (state) {
    case "idle":
      return "nicht verbunden";
    case "connecting":
      return "verbinde…";
    case "connected":
      return `verbunden (${socketId ?? "?"})`;
    case "disconnected":
      return "Verbindung verloren";
    case "error":
      return `Fehler: ${lastError ?? "unbekannt"}`;
  }
}

function statusStyle(state: ReturnType<typeof useSocket>["state"]) {
  if (state === "connected") return styles.statusConnected;
  if (state === "error" || state === "disconnected") return styles.statusError;
  return styles.statusIdle;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  flex: { flex: 1 },
  container: { flex: 1, padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: "700", marginBottom: 12, textAlign: "center" },
  label: { fontSize: 13, color: "#555", marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  connectBtn: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#444",
    alignItems: "center",
  },
  connectBtnActive: { backgroundColor: "#888" },
  connectBtnText: { color: "white", fontSize: 16, fontWeight: "600" },
  status: { textAlign: "center", marginTop: 8, fontSize: 14 },
  statusIdle: { color: "#888" },
  statusConnected: { color: "#0a7c2e" },
  statusError: { color: "#c41a1a" },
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
});
