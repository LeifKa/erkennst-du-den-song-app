import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking } from "react-native";
import { NoDeviceError, SpotifyApi, type Track } from "../spotify/api";
import { isLoggedIn, loginToSpotify, logoutFromSpotify } from "../spotify/auth";
import { loadSpotifyClientId, loadStartMode, saveStartMode, type StartMode } from "../storage";

// The host's "DJ": which songs are in the pool, the queue of songs lined
// up for the next rounds (filled any time, also while a song plays), and remote control of the Spotify app on this phone (play, pause, seek).
// Without Spotify the host can still play: songs come from anywhere and
// rounds start without metadata.

export interface MusicSource {
  label: string;
  /** Shuffled once when chosen; random picks take them in order, so no song repeats. */
  tracks: Track[];
}

/**
 * Where the song was at a known moment. The position "now" is computed
 * from it (positionAt), so the UI can tick smoothly without asking
 * Spotify every second.
 */
export interface Playback {
  positionMs: number;
  /** Local clock (Date.now()) when positionMs was true. */
  at: number;
  playing: boolean;
  durationMs: number;
}

interface QueueItem {
  track: Track;
  /** Drawn from the pool (🎲), not hand-picked. */
  random: boolean;
}

export function positionAt(playback: Playback, now = Date.now()): number {
  const pos = playback.playing ? playback.positionMs + (now - playback.at) : playback.positionMs;
  return Math.min(Math.max(0, pos), playback.durationMs);
}

interface Music {
  clientId: string;
  loggedIn: boolean;
  api: SpotifyApi | null;
  source: MusicSource | null;
  /** Songs left in the pool. */
  remaining: number;
  /** Lined up for the next rounds, in order (only the host sees them). */
  upNext: readonly Track[];
  /** First song of the queue: the one the next Play starts. */
  queued: Track | null;
  /** The first queued song was drawn from the pool (🎲 swaps it instead of adding one). */
  nextIsRandom: boolean;
  /** The song of the running round. */
  current: Track | null;
  playback: Playback | null;
  /** Songs already played since the app started (marked in the song lists). */
  played: ReadonlySet<string>;
  startMode: StartMode;
  error: string | null;
  /** Re-reads client id and login state (after changing settings). */
  refresh(): Promise<void>;
  login(): Promise<void>;
  logout(): Promise<void>;
  setSource(source: MusicSource | null): void;
  setStartMode(mode: StartMode): void;
  /**
   * Puts a random song from the pool at the front of the queue (null if the
   * pool is empty / no source). A random song already at the front is
   * swapped, so "another random song" doesn't pile up the queue.
   */
  queueRandom(): Track | null;
  /** Tap on a song: it moves to the front of the queue ("als Nächstes"). */
  playNext(track: Track): void;
  /** Swipe on a song: appended to the queue. false if it is already queued. */
  addToQueue(track: Track): boolean;
  removeFromQueue(uri: string): void;
  clearQueue(): void;
  /** Plays the first queued song; it becomes `current`. Throws if Spotify can't play. */
  playQueued(): Promise<Track>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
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
  const [upNext, setUpNextState] = useState<QueueItem[]>([]);
  const [current, setCurrent] = useState<Track | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [played, setPlayed] = useState<ReadonlySet<string>>(new Set());
  const [startMode, setStartModeState] = useState<StartMode>("random");
  const [error, setError] = useState<string | null>(null);
  const deviceRef = useRef<string | null>(null);
  const positionRef = useRef(0);
  const playbackRef = useRef<Playback | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Swipes can come quicker than re-renders — the ref always has the latest queue.
  const upNextRef = useRef<QueueItem[]>([]);
  const queued = upNext[0]?.track ?? null;

  const api = clientId && loggedIn ? new SpotifyApi(clientId) : null;

  const refresh = useCallback(async () => {
    setClientId(await loadSpotifyClientId());
    setLoggedIn(await isLoggedIn());
  }, []);

  useEffect(() => {
    refresh();
    loadStartMode().then(setStartModeState);
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [refresh]);

  function setUpNext(next: QueueItem[]) {
    upNextRef.current = next;
    setUpNextState(next);
  }

  function updatePlayback(next: Playback | null) {
    playbackRef.current = next;
    setPlayback(next);
  }

  async function login() {
    await loginToSpotify(clientId);
    setLoggedIn(true);
    setError(null);
  }

  async function logout() {
    await logoutFromSpotify();
    setLoggedIn(false);
    setSourceState(null);
    setUpNext([]);
  }

  function setSource(next: MusicSource | null) {
    setSourceState(next ? { ...next, tracks: shuffle(next.tracks) } : null);
    positionRef.current = 0;
    setPosition(0);
    // Random picks from the old pool go; hand-picked songs stay queued.
    setUpNext(upNextRef.current.filter((item) => !item.random));
  }

  function setStartMode(mode: StartMode) {
    setStartModeState(mode);
    saveStartMode(mode);
  }

  function queueRandom(): Track | null {
    if (!source) return null;
    const list = upNextRef.current;
    // Skip songs that were already played or are queued anyway.
    while (positionRef.current < source.tracks.length) {
      const track = source.tracks[positionRef.current++];
      if (played.has(track.uri) || list.some((item) => item.track.uri === track.uri)) continue;
      setPosition(positionRef.current);
      const rest = list[0]?.random ? list.slice(1) : list;
      setUpNext([{ track, random: true }, ...rest]);
      return track;
    }
    setPosition(positionRef.current);
    return null;
  }

  function playNext(track: Track) {
    setUpNext([{ track, random: false }, ...upNextRef.current.filter((item) => item.track.uri !== track.uri)]);
  }

  function addToQueue(track: Track): boolean {
    const list = upNextRef.current;
    if (list.some((item) => item.track.uri === track.uri)) return false;
    setUpNext([...list, { track, random: false }]);
    return true;
  }

  function removeFromQueue(uri: string) {
    setUpNext(upNextRef.current.filter((item) => item.track.uri !== uri));
  }

  function clearQueue() {
    setUpNext([]);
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

  /**
   * Spotify needs a moment to act on a command, so our own guess of the
   * position drifts a bit. Shortly after each command, ask once where the
   * song really is.
   */
  function scheduleSync() {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(async () => {
      const current = playbackRef.current;
      if (!api || !current) return;
      try {
        const state = await api.playbackState();
        if (state) updatePlayback({ ...current, positionMs: state.positionMs, at: Date.now(), playing: state.isPlaying });
      } catch {
        // Only a correction — the local estimate is good enough.
      }
    }, 900);
  }

  async function playQueued(): Promise<Track> {
    const track = upNextRef.current[0]?.track;
    if (!track) throw new Error("Kein Song ausgewählt");
    const positionMs = startMode === "random" ? randomStart(track.durationMs) : 0;
    try {
      await withDevice((spotify, id) => spotify.play(id, track.uri, positionMs));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e; // the song stays queued, the host can try again
    }
    setCurrent(track);
    setUpNext(upNextRef.current.filter((item) => item.track.uri !== track.uri));
    setPlayed((prev) => new Set(prev).add(track.uri));
    setError(null);
    updatePlayback({ positionMs, at: Date.now(), playing: true, durationMs: track.durationMs });
    scheduleSync();
    return track;
  }

  // Pause/resume also happen automatically on buzz/judge — failures shouldn't
  // interrupt the game, they just show up as a hint.
  async function pause() {
    const pb = playbackRef.current;
    if (pb?.playing) updatePlayback({ ...pb, positionMs: positionAt(pb), at: Date.now(), playing: false });
    try {
      await withDevice((spotify, id) => spotify.pause(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function resume() {
    const pb = playbackRef.current;
    if (pb && !pb.playing) updatePlayback({ ...pb, at: Date.now(), playing: true });
    try {
      await withDevice((spotify, id) => spotify.resume(id));
      scheduleSync();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function seek(positionMs: number) {
    const pb = playbackRef.current;
    if (pb) updatePlayback({ ...pb, positionMs: Math.min(Math.max(0, positionMs), pb.durationMs), at: Date.now() });
    try {
      await withDevice((spotify, id) => spotify.seek(id, positionMs));
      scheduleSync();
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
        upNext: upNext.map((item) => item.track),
        queued,
        nextIsRandom: upNext[0]?.random ?? false,
        current,
        playback,
        played,
        startMode,
        error,
        refresh,
        login,
        logout,
        setSource,
        setStartMode,
        queueRandom,
        playNext,
        addToQueue,
        removeFromQueue,
        clearQueue,
        playQueued,
        pause,
        resume,
        seek,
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
