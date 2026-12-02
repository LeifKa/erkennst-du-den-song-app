import { Buffer } from "buffer";

// Minimal WebSocket server (RFC 6455) on top of a raw TCP socket.
//
// Why hand-rolled: on the host phone there is no Node.js, so neither
// Socket.IO nor the `ws` library can run there. What React Native *can* do
// (via react-native-tcp-socket) is accept TCP connections. WebSocket is a
// small protocol on top of TCP: one HTTP "Upgrade" handshake, then
// length-prefixed frames. That fits in this file, and every phone and
// browser already ships a WebSocket *client*.
//
// Deliberately transport-agnostic: anything with on("data"|"close"|"error"),
// write() and destroy() works — react-native-tcp-socket on the phone, and
// Node's `net` module in the tests (server/test/wsServer.test.ts).

/**
 * A Buffer view of buf[start, end) — use this, never `buf.subarray()`.
 *
 * Why: on the phone `Buffer` is the npm `buffer` polyfill, which overrides
 * slice() but not subarray(). Under Hermes, subarray() then returns a plain
 * Uint8Array, whose toString("latin1") prints "71,69,84,…" and which has no
 * readUInt16BE. In Node (tests) Buffer is native, so the bug never shows there.
 */
function view(buf: Buffer, start: number, end = buf.length): Buffer {
  return Buffer.from(buf.buffer, buf.byteOffset + start, Math.max(0, Math.min(end, buf.length) - start));
}

// The read path also avoids the polyfill's indexOf/toString("latin1")/readUInt*:
// plain byte arithmetic behaves the same on every JS engine.

/** Index of CR LF CR LF (end of the HTTP head), or -1. */
function findHeadEnd(bytes: Uint8Array): number {
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) return i;
  }
  return -1;
}

function latin1(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

function uint16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1];
}

function uint32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) >>> 0) + ((bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]);
}

const HANDSHAKE_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_HEADER_BYTES = 8 * 1024;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const PING_INTERVAL_MS = 10_000;
const IDLE_TIMEOUT_MS = 30_000;

const STATUS_TEXT: Record<number, string> = { 200: "OK", 404: "Not Found", 500: "Internal Server Error" };

const OP_CONTINUATION = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

/** The subset of a TCP socket this server needs. */
export interface RawSocket {
  on(event: "data", listener: (data: Uint8Array | string) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  on(event: "error", listener: (err: Error) => void): unknown;
  write(data: Uint8Array): unknown;
  /** Flush pending writes, then close. */
  end(): unknown;
  destroy(): unknown;
}

export interface HttpResponse {
  status?: number;
  /** Content-Type, e.g. "text/html; charset=utf-8". */
  type: string;
  body: string;
}

export interface WsConnection {
  readonly id: string;
  send(text: string): void;
  close(): void;
}

export interface WsServerOptions {
  /** base64(SHA-1(input)) — injected because the crypto API differs per platform. */
  sha1Base64(input: string): Promise<string>;
  onOpen(conn: WsConnection): void;
  onMessage(conn: WsConnection, text: string): void;
  onClose(conn: WsConnection): void;
  /**
   * Answers plain HTTP GET requests (a browser opening the URL), e.g. the
   * browser buzzer page. `path` includes the query string. Return null for 404.
   * Without a handler every plain request gets a short text reply.
   */
  http?(path: string): HttpResponse | null;
  /** Connection lifecycle trace (accepted, handshake, errors) for diagnosing failed connects. */
  debug?(line: string): void;
}

let nextId = 1;

/** Returns a function to call with every accepted TCP socket. */
export function createWsServer(opts: WsServerOptions): (socket: RawSocket) => void {
  return (socket) => new Connection(socket, opts);
}

class Connection implements WsConnection {
  readonly id = `ws${nextId++}`;
  private state: "http" | "handshaking" | "open" | "closed" = "http";
  private buf: Buffer = Buffer.alloc(0);
  private fragments: Buffer[] = [];
  private fragmentOpcode = 0;
  private lastSeen = Date.now();
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly socket: RawSocket,
    private readonly opts: WsServerOptions,
  ) {
    this.trace("TCP-Verbindung angenommen");
    socket.on("data", (data) => {
      try {
        this.onData(data);
      } catch (err) {
        this.trace(`Fehler beim Lesen: ${err instanceof Error ? err.message : String(err)}`);
        this.teardown();
      }
    });
    socket.on("close", () => {
      if (this.state !== "closed") this.trace(`Socket geschlossen (Status ${this.state})`);
      this.teardown();
    });
    socket.on("error", (err) => {
      this.trace(`Socket-Fehler: ${err?.message ?? err}`);
      this.teardown();
    });
  }

  private trace(line: string): void {
    this.opts.debug?.(`${this.id} ${line}`);
  }

  send(text: string): void {
    if (this.state === "open") this.writeFrame(OP_TEXT, Buffer.from(text, "utf8"));
  }

  close(): void {
    if (this.state !== "open") return;
    this.writeFrame(OP_CLOSE, Buffer.from([0x03, 0xe8])); // 1000 = normal closure
    this.teardown(true);
  }

  // ---------- input ----------

  private onData(data: Uint8Array | string): void {
    if (this.state === "closed") return;
    this.lastSeen = Date.now();
    const chunk = typeof data === "string" ? Buffer.from(data, "latin1") : Buffer.from(data);
    this.buf = Buffer.concat([this.buf, chunk]);
    if (this.state === "http") this.readHandshake();
    else if (this.state === "open") this.readFrames();
    // "handshaking": keep buffering until the async accept key is ready.
  }

  private readHandshake(): void {
    const end = findHeadEnd(this.buf);
    if (end < 0) {
      this.trace(`${this.buf.length} Byte empfangen, Header unvollständig`);
      if (this.buf.length > MAX_HEADER_BYTES) this.teardown();
      return;
    }
    const head = latin1(this.buf, 0, end);
    this.buf = view(this.buf, end + 4);
    const headers = parseHeaders(head);
    const key = headers["sec-websocket-key"];
    this.trace(`Anfrage: ${head.split("\r\n", 1)[0]}${key ? " (WebSocket)" : ""}`);

    if (headers["upgrade"]?.toLowerCase() !== "websocket" || !key) {
      this.answerHttp(head.split("\r\n", 1)[0]);
      return;
    }

    this.state = "handshaking";
    this.opts
      .sha1Base64(key + HANDSHAKE_GUID)
      .then((accept) => {
        if (this.state !== "handshaking") return;
        const res =
          "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`;
        this.socket.write(Buffer.from(res, "latin1"));
        this.trace("Handshake gesendet");
        this.state = "open";
        this.pingTimer = setInterval(() => this.heartbeat(), PING_INTERVAL_MS);
        this.opts.onOpen(this);
        this.readFrames(); // frames that arrived while we were hashing
      })
      .catch((err) => {
        this.trace(`Handshake-Fehler: ${err instanceof Error ? err.message : String(err)}`);
        this.teardown();
      });
  }

  /** One plain HTTP reply, then close (no keep-alive: the browser simply opens a new connection). */
  private answerHttp(requestLine: string): void {
    const [method = "", path = "/"] = requestLine.split(" ");
    let res: HttpResponse | null = { type: "text/plain; charset=utf-8", body: "WebSocket endpoint" };
    if (this.opts.http) {
      try {
        res = method === "GET" || method === "HEAD" ? this.opts.http(path) : null;
      } catch (err) {
        this.trace(`HTTP-Fehler: ${err instanceof Error ? err.message : String(err)}`);
        res = { status: 500, type: "text/plain; charset=utf-8", body: "Interner Fehler" };
      }
    }
    res ??= { status: 404, type: "text/plain; charset=utf-8", body: "Nicht gefunden" };
    const status = res.status ?? 200;
    const body = Buffer.from(method === "HEAD" ? "" : res.body, "utf8");
    const head =
      `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "OK"}\r\nContent-Type: ${res.type}\r\n` +
      `Content-Length: ${Buffer.byteLength(res.body, "utf8")}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n`;
    this.socket.write(Buffer.concat([Buffer.from(head, "latin1"), body]));
    this.teardown(true);
  }

  private readFrames(): void {
    while (this.state === "open" && this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = uint16(this.buf, 2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        if (uint32(this.buf, 2) !== 0) return this.fail();
        len = uint32(this.buf, 6);
        offset = 10;
      }
      // Clients must mask every frame (RFC 6455 §5.1).
      if (!masked || len > MAX_MESSAGE_BYTES) return this.fail();
      if (this.buf.length < offset + 4 + len) return; // wait for the rest

      const mask = view(this.buf, offset, offset + 4);
      const payload = Buffer.from(view(this.buf, offset + 4, offset + 4 + len)); // copy: unmasked in place
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this.buf = view(this.buf, offset + 4 + len);
      this.handleFrame(fin, opcode, payload);
    }
  }

  private handleFrame(fin: boolean, opcode: number, payload: Buffer): void {
    switch (opcode) {
      case OP_TEXT:
      case OP_BINARY:
        if (fin) this.deliver(opcode, payload);
        else {
          this.fragmentOpcode = opcode;
          this.fragments = [payload];
        }
        return;
      case OP_CONTINUATION: {
        this.fragments.push(payload);
        const total = this.fragments.reduce((n, f) => n + f.length, 0);
        if (total > MAX_MESSAGE_BYTES) return this.fail();
        if (fin) {
          const whole = Buffer.concat(this.fragments);
          this.fragments = [];
          this.deliver(this.fragmentOpcode, whole);
        }
        return;
      }
      case OP_PING:
        this.writeFrame(OP_PONG, payload);
        return;
      case OP_PONG:
        return; // lastSeen already updated in onData
      case OP_CLOSE:
        this.writeFrame(OP_CLOSE, view(payload, 0, 2));
        this.teardown(true);
        return;
      default:
        this.fail();
    }
  }

  private deliver(opcode: number, payload: Buffer): void {
    if (opcode === OP_TEXT) this.opts.onMessage(this, payload.toString("utf8"));
    // Binary messages are not part of our protocol — ignored.
  }

  // ---------- output ----------

  private writeFrame(opcode: number, payload: Buffer): void {
    const len = payload.length;
    let header: Buffer;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeUInt32BE(0, 2);
      header.writeUInt32BE(len, 6);
    }
    // Server frames are never masked.
    this.socket.write(Buffer.concat([header, payload]));
  }

  private heartbeat(): void {
    if (Date.now() - this.lastSeen > IDLE_TIMEOUT_MS) {
      this.teardown(); // phone went away without closing (WiFi lost, app killed)
      return;
    }
    this.writeFrame(OP_PING, Buffer.alloc(0));
  }

  private fail(): void {
    this.trace("Protokollfehler, Verbindung geschlossen");
    this.writeFrame(OP_CLOSE, Buffer.from([0x03, 0xea])); // 1002 = protocol error
    this.teardown(true);
  }

  /** graceful: let a just-written close frame / HTTP reply reach the peer first. */
  private teardown(graceful = false): void {
    if (this.state === "closed") return;
    const wasOpen = this.state === "open";
    this.state = "closed";
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (graceful) this.socket.end();
    else this.socket.destroy();
    if (wasOpen) this.opts.onClose(this);
  }
}

function parseHeaders(head: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of head.split("\r\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  return headers;
}
