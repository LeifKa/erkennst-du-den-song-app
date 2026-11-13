import { getAccessToken } from "./auth";

// Thin Spotify Web API wrapper — just the calls this game needs.
//
// Playback works via Spotify Connect: we don't stream audio ourselves (the
// Web Playback SDK only runs in browsers), we remote-control the Spotify app
// on the host phone, which plays through the Bluetooth speaker.
//
// Developer-mode restrictions since Feb 2026 shape this file:
// - playlist contents (/playlists/{id}/items, formerly /tracks) only for
//   playlists the user owns or collaborates on,
// - search returns at most 10 results per page,
// - no batch endpoints, no popularity field.

const API = "https://api.spotify.com/v1";

export interface Track {
  uri: string;
  title: string;
  artist: string;
  coverUrl: string | null;
  durationMs: number;
}

export interface Playlist {
  id: string;
  name: string;
  imageUrl: string | null;
  trackCount: number;
  /** Contents readable (own or collaborative playlist). */
  readable: boolean;
}

export interface Device {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

export class NoDeviceError extends Error {
  constructor() {
    super("Kein Spotify-Gerät gefunden. Öffne kurz die Spotify-App auf diesem Handy.");
  }
}

export class SpotifyApi {
  constructor(private readonly clientId: string) {}

  private async call<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const token = await getAccessToken(this.clientId, retried);
    if (!token) throw new Error("Nicht bei Spotify angemeldet");
    const res = await fetch(path.startsWith("http") ? path : API + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !retried) return this.call(method, path, body, true);
    if (res.status === 204 || res.status === 202) return undefined as T;
    const text = await res.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined; // e.g. an HTML error page
    }
    if (!res.ok) {
      const reason: string | undefined = json?.error?.reason;
      if (res.status === 404 && reason === "NO_ACTIVE_DEVICE") throw new NoDeviceError();
      if (res.status === 403 && reason === "PREMIUM_REQUIRED") throw new Error("Wiedergabe braucht Spotify Premium");
      throw new Error(json?.error?.message ?? `Spotify-Fehler ${res.status}`);
    }
    return json as T;
  }

  async me(): Promise<{ id: string; displayName: string }> {
    const me = await this.call<any>("GET", "/me");
    return { id: me.id, displayName: me.display_name ?? me.id };
  }

  async myPlaylists(): Promise<Playlist[]> {
    const me = await this.me();
    const playlists: Playlist[] = [];
    let url: string | null = "/me/playlists?limit=50";
    while (url && playlists.length < 300) {
      const page: any = await this.call("GET", url);
      for (const p of page.items ?? []) {
        if (!p) continue;
        playlists.push({
          id: p.id,
          name: p.name,
          imageUrl: p.images?.[0]?.url ?? null,
          trackCount: p.items?.total ?? p.tracks?.total ?? 0,
          readable: p.owner?.id === me.id || p.collaborative === true,
        });
      }
      url = page.next;
    }
    return playlists;
  }

  async playlistTracks(playlistId: string): Promise<Track[]> {
    return this.collect(`/playlists/${playlistId}/items?limit=50&additional_types=track`, 500);
  }

  async likedTracks(): Promise<Track[]> {
    return this.collect("/me/tracks?limit=50", 500);
  }

  /** Spotify search with filters like `year:1980-1989 genre:pop`. 10 per page, so several pages. */
  async searchTracks(query: string, max = 60): Promise<Track[]> {
    const tracks: Track[] = [];
    for (let offset = 0; offset < max; offset += 10) {
      const res: any = await this.call(
        "GET",
        `/search?type=track&limit=10&offset=${offset}&q=${encodeURIComponent(query)}`,
      );
      const items = res.tracks?.items ?? [];
      for (const t of items) {
        const track = toTrack(t);
        if (track) tracks.push(track);
      }
      if (items.length < 10) break;
    }
    return tracks;
  }

  /** Pages through a paging object of {item|track} entries. */
  private async collect(firstUrl: string, max: number): Promise<Track[]> {
    const tracks: Track[] = [];
    let url: string | null = firstUrl;
    while (url && tracks.length < max) {
      const page: any = await this.call("GET", url);
      for (const entry of page.items ?? []) {
        const track = toTrack(entry?.item ?? entry?.track);
        if (track) tracks.push(track);
      }
      url = page.next;
    }
    return tracks;
  }

  async devices(): Promise<Device[]> {
    const res = await this.call<any>("GET", "/me/player/devices");
    return (res?.devices ?? [])
      .filter((d: any) => d.id && !d.is_restricted)
      .map((d: any) => ({ id: d.id, name: d.name, type: d.type, isActive: d.is_active }));
  }

  async play(deviceId: string, uri: string, positionMs: number): Promise<void> {
    await this.call("PUT", `/me/player/play?device_id=${deviceId}`, { uris: [uri], position_ms: positionMs });
  }

  async pause(deviceId: string): Promise<void> {
    await this.call("PUT", `/me/player/pause?device_id=${deviceId}`);
  }

  async resume(deviceId: string): Promise<void> {
    await this.call("PUT", `/me/player/play?device_id=${deviceId}`);
  }

  async seek(deviceId: string, positionMs: number): Promise<void> {
    await this.call("PUT", `/me/player/seek?device_id=${deviceId}&position_ms=${Math.max(0, Math.round(positionMs))}`);
  }

  /** What Spotify is playing right now (null if nothing). */
  async playbackState(): Promise<{ uri: string | null; positionMs: number; isPlaying: boolean } | null> {
    const res = await this.call<any>("GET", "/me/player");
    if (!res) return null;
    return { uri: res.item?.uri ?? null, positionMs: res.progress_ms ?? 0, isPlaying: !!res.is_playing };
  }
}

function toTrack(t: any): Track | null {
  if (!t || t.type !== "track" || t.is_local || !t.uri || t.is_playable === false) return null;
  return {
    uri: t.uri,
    title: t.name,
    artist: (t.artists ?? []).map((a: any) => a.name).join(", "),
    coverUrl: t.album?.images?.[0]?.url ?? null,
    durationMs: t.duration_ms ?? 0,
  };
}
