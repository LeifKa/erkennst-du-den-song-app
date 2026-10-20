import * as Crypto from "expo-crypto";
import * as Network from "expo-network";
import { GameServer } from "../engine/game";
import { DEFAULT_PORT, SERVICE_TYPE } from "../engine/protocol";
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

export async function startEmbeddedServer(): Promise<RunningServer> {
  if (running) return running;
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
        .catch((e) => console.warn("mDNS publish failed", e));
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
    httpBody: "Erkennst du den Song — Spielserver. Tritt mit der App bei!",
  });

  const server = TcpSockets.createServer({ noDelay: true }, (socket) => handleSocket(socket as unknown as RawSocket));

  // Preferred port first; if something else on the phone holds it, let the OS pick one.
  port = await new Promise<number>((resolve, reject) => {
    const tryListen = (p: number) => {
      const onError = (err: Error) => {
        server.off("listening", onListening);
        if (p !== 0) tryListen(0);
        else reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve(server.address()?.port ?? p);
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen({ port: p, host: "0.0.0.0", reuseAddress: true });
    };
    tryListen(DEFAULT_PORT);
  });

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
