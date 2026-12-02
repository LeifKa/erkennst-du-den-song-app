import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_PORT, type ClientMessage, type LobbyState, type ServerMessage } from "./engine/protocol";
import { runningVersion } from "./appVersion";
import { embeddedServerDiagnostics, startEmbeddedServer, stopEmbeddedServer } from "./host/HostServer";
import { recordSession } from "./history";
import { canHostOnDevice } from "./native";
import { GameClient, toWsUrl, type ClientStatus } from "./net/GameClient";
import { loadClientId, loadServerAddress } from "./storage";

// Owns the app's one server connection and the lobby membership, as host or
// player. Lives in a React Context above the navigator, so the connection
// survives screen changes — a socket owned by a screen would die with it.

export type Role = "host" | "player";

export interface HostInfo {
  /** Address players use to reach the server (QR code); null if unknown. */
  ip: string | null;
  port: number;
  /** true: server runs inside this app. false: PC dev server. */
  embedded: boolean;
}

interface GameConnection {
  status: ClientStatus | "idle";
  lobby: LobbyState | null;
  role: Role | null;
  myId: string;
  hostInfo: HostInfo | null;
  /** Why the last lobby ended without us leaving it; null otherwise. */
  closedReason: string | null;
  /** Starts hosting: embedded server if available, else the dev server from settings. */
  host(): Promise<void>;
  /** Joins lobby `code` on the server at `address` ("ip:port"). Throws with a user-facing message. */
  join(address: string, code: string, name: string): Promise<void>;
  leave(): void;
  /** Sends a request; throws with the server's error text. */
  request<T extends ClientMessage["t"]>(msg: Extract<ClientMessage, { t: T }>): Promise<unknown>;
  /** Listen to one-off events ("buzzed", "result"). Returns the unsubscribe function. */
  subscribe(listener: (msg: ServerMessage) => void): () => void;
}

const Context = createContext<GameConnection | null>(null);

export function useGameConnection(): GameConnection {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useGameConnection must be used inside <GameConnectionProvider>");
  return ctx;
}

/** Subscribes `handler` to game events for the lifetime of the calling component. */
export function useGameEvents(handler: (msg: ServerMessage) => void): void {
  const { subscribe } = useGameConnection();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((msg) => ref.current(msg)), [subscribe]);
}

/** First WiFi/LAN address the dev server reports at /info; null if it can't be asked. */
async function devServerLanIp(wsUrl: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${wsUrl.replace("ws://", "http://")}/info`, { signal: controller.signal });
    const info = (await res.json()) as { ips?: string[] };
    return info.ips?.[0] ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface Membership {
  code: string;
  name: string;
}

export function GameConnectionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<GameConnection["status"]>("idle");
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [myId, setMyId] = useState("");
  const [hostInfo, setHostInfo] = useState<HostInfo | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);

  const clientRef = useRef<GameClient | null>(null);
  // Remembered so we can re-join after an automatic reconnect: the server
  // only knows connections, and a reconnect is a new one.
  const membershipRef = useRef<Membership | null>(null);
  const lobbyRef = useRef<LobbyState | null>(null);
  const roleRef = useRef<Role | null>(null);
  const listenersRef = useRef(new Set<(msg: ServerMessage) => void>());
  const myIdRef = useRef(""); // for callbacks created before the id loaded

  useEffect(() => {
    loadClientId().then((id) => {
      myIdRef.current = id;
      setMyId(id);
    });
  }, []);

  // A finished game goes into the local session history right away.
  useEffect(() => {
    if (lobby?.phase === "finished" && roleRef.current) recordSession(lobby, roleRef.current, myIdRef.current);
  }, [lobby?.phase, lobby?.gameId]);

  function setLobbyState(next: LobbyState | null) {
    lobbyRef.current = next;
    setLobby(next);
  }

  function newClient(url: string): GameClient {
    const client = new GameClient(url, {
      onStatus: setStatus,
      onMessage(msg) {
        if (msg.t === "state") setLobbyState(msg.state);
        else if (msg.t === "closed") {
          endLobby(msg.reason === "kicked" ? "Der Host hat dich aus der Lobby entfernt" : "Der Host hat die Lobby geschlossen");
        } else for (const l of listenersRef.current) l(msg);
      },
      onReconnected() {
        const m = membershipRef.current;
        if (!m) return;
        loadClientId().then((clientId) =>
          client
            .request({ t: "lobby:join", code: m.code, name: m.name, clientId })
            .then((state) => setLobbyState(state))
            .catch((e: Error) => endLobby(e.message)),
        );
      },
      onLost() {
        endLobby("Verbindung zum Server verloren");
      },
    });
    return client;
  }

  /** Resets everything; `reason` is shown on the start screen. */
  function endLobby(reason: string | null) {
    const last = lobbyRef.current;
    if (last && last.phase === "playing" && roleRef.current) recordSession(last, roleRef.current, myIdRef.current);
    membershipRef.current = null;
    clientRef.current?.close();
    clientRef.current = null;
    if (roleRef.current === "host") stopEmbeddedServer();
    roleRef.current = null;
    setRole(null);
    setHostInfo(null);
    setLobbyState(null);
    setStatus("idle");
    setClosedReason(reason);
  }

  async function connect(url: string): Promise<GameClient> {
    clientRef.current?.close();
    const client = newClient(url);
    clientRef.current = client;
    await client.connect();
    return client;
  }

  async function host(): Promise<void> {
    setClosedReason(null);
    const clientId = await loadClientId();
    let url: string;
    let info: HostInfo;
    if (canHostOnDevice) {
      const server = await startEmbeddedServer();
      url = `ws://127.0.0.1:${server.port}`;
      info = { ip: server.ip, port: server.port, embedded: true };
    } else {
      const address = await loadServerAddress();
      if (!address) {
        throw new Error(
          "Hosten auf dem Handy braucht den Development Build. In Expo Go: Dev-Server-Adresse in den Einstellungen eintragen.",
        );
      }
      url = toWsUrl(address, DEFAULT_PORT);
      const [ip, port] = url.replace("ws://", "").split(":");
      // "localhost" (browser on the PC) is useless in the QR code for a phone —
      // ask the dev server for its WiFi address.
      info = { ip: (await devServerLanIp(url)) ?? ip, port: Number(port), embedded: false };
    }

    try {
      const client = await connect(url);
      // Role first: the lobby state arrives before the ack and decides which screens show.
      roleRef.current = "host";
      setRole("host");
      const { code } = await client.request({ t: "lobby:create", clientId });
      membershipRef.current = { code, name: "" };
      setHostInfo(info);
    } catch (e) {
      endLobby(null);
      if (info.embedded) {
        stopEmbeddedServer(); // endLobby only does this once the role is set
        // Show what the server saw, so a failure on the phone can be diagnosed without adb.
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(
          `${message}\n\nVersion: ${runningVersion()}\nServer-Protokoll:\n${embeddedServerDiagnostics() || "(leer)"}`,
        );
      }
      throw e;
    }
  }

  async function join(address: string, code: string, name: string): Promise<void> {
    setClosedReason(null);
    const clientId = await loadClientId();
    const url = toWsUrl(address, DEFAULT_PORT);
    try {
      const client = await connect(url).catch((e: Error) => {
        throw new Error(
          `${e.message}\n\nSeid ihr im selben WLAN wie der Host (kein Gast-WLAN, mobile Daten und VPN aus)? ` +
            `Test: ${url.replace("ws://", "http://")} im Handy-Browser öffnen. ` +
            "Lädt auch das nicht, trennt der Router die Geräte voneinander oder die App beim Host ist nicht offen.",
        );
      });
      roleRef.current = "player";
      const state = await client.request({ t: "lobby:join", code, name, clientId });
      membershipRef.current = { code: state.code, name };
      setRole("player");
      setLobbyState(state);
    } catch (e) {
      endLobby(null);
      throw e;
    }
  }

  function leave() {
    clientRef.current?.send({ t: "lobby:leave" });
    endLobby(null);
  }

  async function request<T extends ClientMessage["t"]>(msg: Extract<ClientMessage, { t: T }>): Promise<unknown> {
    const client = clientRef.current;
    if (!client) throw new Error("Keine Verbindung zum Server");
    return client.request<T>(msg);
  }

  const subscribe = useRef((listener: (msg: ServerMessage) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }).current;

  return (
    <Context.Provider
      value={{ status, lobby, role, myId, hostInfo, closedReason, host, join, leave, request, subscribe }}
    >
      {children}
    </Context.Provider>
  );
}
