import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { JoinTarget } from "./net/links";

/** A list of Spotify songs to browse (MusicTracks screen). */
export type TrackList =
  | { kind: "liked"; label: string }
  | { kind: "playlist"; label: string; id: string }
  | { kind: "search"; label: string; query: string };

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
  MusicTracks: { list: TrackList };
  // player
  PlayerLobby: undefined;
  Buzzer: undefined;
  // both
  Results: undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
