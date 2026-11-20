import type { AckData, ClientMessage, ServerMessage } from "../engine/protocol";

// Client side of the protocol: one WebSocket, request/ack on top of it, and
// automatic reconnects. React Native ships a browser-compatible WebSocket,
// so no library is needed — the same code talks to the Node dev server and
// to the server embedded in a host phone.

export type ClientStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface GameClientHandlers {
  onMessage(msg: ServerMessage): void;
  onStatus(status: ClientStatus): void;
  /** Called after an automatic reconnect — the server forgot this connection, so re-join. */
  onReconnected(): void;
  /** Gave up reconnecting. */
  onLost(): void;
}

const REQUEST_TIMEOUT_MS = 5000;
const CONNECT_TIMEOUT_MS = 5000;
const RECONNECT_DELAYS_MS = [300, 1000, 2000, 3000, 5000, 5000, 5000];

type Pending = { resolve(data: unknown): void; reject(err: Error): void; timer: ReturnType<typeof setTimeout> };

export class GameClient {
  private ws: WebSocket | null = null;
  private rid = 0;
  private readonly pending = new Map<number, Pending>();
  private attempt = 0;
  private closedByUs = false;
  private everOpened = false;

  constructor(
    readonly url: string,
    private readonly handlers: GameClientHandlers,
  ) {}

  /** Resolves once connected; rejects if the first connection fails. */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.open(resolve, reject);
    });
  }

  close(): void {
    this.closedByUs = true;
    this.ws?.close();
    this.ws = null;
    this.failPending("Verbindung geschlossen");
    this.handlers.onStatus("closed");
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** Sends a request and resolves with the ack data; rejects with the server's error text. */
  request<T extends ClientMessage["t"]>(
    msg: Extract<ClientMessage, { t: T }>,
  ): Promise<T extends keyof AckData ? AckData[T] : null> {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) {
        reject(new Error("Keine Verbindung zum Server"));
        return;
      }
      const rid = ++this.rid;
      const timer = setTimeout(() => {
        this.pending.delete(rid);
        reject(new Error("Server antwortet nicht"));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(rid, { resolve: resolve as (d: unknown) => void, reject, timer });
      this.ws.send(JSON.stringify({ ...msg, rid }));
    });
  }

  private open(onFirstOpen?: () => void, onFirstFail?: (e: Error) => void): void {
    this.handlers.onStatus(this.everOpened ? "reconnecting" : "connecting");
    const ws = new WebSocket(this.url);
    this.ws = ws;
    let opened = false;
    // Why the first connect failed, for the error text: the platform's message
    // (on Android the OkHttp exception, e.g. "Connection refused") or our timeout.
    let failReason: string | null = null;
    const connectTimer = setTimeout(() => {
      failReason = `Timeout nach ${CONNECT_TIMEOUT_MS / 1000} s`;
      ws.close();
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      clearTimeout(connectTimer);
      opened = true;
      this.attempt = 0;
      const reconnect = this.everOpened;
      this.everOpened = true;
      this.handlers.onStatus("open");
      if (reconnect) this.handlers.onReconnected();
      onFirstOpen?.();
    };

    ws.onmessage = (e) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.t === "ack") {
        const p = this.pending.get(msg.rid);
        if (!p) return;
        this.pending.delete(msg.rid);
        clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg.data);
        else p.reject(new Error(msg.error));
        return;
      }
      this.handlers.onMessage(msg);
    };

    ws.onclose = (e) => {
      clearTimeout(connectTimer);
      if (this.ws !== ws || this.closedByUs) return;
      this.failPending("Verbindung unterbrochen");
      if (!this.everOpened && !opened) {
        this.ws = null;
        this.handlers.onStatus("closed");
        const reason = failReason ?? (e?.code && e.code !== 1006 ? `Code ${e.code} ${e.reason ?? ""}`.trim() : null);
        onFirstFail?.(new Error(`Server nicht erreichbar (${this.url})${reason ? `: ${reason}` : ""}`));
        return;
      }
      this.scheduleReconnect();
    };
    // onerror is always followed by onclose — handled there; only remember why.
    ws.onerror = (e) => {
      const message = (e as { message?: string } | undefined)?.message;
      if (message && !failReason) failReason = message;
    };
  }

  private scheduleReconnect(): void {
    if (this.attempt >= RECONNECT_DELAYS_MS.length) {
      this.ws = null;
      this.handlers.onStatus("closed");
      this.handlers.onLost();
      return;
    }
    this.handlers.onStatus("reconnecting");
    const delay = RECONNECT_DELAYS_MS[this.attempt++];
    setTimeout(() => {
      if (!this.closedByUs) this.open();
    }, delay);
  }

  private failPending(reason: string): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    this.pending.clear();
  }
}

/** "192.168.0.5", "192.168.0.5:3000", "http://…" or "ws://…" -> ws://host:port */
export function toWsUrl(address: string, defaultPort: number): string {
  let a = address.trim().replace(/^(https?|wss?):\/\//i, "").replace(/\/.*$/, "");
  if (!/:\d+$/.test(a)) a = `${a}:${defaultPort}`;
  return `ws://${a}`;
}
