import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useGameConnection } from "../GameConnection";
import { loadName, loadServerUrl, saveName, saveServerUrl } from "../storage";

const CODE_LENGTH = 4;

export function JoinScreen() {
  const { join, closedReason } = useGameConnection();
  const [serverUrl, setServerUrl] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadServerUrl().then(setServerUrl);
    loadName().then(setName);
  }, []);

  const canJoin = !busy && serverUrl.trim() !== "" && code.length === CODE_LENGTH;

  async function onJoin() {
    const url = serverUrl.trim();
    const trimmedName = name.trim() || "anonymous";
    saveServerUrl(url);
    saveName(trimmedName);
    setBusy(true);
    setError(null);
    try {
      // On success the lobby state flips to non-null and the navigator
      // swaps this screen for the buzzer — no explicit navigate() needed.
      await join(url, code, trimmedName);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  const message = error ?? closedReason;

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.container}>
          <Text style={styles.label}>Lobby-Code</Text>
          <TextInput
            style={[styles.input, styles.codeInput]}
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={CODE_LENGTH}
            placeholder="ABCD"
            editable={!busy}
          />

          <Text style={styles.label}>Dein Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            autoCorrect={false}
            placeholder="z.B. Leif"
            editable={!busy}
          />

          <Text style={styles.label}>Server-URL</Text>
          <TextInput
            style={styles.input}
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.x.x:3000"
            editable={!busy}
          />

          <Pressable
            style={[styles.joinBtn, !canJoin && styles.joinBtnDisabled]}
            onPress={onJoin}
            disabled={!canJoin}
          >
            {busy ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.joinBtnText}>Beitreten</Text>
            )}
          </Pressable>

          {message && <Text style={styles.error}>{message}</Text>}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  flex: { flex: 1 },
  container: { flex: 1, padding: 20, gap: 8 },
  label: { fontSize: 13, color: "#555", marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  codeInput: {
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: 8,
    textAlign: "center",
    fontFamily: Platform.select({ ios: "Menlo", android: "monospace" }),
  },
  joinBtn: {
    marginTop: 20,
    paddingVertical: 14,
    borderRadius: 8,
    backgroundColor: "#d4145a",
    alignItems: "center",
  },
  joinBtnDisabled: { backgroundColor: "#bbb" },
  joinBtnText: { color: "white", fontSize: 17, fontWeight: "700" },
  error: { textAlign: "center", marginTop: 12, color: "#c41a1a", fontSize: 14 },
});
