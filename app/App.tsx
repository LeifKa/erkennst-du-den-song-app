import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GameConnectionProvider, useGameConnection } from "./src/GameConnection";
import { BuzzerScreen } from "./src/screens/BuzzerScreen";
import { JoinScreen } from "./src/screens/JoinScreen";

// Route name -> route params. `undefined` = screen takes no params.
export type RootStackParamList = {
  Join: undefined;
  Buzzer: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  return (
    <SafeAreaProvider>
      <GameConnectionProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
        <StatusBar style="auto" />
      </GameConnectionProvider>
    </SafeAreaProvider>
  );
}

// Which screens exist depends on state: in a lobby -> buzzer, else -> join.
// React Navigation animates the switch when the set changes. This keeps
// "are we in a lobby?" in one place instead of scattering navigate() calls
// (and covers lobby:closed from the server for free).
function RootNavigator() {
  const { lobby } = useGameConnection();
  return (
    <Stack.Navigator>
      {lobby ? (
        <Stack.Screen name="Buzzer" component={BuzzerScreen} options={{ title: "Buzzer" }} />
      ) : (
        <Stack.Screen
          name="Join"
          component={JoinScreen}
          options={{ title: "Erkennst du den Song" }}
        />
      )}
    </Stack.Navigator>
  );
}
