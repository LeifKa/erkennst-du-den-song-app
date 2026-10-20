import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { PopIn } from "../effects";
import { useGameConnection } from "../GameConnection";
import type { ScreenProps } from "../navigation";
import { colors, fonts } from "../theme";
import { Body, Button, Card, ErrorText, Screen } from "../ui";

export function HomeScreen({ navigation }: ScreenProps<"Home">) {
  const { host, closedReason } = useGameConnection();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onHost() {
    setBusy(true);
    setError(null);
    try {
      // On success the lobby appears and the navigator swaps to the host screens.
      await host();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button title="Spiel hosten" icon="🎤" size="lg" onPress={onHost} busy={busy} />
          <Button
            title="Mitspielen"
            icon="🙋"
            size="lg"
            variant="secondary"
            onPress={() => navigation.navigate("Join")}
          />
          <View style={styles.links}>
            <Button title="Vergangene Spiele" variant="ghost" onPress={() => navigation.navigate("History")} />
            <Button title="Einstellungen" variant="ghost" onPress={() => navigation.navigate("Settings")} />
          </View>
        </>
      }
    >
      <View style={styles.hero}>
        <PopIn>
          <View style={styles.logo}>
            <Text style={styles.logoNote}>♫</Text>
          </View>
        </PopIn>
        <Text style={styles.title}>Erkennst du{"\n"}den Song?</Text>
        <Body muted style={styles.center}>
          Ein Handy spielt Musik, alle anderen sind Buzzer. Wer zuerst drückt, darf raten!
        </Body>
      </View>
      {closedReason && (
        <Card color={colors.yellow}>
          <Body>{closedReason}</Body>
        </Card>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 14, marginTop: 36 },
  logo: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.primary,
    borderWidth: 4,
    borderBottomWidth: 10,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-8deg" }],
  },
  logoNote: { fontSize: 60, color: colors.card, marginTop: -4 },
  title: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 44, color: colors.ink, textAlign: "center" },
  center: { textAlign: "center", paddingHorizontal: 12 },
  links: { flexDirection: "row", justifyContent: "space-around" },
});
