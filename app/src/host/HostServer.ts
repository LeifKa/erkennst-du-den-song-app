import * as Crypto from "expo-crypto";
import * as Network from "expo-network";
import { GameServer } from "../engine/game";
import { DEFAULT_PORT, SERVICE_TYPE } from "../engine/protocol";
import { BUZZER_PAGE_HTML } from "../net/buzzerPage";
import { WEB_JOIN_PATH } from "../net/links";
import { createWsServer, type RawSocket, type WsConnection } from "../net/wsServer";
import { canDiscover, loadTcpSockets, loadZeroconf } from "../native";

// The game server embedded in the host's app (roadmap phase 4): a TCP server
// from react-native-tcp-socket, our minimal WebSocket layer on top, and the
// shared GameServer engine. Players connect straight to this phone's WiFi IP.
// The host's own UI connects to it via 127.0.0.1 like any other client.

export interface RunningServer {
  port: number;
  /** WiFi IP of this phone, for the QR code. Null if not on WiFi. */
  ip: string | null;
  stop(): void;
}

let running: RunningServer | null = null;

// Trace of the last server start (listen, accepted connections, handshake,
// errors). Shown with the error when the host's own connection fails, because
// without adb there is no other way to see what happened on the phone.
const diagnostics: string[] = [];
let diagStart = 0;

function diag(line: string): void {
  diagnostics.push(`${((Date.now() - diagStart) / 1000).toFixed(2)}s ${line}`);
  if (diagnostics.length > 30) diagnostics.shift();
}

export function embeddedServerDiagnostics(): string {
  return diagnostics.join("\n");
}

export async function startEmbeddedServer(): Promise<RunningServer> {
  if (running) return running;
  diagnostics.length = 0;
  diagStart = Date.now();
  diag("Server startet");
  const TcpSockets = loadTcpSockets();
  const zeroconf = canDiscover ? new (loadZeroconf())() : null;
  const conns = new Map<string, WsConnection>();
  const published = new Map<string, string>(); // lobby code -> published service name
  let port = DEFAULT_PORT;

  const game = new GameServer({
    send(connId, msg) {
      conns.get(connId)?.send(JSON.stringify(msg));
    },
    drop(connId) {
      conns.get(connId)?.close();
    },
    log: __DEV__ ? (line) => console.log(`[host] ${line}`) : undefined,
    onLobbyOpened(code) {
      zeroconf
        ?.publishService({
          type: SERVICE_TYPE,
          protocol: "tcp",
          name: `Erkennst du den Song ${code}`,
          port,
          txt: { code },
        })
        .then((service) => published.set(code, service.name))
        .catch((e) => {
          diag(`mDNS-Anmeldung fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
          console.warn("mDNS publish failed", e);
        });
    },
    onLobbyClosed(code) {
      const name = published.get(code);
      published.delete(code);
      if (name) zeroconf?.unpublishService(name).catch(() => {});
    },
  });

  const handleSocket = createWsServer({
    sha1Base64: (input) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA1, input, {
        encoding: Crypto.CryptoEncoding.BASE64,
      }),
    onOpen(conn) {
      conns.set(conn.id, conn);
      game.connect(conn.id);
    },
    onMessage(conn, text) {
      game.message(conn.id, text);
    },
    onClose(conn) {
      conns.delete(conn.id);
      game.disconnect(conn.id);
    },
    // Browser buzzer for players without the app (iPhones too): the QR code points here.
    http(path) {
      const route = path.split("?")[0];
      if (route === WEB_JOIN_PATH || route === "/") return { type: "text/html; charset=utf-8", body: BUZZER_PAGE_HTML };
      return null;
    },
    debug: diag,
  });

  const server = TcpSockets.createServer({ noDelay: true }, (socket) => {
    try {
      handleSocket(socket as unknown as RawSocket);
    } catch (e) {
      diag(`Fehler bei neuer Verbindung: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  // Preferred port first; if something else on the phone holds it, let the OS pick one.
  port = await new Promise<number>((resolve, reject) => {
    const tryListen = (p: number) => {
      const onError = (err: Error) => {
        server.off("listening", onListening);
        diag(`listen(${p}) fehlgeschlagen: ${err?.message ?? err}`);
        if (p !== 0) tryListen(0);
        else reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        const addr = server.address();
        diag(`lauscht auf ${addr?.address ?? "?"}:${addr?.port ?? "?"}`);
        resolve(addr?.port ?? p);
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen({ port: p, host: "0.0.0.0", reuseAddress: true });
    };
    tryListen(DEFAULT_PORT);
  });
  server.on("error", (err: Error) => diag(`Server-Fehler: ${err?.message ?? err}`));

  let ip: string | null = null;
  try {
    const addr = await Network.getIpAddressAsync();
    ip = addr && addr !== "0.0.0.0" ? addr : null;
  } catch {
    ip = null;
  }

  running = {
    port,
    ip,
    stop() {
      game.shutdown();
      for (const conn of conns.values()) conn.close();
      server.close();
      if (zeroconf) {
        for (const name of published.values()) zeroconf.unpublishService(name).catch(() => {});
        zeroconf.removeDeviceListeners();
      }
      running = null;
    },
  };
  return running;
}

export function stopEmbeddedServer(): void {
  running?.stop();
}
