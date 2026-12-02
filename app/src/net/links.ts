import { DEFAULT_PORT } from "../engine/protocol";

// Join links.
//
// The host's QR code shows a plain web link:
//   http://192.168.0.5:3000/join?code=ABCD
// Why http and not the app scheme: every phone can open it. Without the app
// (or on an iPhone) the browser shows the buzzer page that the host phone
// serves itself (net/buzzerPage.ts). With the app, the in-app scanner reads
// the same link, and the web page offers an "open in the app" button.
//
// The app scheme link (registered in app.json) still exists for that button:
//   erkennstdudensong://join?host=192.168.0.5&port=3000&code=ABCD
// The older form lobby://<ip>:<port>/<code> is accepted as well.

export const APP_SCHEME = "erkennstdudensong";

/** Path of the browser buzzer page on the game server. */
export const WEB_JOIN_PATH = "/join";

/** Always the newest Android APK (GitHub release, see .github/workflows/android-release.yml). */
export const APP_DOWNLOAD_URL =
  "https://github.com/LeifKa/erkennst-du-den-song-app/releases/latest/download/erkennst-du-den-song.apk";

export interface JoinTarget {
  host: string;
  port: number;
  code: string;
}

/** Link for the QR code: opens the browser buzzer, the in-app scanner understands it too. */
export function buildWebJoinLink({ host, port, code }: JoinTarget): string {
  return `http://${host}:${port}${WEB_JOIN_PATH}?code=${encodeURIComponent(code)}`;
}

/** Link that opens the app straight into the join screen. */
export function buildJoinLink({ host, port, code }: JoinTarget): string {
  return `${APP_SCHEME}://join?host=${encodeURIComponent(host)}&port=${port}&code=${encodeURIComponent(code)}`;
}

export function parseJoinLink(url: string): JoinTarget | null {
  const app = url.match(new RegExp(`^${APP_SCHEME}://join\\?(.*)$`, "i"));
  if (app) {
    const params = parseQuery(app[1]);
    return valid(params.host, Number(params.port || DEFAULT_PORT), params.code);
  }
  const web = url.match(/^https?:\/\/([^/:?#]+)(?::(\d+))?\/join\/?\?([^#]*)/i);
  if (web) return valid(web[1], Number(web[2] || 80), parseQuery(web[3]).code);
  const lobby = url.match(/^lobby:\/\/([^/:]+)(?::(\d+))?\/([A-Za-z0-9]{4})\/?$/);
  if (lobby) return valid(lobby[1], Number(lobby[2] || DEFAULT_PORT), lobby[3]);
  return null;
}

function parseQuery(query: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const pair of query.split("&")) {
    const [k, v = ""] = pair.split("=");
    try {
      params[decodeURIComponent(k)] = decodeURIComponent(v);
    } catch {
      // malformed %-escape: ignore this pair
    }
  }
  return params;
}

function valid(host: string | undefined, port: number, code: string | undefined): JoinTarget | null {
  if (!host || !code || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return { host, port, code: code.toUpperCase() };
}
