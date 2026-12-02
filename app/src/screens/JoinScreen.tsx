import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { findLobby, useLobbyBrowser, type FoundLobby } from "../discovery";
import { useGameConnection } from "../GameConnection";
import type { JoinTarget } from "../net/links";
import type { ScreenProps } from "../navigation";
import { chooseJoinRoute } from "../net/joinRoute";
import { loadName, loadServerAddress, saveName, saveServerAddress } from "../storage";
import { randomTeamName } from "../teamNames";
import { border, colors, fonts, radius, space } from "../theme";
import { Body, Button, Card, ErrorText, Input, Label, Row, Screen } from "../ui";

const CODE_LENGTH = 4;
/** How long to wait for the lobby with the typed code to show up via mDNS. */
const SEARCH_TIMEOUT_MS = 6000;

// Joining as a team (this device = one team). Three ways in:
//  1. type the 4-letter code: the app looks the lobby up in the WiFi (mDNS),
//     so nobody has to know an IP address,
//  2. scan the host's QR code,
//  3. tap a lobby found nearby.
// Fallback for Expo Go (no mDNS) or networks that block multicast: the
// host's address is typed in by hand.

export function JoinScreen({ navigation, route }: ScreenProps<"Join">) {
  const { join } = useGameConnection();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [showAddress, setShowAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The code we are currently looking for in the network. */
  const [searching, setSearching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { lobbies, available, error: searchError } = useLobbyBrowser(true);
  const searchErrorRef = useRef(searchError); // read when the search times out
  searchErrorRef.current = searchError;
  const target = route.params?.target;
  const autoJoined = useRef<JoinTarget | null>(null);
  const needsAddress = !available || showAddress;

  useEffect(() => {
    loadName().then(setName);
    // Only where the address is the way in; otherwise an old one could be used by mistake.
    if (!available) loadServerAddress().then((saved) => setAddress((a) => a || saved));
  }, []);

  // Coming from a QR code / link: join right away if we know the team name.
  useEffect(() => {
    if (!target || autoJoined.current === target) return;
    autoJoined.current = target;
    setCode(target.code);
    setAddress(`${target.host}:${target.port}`);
    loadName().then((n) => {
      if (n.trim()) doJoin(`${target.host}:${target.port}`, target.code, n);
      else setError("Gebt noch euren Teamnamen ein und tippt auf Beitreten.");
    });
  }, [target]);

  // Code search: join as soon as the lobby appears in the scan results ...
  useEffect(() => {
    if (!searching) return;
    const hit = findLobby(lobbies, searching);
    if (!hit) return;
    setSearching(null);
    doJoin(`${hit.host}:${hit.port}`, hit.code);
  }, [searching, lobbies]);

  // ... or give up after a while and offer the address field.
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => {
      setSearching(null);
      setBusy(false);
      setShowAddress(true);
      const detail = searchErrorRef.current ? ` (${searchErrorRef.current})` : "";
      setError(
        `Die automatische Suche hat Lobby ${searching} nicht gefunden${detail}. Manche WLANs blockieren sie: ` +
          "Scannt den QR-Code oder gebt oben die Adresse ein, die beim Host unter dem QR-Code steht.",
      );
    }, SEARCH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [searching]);

  function checkName(teamName: string): string | null {
    const trimmed = teamName.trim();
    if (!trimmed) {
      setError("Gebt zuerst euren Teamnamen ein");
      return null;
    }
    saveName(trimmed);
    return trimmed;
  }

  async function doJoin(addr: string, lobbyCode: string, teamName = name) {
    const trimmed = checkName(teamName);
    if (!trimmed) return;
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

  function onJoinWithCode() {
    if (!checkName(name)) return;
    setError(null);
    const typedAddress = needsAddress ? address.trim() : "";
    const route = chooseJoinRoute({
      code,
      typedAddress,
      target: target ?? null,
      found: findLobby(lobbies, code),
      canSearch: available,
    });
    switch (route.kind) {
      case "address":
        if (typedAddress) saveServerAddress(typedAddress);
        doJoin(route.address, code);
        return;
      case "needs-address":
        setError("Ohne automatische Suche braucht ihr zusätzlich die Adresse des Hosts (steht unter seinem QR-Code).");
        return;
      case "search":
        setBusy(true);
        setSearching(code);
    }
  }

  const canJoin = code.length === CODE_LENGTH && !busy && (!needsAddress || !!address.trim() || available);

  return (
    <Screen>
      <Card color={colors.accentSoft}>
        <Label>Euer Teamname</Label>
        <Row>
          <Input
            style={styles.flex}
            value={name}
            onChangeText={setName}
            placeholder="z. B. Die Füchse"
            autoCorrect={false}
            maxLength={24}
          />
          <Pressable
            onPress={() => setName(randomTeamName())}
            style={({ pressed }) => [styles.dice, pressed && styles.dicePressed]}
            accessibilityLabel="Zufälligen Teamnamen vorschlagen"
          >
            <Text style={styles.diceText}>🎲</Text>
          </Pressable>
        </Row>
        <Body muted style={styles.small}>
          Ein Handy pro Team — setzt euch zusammen und teilt es euch.
        </Body>
      </Card>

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
          onSubmitEditing={() => canJoin && onJoinWithCode()}
        />
        {needsAddress && (
          <>
            <Label>Adresse des Hosts</Label>
            <Input
              value={address}
              onChangeText={setAddress}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="192.168.0.42:3000"
            />
            {!available && (
              <Body muted style={styles.small}>
                Automatische Suche gibt es nur im Development Build. Die Adresse steht beim Host unter dem QR-Code.
              </Body>
            )}
          </>
        )}
        <Button
          title={searching ? `Suche Lobby ${searching} …` : "Beitreten"}
          icon={searching ? undefined : "🚪"}
          onPress={onJoinWithCode}
          busy={busy}
          disabled={!canJoin}
        />
      </Card>

      <Button title="QR-Code scannen" icon="📷" variant="secondary" onPress={() => navigation.navigate("Scan")} />

      {available && (
        <>
          <Row style={styles.sectionHead}>
            <Label>Lobbys in der Nähe</Label>
            <ActivityIndicator size="small" color={colors.muted} />
          </Row>
          {lobbies.length === 0 ? (
            <Body muted>Suche läuft … Der Host muss im selben WLAN sein.</Body>
          ) : (
            lobbies.map((l) => (
              <LobbyRow key={l.name} lobby={l} disabled={busy} onPress={() => doJoin(`${l.host}:${l.port}`, l.code)} />
            ))
          )}
          {!showAddress && (
            <Button title="Lobby wird nicht gefunden? Adresse eingeben" variant="ghost" onPress={() => setShowAddress(true)} />
          )}
        </>
      )}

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
  small: { fontSize: 14 },
  sectionHead: { justifyContent: "space-between", marginTop: space.sm },
  dice: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  dicePressed: { transform: [{ scale: 0.98 }], opacity: 0.85 },
  diceText: { fontSize: 26 },
  lobby: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
  },
  lobbyPressed: { transform: [{ scale: 0.98 }], opacity: 0.85 },
  lobbyCode: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: 3,
    color: colors.ink,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
  },
  lobbyName: { fontFamily: fonts.bold, fontSize: 17, color: colors.ink },
  lobbyHost: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  lobbyArrow: { fontFamily: fonts.bold, fontSize: 24, color: colors.ink },
});
