import { DEFAULT_PORT } from "./engine/protocol";

// Join links, as shown in the host's QR code:
//   erkennstdudensong://join?host=192.168.0.5&port=3000&code=ABCD
// The app's URL scheme is registered in app.json, so scanning the QR code
// with the normal phone camera opens the app straight into the join screen.
// The older documented form lobby://<ip>:<port>/<code> is accepted as well.

export const APP_SCHEME = "erkennstdudensong";

export interface JoinTarget {
  host: string;
  port: number;
  code: string;
}

export function buildJoinLink({ host, port, code }: JoinTarget): string {
  return `${APP_SCHEME}://join?host=${encodeURIComponent(host)}&port=${port}&code=${encodeURIComponent(code)}`;
}

export function parseJoinLink(url: string): JoinTarget | null {
  const app = url.match(new RegExp(`^${APP_SCHEME}://join\\?(.*)$`, "i"));
  if (app) {
    const params: Record<string, string> = {};
    for (const pair of app[1].split("&")) {
      const [k, v = ""] = pair.split("=");
      params[decodeURIComponent(k)] = decodeURIComponent(v);
    }
    return valid(params.host, Number(params.port || DEFAULT_PORT), params.code);
  }
  const lobby = url.match(/^lobby:\/\/([^/:]+)(?::(\d+))?\/([A-Za-z0-9]{4})\/?$/);
  if (lobby) return valid(lobby[1], Number(lobby[2] || DEFAULT_PORT), lobby[3]);
  return null;
}

function valid(host: string | undefined, port: number, code: string | undefined): JoinTarget | null {
  if (!host || !code || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return { host, port, code: code.toUpperCase() };
}
