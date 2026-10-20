import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { JoinTarget } from "./links";

// Route name -> route params. `undefined` = screen takes no params.
export type RootStackParamList = {
  // outside a lobby
  Home: undefined;
  Join: { target?: JoinTarget } | undefined;
  Scan: undefined;
  Settings: undefined;
  History: undefined;
  HistoryDetail: { id: string };
  // host
  HostLobby: undefined;
  HostGame: undefined;
  MusicSource: undefined;
  // player
  PlayerLobby: undefined;
  Buzzer: undefined;
  // both
  Results: undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
