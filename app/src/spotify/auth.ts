import AsyncStorage from "@react-native-async-storage/async-storage";
import * as AuthSession from "expo-auth-session";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { APP_SCHEME } from "../net/links";

// Spotify login for the host (OAuth 2.0 Authorization Code + PKCE).
//
// PKCE because a mobile app cannot keep a client *secret*: the app proves
// with a one-time random "code verifier" that it is the same app that
// started the login. Only the public client id is needed — the host enters
// it once in the settings (each developer registers their own Spotify app,
// see README → Spotify).

WebBrowser.maybeCompleteAuthSession();

const discovery: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: "https://accounts.spotify.com/authorize",
  tokenEndpoint: "https://accounts.spotify.com/api/token",
};

const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
];

const TOKEN_KEY = "spotifyTokens";

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  /** ms since epoch */
  expiresAt: number;
}

/** Must be registered exactly like this in the Spotify developer dashboard. */
export function spotifyRedirectUri(): string {
  return AuthSession.makeRedirectUri({ scheme: APP_SCHEME, path: "spotify-auth" });
}

export async function loginToSpotify(clientId: string): Promise<void> {
  if (!clientId) throw new Error("Spotify Client-ID fehlt (Einstellungen)");
  const redirectUri = spotifyRedirectUri();
  const request = new AuthSession.AuthRequest({
    clientId,
    scopes: SCOPES,
    redirectUri,
    usePKCE: true,
    responseType: AuthSession.ResponseType.Code,
  });
  const result = await request.promptAsync(discovery);
  if (result.type !== "success") {
    if (result.type === "error") throw new Error(result.error?.message ?? "Spotify-Login fehlgeschlagen");
    throw new Error("Spotify-Login abgebrochen");
  }
  const token = await AuthSession.exchangeCodeAsync(
    {
      clientId,
      code: result.params.code,
      redirectUri,
      extraParams: { code_verifier: request.codeVerifier ?? "" },
    },
    discovery,
  );
  await store(token);
}

export async function logoutFromSpotify(): Promise<void> {
  await tokenStore.remove();
}

export async function isLoggedIn(): Promise<boolean> {
  return (await load()) !== null;
}

/** A valid access token, refreshed if needed; null if not logged in. */
export async function getAccessToken(clientId: string, forceRefresh = false): Promise<string | null> {
  const tokens = await load();
  if (!tokens) return null;
  if (!forceRefresh && tokens.expiresAt - Date.now() > 60_000) return tokens.accessToken;
  try {
    const fresh = await AuthSession.refreshAsync({ clientId, refreshToken: tokens.refreshToken }, discovery);
    // Spotify may or may not rotate the refresh token.
    await store(fresh, tokens.refreshToken);
    return fresh.accessToken;
  } catch {
    await logoutFromSpotify(); // refresh token revoked or expired: log in again
    return null;
  }
}

async function store(token: AuthSession.TokenResponse, previousRefresh?: string): Promise<void> {
  const tokens: StoredTokens = {
    accessToken: token.accessToken,
    refreshToken: token.refreshToken ?? previousRefresh ?? "",
    expiresAt: Date.now() + (token.expiresIn ?? 3600) * 1000,
  };
  await tokenStore.set(JSON.stringify(tokens));
}

// SecureStore (Android Keystore / iOS Keychain) doesn't exist in the browser.
// There — only the test table on the PC — the tokens go to localStorage.
const tokenStore =
  Platform.OS === "web"
    ? {
        get: () => AsyncStorage.getItem(TOKEN_KEY),
        set: (v: string) => AsyncStorage.setItem(TOKEN_KEY, v),
        remove: () => AsyncStorage.removeItem(TOKEN_KEY),
      }
    : {
        get: () => SecureStore.getItemAsync(TOKEN_KEY),
        set: (v: string) => SecureStore.setItemAsync(TOKEN_KEY, v),
        remove: () => SecureStore.deleteItemAsync(TOKEN_KEY),
      };

async function load(): Promise<StoredTokens | null> {
  try {
    const raw = await tokenStore.get();
    return raw ? (JSON.parse(raw) as StoredTokens) : null;
  } catch {
    return null;
  }
}
