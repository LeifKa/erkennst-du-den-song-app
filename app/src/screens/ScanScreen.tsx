import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { parseJoinLink } from "../links";
import type { ScreenProps } from "../navigation";
import { colors, fonts, radius } from "../theme";
import { Body, Button, Screen } from "../ui";

export function ScanScreen({ navigation }: ScreenProps<"Scan">) {
  const [permission, requestPermission] = useCameraPermissions();
  const [hint, setHint] = useState<string | null>(null);
  const done = useRef(false);

  if (!permission) return <Screen>{null}</Screen>;

  if (!permission.granted) {
    return (
      <Screen>
        <Body>Zum Scannen des QR-Codes braucht die App Zugriff auf die Kamera.</Body>
        <Button title="Kamera erlauben" onPress={requestPermission} />
      </Screen>
    );
  }

  return (
    <View style={styles.flex}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return;
          const target = parseJoinLink(data);
          if (!target) {
            setHint("Das ist kein Lobby-QR-Code");
            return;
          }
          done.current = true;
          navigation.popTo("Join", { target });
        }}
      />
      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.frame} />
        <Text style={styles.text}>{hint ?? "Halte die Kamera auf den QR-Code des Hosts"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "black" },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 24 },
  frame: {
    width: 240,
    height: 240,
    borderRadius: radius.lg,
    borderWidth: 5,
    borderColor: colors.yellow,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink,
    backgroundColor: colors.yellow,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
});
