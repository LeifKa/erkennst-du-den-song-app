import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomId } from "./engine/game";

// Small persisted preferences. No accounts: the only identity is a random
// client id generated once per installation — it lets a player reconnect
// into the same team after a WiFi hiccup.

const KEYS = {
  clientId: "clientId",
  name: "playerName",
  serverAddress: "serverAddress",
  spotifyClientId: "spotifyClientId",
  startMode: "startMode",
} as const;

export type StartMode = "beginning" | "random";

let clientIdCache: string | null = null;

export async function loadClientId(): Promise<string> {
  if (clientIdCache) return clientIdCache;
  let id = await AsyncStorage.getItem(KEYS.clientId);
  if (!id) {
    id = randomId();
    await AsyncStorage.setItem(KEYS.clientId, id);
  }
  clientIdCache = id;
  return id;
}

export async function loadName(): Promise<string> {
  return (await AsyncStorage.getItem(KEYS.name)) ?? "";
}

export async function saveName(name: string): Promise<void> {
  await AsyncStorage.setItem(KEYS.name, name);
}

/** Last manually entered server ("192.168.0.5:3000") — dev server or a host phone. */
export async function loadServerAddress(): Promise<string> {
  return (await AsyncStorage.getItem(KEYS.serverAddress)) ?? "";
}

export async function saveServerAddress(address: string): Promise<void> {
  await AsyncStorage.setItem(KEYS.serverAddress, address);
}

/**
 * Built-in Spotify app (Leif's developer dashboard). Not a secret: with PKCE
 * the client id only identifies the app. Developer Mode allows 5 users, who
 * must be allow-listed under "User Management" in the dashboard.
 */
export const DEFAULT_SPOTIFY_CLIENT_ID = "0b18bce9356b4afca8080513a7250f16";

/** Client id used for login: the user's own override, else the built-in one. */
export async function loadSpotifyClientId(): Promise<string> {
  return (await loadCustomSpotifyClientId()) || DEFAULT_SPOTIFY_CLIENT_ID;
}

/** Optional own client id entered in the settings ("" = use the built-in one). */
export async function loadCustomSpotifyClientId(): Promise<string> {
  return (await AsyncStorage.getItem(KEYS.spotifyClientId)) ?? "";
}

export async function saveSpotifyClientId(id: string): Promise<void> {
  await AsyncStorage.setItem(KEYS.spotifyClientId, id.trim());
}

export async function loadStartMode(): Promise<StartMode> {
  return (await AsyncStorage.getItem(KEYS.startMode)) === "beginning" ? "beginning" : "random";
}

export async function saveStartMode(mode: StartMode): Promise<void> {
  await AsyncStorage.setItem(KEYS.startMode, mode);
}
