import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useLobbyBrowser, type FoundLobby } from "../discovery";
import { useGameConnection } from "../GameConnection";
import type { JoinTarget } from "../links";
import type { ScreenProps } from "../navigation";
import { loadName, loadServerAddress, saveName, saveServerAddress } from "../storage";
import { border, colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Input, Label, Row, Screen } from "../ui";

const CODE_LENGTH = 4;

export function JoinScreen({ navigation, route }: ScreenProps<"Join">) {
  const { join } = useGameConnection();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lobbies, available } = useLobbyBrowser(true);
  const target = route.params?.target;
  const autoJoined = useRef<JoinTarget | null>(null);

  useEffect(() => {
    loadName().then(setName);
    loadServerAddress().then(setAddress);
  }, []);

  // Coming from a QR code / link: join right away if we know the player's name.
  useEffect(() => {
    if (!target || autoJoined.current === target) return;
    autoJoined.current = target;
    setCode(target.code);
    setAddress(`${target.host}:${target.port}`);
    loadName().then((n) => {
      if (n.trim()) doJoin(`${target.host}:${target.port}`, target.code, n);
      else setError("Gib noch euren Teamnamen ein und tippe auf Beitreten.");
    });
  }, [target]);

  async function doJoin(addr: string, lobbyCode: string, playerName = name) {
    const trimmed = playerName.trim();
    if (!trimmed) {
      setError("Bitte gib zuerst euren Teamnamen ein");
      return;
    }
    saveName(trimmed);
    setBusy(true);
    setError(null);
    try {
      // On success the lobby state flips to non-null and the navigator
      // swaps to the lobby screen — no explicit navigate() needed.
      await join(addr, lobbyCode, trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  function onManualJoin() {
    saveServerAddress(address.trim());
    doJoin(address.trim(), code);
  }

  return (
    <Screen>
      <Label>Euer Teamname</Label>
      <Input value={name} onChangeText={setName} placeholder="z. B. Die Füchse" autoCorrect={false} maxLength={24} />

      <Row style={styles.sectionHead}>
        <Label>Lobbys in der Nähe</Label>
        {available && <ActivityIndicator size="small" color={colors.muted} />}
      </Row>
      {!available ? (
        <Card color={colors.faint}>
          <Body muted>
            Automatische Suche gibt es nur im Development Build. Scanne den QR-Code des Hosts oder gib den Code
            manuell ein.
          </Body>
        </Card>
      ) : lobbies.length === 0 ? (
        <Body muted>Suche läuft … Der Host muss im selben WLAN sein.</Body>
      ) : (
        lobbies.map((l) => (
          <LobbyRow key={l.name} lobby={l} disabled={busy} onPress={() => doJoin(`${l.host}:${l.port}`, l.code)} />
        ))
      )}

      <Button title="QR-Code scannen" icon="📷" variant="secondary" onPress={() => navigation.navigate("Scan")} />

      <Button
        title={manual ? "Manuelle Eingabe ausblenden" : "Code manuell eingeben"}
        variant="ghost"
        onPress={() => setManual(!manual)}
      />
      {manual && (
        <Card>
          <Label>Lobby-Code</Label>
          <Input
            big
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={CODE_LENGTH}
            placeholder="ABCD"
          />
          <Label>Adresse des Hosts</Label>
          <Input
            value={address}
            onChangeText={setAddress}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="192.168.0.42:3000"
          />
          <Button
            title="Beitreten"
            onPress={onManualJoin}
            busy={busy}
            disabled={code.length !== CODE_LENGTH || !address.trim()}
          />
        </Card>
      )}

      {busy && !manual && <ActivityIndicator color={colors.primary} />}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

function LobbyRow({ lobby, onPress, disabled }: { lobby: FoundLobby; onPress(): void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.lobby, pressed && styles.lobbyPressed]}
    >
      <Text style={styles.lobbyCode}>{lobby.code}</Text>
      <View style={styles.flex}>
        <Text style={styles.lobbyName}>Lobby {lobby.code}</Text>
        <Text style={styles.lobbyHost}>
          {lobby.host}:{lobby.port}
        </Text>
      </View>
      <Text style={styles.lobbyArrow}>→</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionHead: { justifyContent: "space-between", marginTop: space.sm },
  lobby: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.card,
    borderWidth: border.width,
    borderBottomWidth: border.edge,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: space.md,
  },
  lobbyPressed: { borderBottomWidth: border.width, marginTop: border.edge - border.width },
  lobbyCode: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: 3,
    color: colors.ink,
    backgroundColor: colors.yellow,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
  },
  lobbyName: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  lobbyHost: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  lobbyArrow: { fontFamily: fonts.bold, fontSize: 24, color: colors.ink },
});
