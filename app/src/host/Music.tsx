import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking } from "react-native";
import { NoDeviceError, SpotifyApi, type Track } from "../spotify/api";
import { isLoggedIn, loginToSpotify, logoutFromSpotify } from "../spotify/auth";
import { loadSpotifyClientId, loadStartMode, saveStartMode, type StartMode } from "../storage";

// The host's "DJ": which songs are in the pool, which one is next, and
// remote control of the Spotify app on this phone. Without Spotify the host
// can still play: songs come from anywhere and rounds start without metadata.

export interface MusicSource {
  label: string;
  /** Shuffled once when chosen; rounds take them in order, so no song repeats. */
  tracks: Track[];
}

interface Music {
  clientId: string;
  loggedIn: boolean;
  api: SpotifyApi | null;
  source: MusicSource | null;
  /** Songs left in the pool. */
  remaining: number;
  current: Track | null;
  startMode: StartMode;
  error: string | null;
  /** Re-reads client id and login state (after changing settings). */
  refresh(): Promise<void>;
  login(): Promise<void>;
  logout(): Promise<void>;
  setSource(source: MusicSource | null): void;
  setStartMode(mode: StartMode): void;
  /** Takes the next song from the pool (null if empty / no source). */
  takeNext(): Track | null;
  play(track: Track): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  openSpotifyApp(): void;
}

const Context = createContext<Music | null>(null);

export function useMusic(): Music {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useMusic must be used inside <MusicProvider>");
  return ctx;
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const [clientId, setClientId] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [source, setSourceState] = useState<MusicSource | null>(null);
  const [position, setPosition] = useState(0);
  const [current, setCurrent] = useState<Track | null>(null);
  const [startMode, setStartModeState] = useState<StartMode>("random");
  const [error, setError] = useState<string | null>(null);
  const deviceRef = useRef<string | null>(null);
  const positionRef = useRef(0);

  const api = clientId && loggedIn ? new SpotifyApi(clientId) : null;

  const refresh = useCallback(async () => {
    setClientId(await loadSpotifyClientId());
    setLoggedIn(await isLoggedIn());
  }, []);

  useEffect(() => {
    refresh();
    loadStartMode().then(setStartModeState);
  }, [refresh]);

  async function login() {
    await loginToSpotify(clientId);
    setLoggedIn(true);
    setError(null);
  }

  async function logout() {
    await logoutFromSpotify();
    setLoggedIn(false);
    setSourceState(null);
  }

  function setSource(next: MusicSource | null) {
    setSourceState(next ? { ...next, tracks: shuffle(next.tracks) } : null);
    positionRef.current = 0;
    setPosition(0);
    setCurrent(null);
  }

  function setStartMode(mode: StartMode) {
    setStartModeState(mode);
    saveStartMode(mode);
  }

  function takeNext(): Track | null {
    if (!source || positionRef.current >= source.tracks.length) return null;
    const track = source.tracks[positionRef.current++];
    setPosition(positionRef.current);
    return track;
  }

  /** Device to play on: remembered one, else the active one, else this phone. */
  async function device(spotify: SpotifyApi, refetch = false): Promise<string> {
    if (deviceRef.current && !refetch) return deviceRef.current;
    const devices = await spotify.devices();
    const pick =
      devices.find((d) => d.isActive) ?? devices.find((d) => d.type === "Smartphone") ?? devices[0];
    if (!pick) throw new NoDeviceError();
    deviceRef.current = pick.id;
    return pick.id;
  }

  /** Runs a playback call; on a stale device id it looks up devices once more and retries. */
  async function withDevice(fn: (spotify: SpotifyApi, deviceId: string) => Promise<void>): Promise<void> {
    if (!api) return;
    const cached = deviceRef.current;
    try {
      await fn(api, await device(api));
    } catch (e) {
      if (!cached) throw e; // the lookup was already fresh — nothing to retry
      deviceRef.current = null;
      await fn(api, await device(api, true));
    }
  }

  async function play(track: Track) {
    const positionMs = startMode === "random" ? randomStart(track.durationMs) : 0;
    try {
      await withDevice((spotify, id) => spotify.play(id, track.uri, positionMs));
      setCurrent(track);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }

  // Pause/resume happen automatically on buzz/judge — failures shouldn't
  // interrupt the game, they just show up as a hint.
  async function pause() {
    try {
      await withDevice((spotify, id) => spotify.pause(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function resume() {
    try {
      await withDevice((spotify, id) => spotify.resume(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function openSpotifyApp() {
    Linking.openURL("spotify:").catch(() => setError("Spotify-App nicht installiert"));
  }

  return (
    <Context.Provider
      value={{
        clientId,
        loggedIn,
        api,
        source,
        remaining: source ? source.tracks.length - position : 0,
        current,
        startMode,
        error,
        refresh,
        login,
        logout,
        setSource,
        setStartMode,
        takeNext,
        play,
        pause,
        resume,
        openSpotifyApp,
      }}
    >
      {children}
    </Context.Provider>
  );
}

/** Somewhere in the first half, but not the intro — and leave enough song to guess. */
function randomStart(durationMs: number): number {
  const min = 20_000;
  const max = Math.min(90_000, durationMs - 45_000);
  if (max <= min) return 0;
  return Math.floor(min + Math.random() * (max - min));
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
