import {
  Fredoka_400Regular,
  Fredoka_500Medium,
  Fredoka_700Bold,
  useFonts,
} from "@expo-google-fonts/fredoka";
import {
  createNavigationContainerRef,
  DefaultTheme,
  NavigationContainer,
  type Theme,
} from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackNavigationOptions } from "@react-navigation/native-stack";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GameConnectionProvider, useGameConnection } from "./src/GameConnection";
import { MusicProvider } from "./src/host/Music";
import { parseJoinLink } from "./src/net/links";
import type { RootStackParamList } from "./src/navigation";
import { BuzzerScreen } from "./src/screens/BuzzerScreen";
import { HistoryDetailScreen, HistoryScreen } from "./src/screens/HistoryScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { HostGameScreen } from "./src/screens/HostGameScreen";
import { HostLobbyScreen } from "./src/screens/HostLobbyScreen";
import { JoinScreen } from "./src/screens/JoinScreen";
import { MusicSourceScreen } from "./src/screens/MusicSourceScreen";
import { MusicTracksScreen } from "./src/screens/MusicTracksScreen";
import { PlayerLobbyScreen } from "./src/screens/PlayerLobbyScreen";
import { ResultsScreen } from "./src/screens/ResultsScreen";
import { ScanScreen } from "./src/screens/ScanScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { initSounds } from "./src/sound";
import { colors, fonts } from "./src/theme";

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

const navTheme: Theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.bg, text: colors.ink, primary: colors.primary },
};

const screenOptions: NativeStackNavigationOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.ink,
  headerTitleStyle: { fontFamily: fonts.bold, fontSize: 20 },
  contentStyle: { backgroundColor: colors.bg },
  animation: "slide_from_right",
};

export default function App() {
  const [fontsLoaded] = useFonts({ Fredoka_400Regular, Fredoka_500Medium, Fredoka_700Bold });

  useEffect(() => {
    initSounds();
  }, []);

  if (!fontsLoaded) return null; // splash screen stays up meanwhile

  return (
    <SafeAreaProvider>
      <GameConnectionProvider>
        <MusicProvider>
          <NavigationContainer ref={navigationRef} theme={navTheme}>
            <RootNavigator />
          </NavigationContainer>
          <StatusBar style="dark" />
        </MusicProvider>
      </GameConnectionProvider>
    </SafeAreaProvider>
  );
}

// Which screens exist depends on state, not on navigate() calls: outside a
// lobby the start screens, as host the host screens for the current game
// phase, as player the player screens. React Navigation animates the switch
// when the set changes, and a lobby closed by the server lands back home
// automatically.
function RootNavigator() {
  const { lobby, role } = useGameConnection();
  useJoinLinks(!lobby);

  if (lobby && role === "host") {
    return (
      <Stack.Navigator screenOptions={screenOptions}>
        {lobby.phase === "lobby" && <Stack.Screen name="HostLobby" component={HostLobbyScreen} options={{ title: "Deine Lobby" }} />}
        {lobby.phase === "playing" && <Stack.Screen name="HostGame" component={HostGameScreen} options={{ title: "Spielleitung" }} />}
        {lobby.phase === "finished" && <Stack.Screen name="Results" component={ResultsScreen} options={{ headerShown: false }} />}
        <Stack.Screen name="MusicSource" component={MusicSourceScreen} options={{ title: "Musik wählen" }} />
        <Stack.Screen name="MusicTracks" component={MusicTracksScreen} options={{ title: "Songs" }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Einstellungen" }} />
      </Stack.Navigator>
    );
  }

  if (lobby && role === "player") {
    // This device is a team: no team picking, straight to the buzzer once the game runs.
    return (
      <Stack.Navigator screenOptions={{ ...screenOptions, headerShown: false }}>
        {lobby.phase === "finished" ? (
          <Stack.Screen name="Results" component={ResultsScreen} />
        ) : lobby.phase === "playing" ? (
          <Stack.Screen name="Buzzer" component={BuzzerScreen} />
        ) : (
          <Stack.Screen name="PlayerLobby" component={PlayerLobbyScreen} />
        )}
      </Stack.Navigator>
    );
  }

  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Join" component={JoinScreen} options={{ title: "Mitspielen" }} />
      <Stack.Screen name="Scan" component={ScanScreen} options={{ title: "QR-Code scannen" }} />
      <Stack.Screen name="History" component={HistoryScreen} options={{ title: "Vergangene Spiele" }} />
      <Stack.Screen name="HistoryDetail" component={HistoryDetailScreen} options={{ title: "Spiel" }} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Einstellungen" }} />
    </Stack.Navigator>
  );
}

/** QR code scanned with the system camera -> app opens with the join link. */
function useJoinLinks(enabled: boolean) {
  const url = Linking.useLinkingURL();
  useEffect(() => {
    if (!enabled || !url) return;
    const target = parseJoinLink(url);
    if (!target) return;
    const go = () => navigationRef.navigate("Join", { target });
    if (navigationRef.isReady()) go();
    else setTimeout(go, 300);
  }, [url, enabled]);
}
