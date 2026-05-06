import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

export type ConnectionState = "idle" | "connecting" | "connected" | "disconnected" | "error";

export interface SocketHandle {
  socket: Socket | null;
  socketId: string | null;
  state: ConnectionState;
  lastError: string | null;
}

export function useSocket(url: string | null, enabled: boolean): SocketHandle {
  const [socketId, setSocketId] = useState<string | null>(null);
  const [state, setState] = useState<ConnectionState>("idle");
  const [lastError, setLastError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!enabled || !url) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocketId(null);
      setState("idle");
      setLastError(null);
      return;
    }

    setState("connecting");
    setLastError(null);
    const socket = io(url, {
      transports: ["websocket"],
      reconnectionAttempts: 3,
      timeout: 5000,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setSocketId(socket.id ?? null);
      setState("connected");
      setLastError(null);
    });
    socket.on("disconnect", () => {
      setSocketId(null);
      setState("disconnected");
    });
    socket.on("connect_error", (err) => {
      setState("error");
      setLastError(err.message);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [url, enabled]);

  return { socket: socketRef.current, socketId, state, lastError };
}
