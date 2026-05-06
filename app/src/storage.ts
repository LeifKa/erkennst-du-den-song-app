import AsyncStorage from "@react-native-async-storage/async-storage";

const SERVER_URL_KEY = "serverUrl";
const DEFAULT_SERVER_URL = "http://172.29.35.229:3000";

export async function loadServerUrl(): Promise<string> {
  const stored = await AsyncStorage.getItem(SERVER_URL_KEY);
  return stored ?? DEFAULT_SERVER_URL;
}

export async function saveServerUrl(url: string): Promise<void> {
  await AsyncStorage.setItem(SERVER_URL_KEY, url);
}
