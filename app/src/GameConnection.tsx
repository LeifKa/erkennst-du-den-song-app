import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { io, Socket } from "socket.io-client";
import type { AckReply, JoinPayload, LobbyClosedEvent, LobbyState } from "./types";

// Owns the one Socket.IO connection of the app and the lobby membership.
// Lives in a React Context above the navigator, so the connection survives
// screen changes — a socket owned by a screen would die with that screen.

export type ConnectionState = "idle" | "connecting" | "connected" | "disconnected" | "error";

interface GameConnection {
  socket: Socket | null;
  state: ConnectionState;
  lobby: LobbyState | null;
  /** Why the last lobby ended without us leaving it; null otherwise. */
  closedReason: string | null;
  /** Connects to `url` (if not already) and joins lobby `code`. Throws with a user-facing message. */
  join(url: string, code: string, name: string): Promise<void>;
  leave(): void;
}

const Context = createContext<GameConnection | null>(null);

export function useGameConnection(): GameConnection {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useGameConnection must be used inside <GameConnectionProvider>");
  return ctx;
}

export function GameConnectionProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [state, setState] = useState<ConnectionState>("idle");
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);
  // Remembered so we can re-join after an automatic reconnect: the server
  // drops us from the lobby on disconnect, and we come back with a new socket id.
  const membershipRef = useRef<JoinPayload | null>(null);

  useEffect(() => () => void socket?.disconnect(), [socket]);

  function openSocket(url: string): Socket {
    const s = io(url, { transports: ["websocket"], reconnectionAttempts: 3, timeout: 5000 });
    s.on("connect", () => {
      setState("connected");
      const membership = membershipRef.current;
      if (membership) {
        s.emit("lobby:join", membership, (reply: AckReply<LobbyState>) => {
          if (reply.ok) setLobby(reply.data);
          else endLobby(reply.error);
        });
      }
    });
    s.on("disconnect", () => setState("disconnected"));
    s.on("connect_error", () => setState("error"));
    s.io.on("reconnect_failed", () => endLobby("Verbindung zum Server verloren"));
    s.on("lobby:state", (next: LobbyState) => setLobby(next));
    s.on("lobby:closed", (_event: LobbyClosedEvent) => endLobby("Der Host hat die Lobby geschlossen"));
    return s;
  }

  function endLobby(reason: string | null) {
    membershipRef.current = null;
    setLobby(null);
    setClosedReason(reason);
  }

  async function join(url: string, code: string, name: string): Promise<void> {
    setClosedReason(null);
    let s = socket;
    if (!s || urlRef.current !== url) {
      s?.disconnect();
      setState("connecting");
      s = openSocket(url);
      urlRef.current = url;
      setSocket(s);
    }

    try {
      await waitForConnect(s);
    } catch {
      s.disconnect();
      setSocket(null);
      urlRef.current = null;
      setState("error");
      throw new Error(`Server nicht erreichbar (${url})`);
    }

    const payload: JoinPayload = { code, name };
    let reply: AckReply<LobbyState>;
    try {
      reply = await s.timeout(5000).emitWithAck("lobby:join", payload);
    } catch {
      throw new Error("Server antwortet nicht");
    }
    if (!reply.ok) throw new Error(reply.error);
    membershipRef.current = payload;
    setLobby(reply.data);
  }

  function leave() {
    socket?.emit("lobby:leave");
    endLobby(null);
  }

  return (
    <Context.Provider value={{ socket, state, lobby, closedReason, join, leave }}>
      {children}
    </Context.Provider>
  );
}

function waitForConnect(s: Socket): Promise<void> {
  if (s.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      s.off("connect_error", onError);
      resolve();
    };
    const onError = (err: Error) => {
      s.off("connect", onConnect);
      reject(err);
    };
    s.once("connect", onConnect);
    s.once("connect_error", onError);
  });
}
