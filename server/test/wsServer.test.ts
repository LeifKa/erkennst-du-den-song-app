import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer, type AddressInfo, type Server } from "node:net";
import { after, before, describe, it } from "node:test";
import WebSocket from "ws";
import { createWsServer, type WsConnection } from "../../app/src/net/wsServer";

// The hand-rolled WebSocket server runs on the phone over react-native-tcp-socket.
// Here it runs over Node's `net` sockets (same interface) against the `ws`
// library as a reference client — if `ws` accepts our frames, phones will too.

describe("wsServer", () => {
  let server: Server;
  let url: string;
  const closed: string[] = [];

  before(async () => {
    const handle = createWsServer({
      sha1Base64: async (s) => createHash("sha1").update(s).digest("base64"),
      onOpen: (conn) => conn.send(JSON.stringify({ hello: conn.id })),
      onMessage: (conn: WsConnection, text) => {
        if (text === "bye") conn.close();
        else conn.send(`echo:${text}`);
      },
      onClose: (conn) => closed.push(conn.id),
      http: (path) => (path.startsWith("/page") ? { type: "text/html; charset=utf-8", body: `hi browser ${path} ä` } : null),
    });
    server = createServer((socket) => handle(socket));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => server.close());

  function open(): Promise<{ ws: WebSocket; messages: string[]; next(): Promise<string> }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const messages: string[] = [];
      const waiters: ((m: string) => void)[] = [];
      ws.on("message", (data) => {
        const text = data.toString();
        const waiter = waiters.shift();
        if (waiter) waiter(text);
        else messages.push(text);
      });
      ws.on("error", reject);
      ws.on("open", () =>
        resolve({
          ws,
          messages,
          next: () => (messages.length ? Promise.resolve(messages.shift()!) : new Promise((r) => waiters.push(r))),
        }),
      );
    });
  }

  it("handshakes and exchanges small, medium and large messages", async () => {
    const c = await open();
    assert.match(await c.next(), /"hello"/);
    for (const size of [5, 300, 70_000]) {
      const payload = "ä".repeat(size); // multi-byte UTF-8
      c.ws.send(payload);
      assert.equal(await c.next(), `echo:${payload}`);
    }
    c.ws.close();
  });

  it("reassembles fragmented messages", async () => {
    const c = await open();
    await c.next();
    c.ws.send("frag", { fin: false });
    c.ws.send("mented", { fin: true });
    assert.equal(await c.next(), "echo:fragmented");
    c.ws.close();
  });

  it("answers pings and closes cleanly from both sides", async () => {
    const c = await open();
    await c.next();
    const pong = new Promise<string>((r) => c.ws.once("pong", (d) => r(d.toString())));
    c.ws.ping("abc");
    assert.equal(await pong, "abc");

    const closeCode = new Promise<number>((r) => c.ws.once("close", (code) => r(code)));
    c.ws.send("bye");
    assert.equal(await closeCode, 1000);

    const before = closed.length;
    const d = await open();
    await d.next();
    await new Promise<void>((r) => {
      d.ws.once("close", () => r());
      d.ws.close();
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(closed.length, before + 1);
  });

  it("answers plain HTTP requests via the handler, 404 otherwise", async () => {
    const base = url.replace("ws:", "http:");
    const res = await fetch(`${base}/page?code=AB`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(await res.text(), "hi browser /page?code=AB ä"); // Content-Length counts UTF-8 bytes
    const missing = await fetch(`${base}/favicon.ico`);
    assert.equal(missing.status, 404);
    await missing.text();
    // The WebSocket side still works after plain requests.
    const c = await open();
    assert.match(await c.next(), /"hello"/);
    c.ws.close();
  });

  // On the phone, Buffer is the npm `buffer` polyfill and subarray() returns a
  // plain Uint8Array under Hermes (no Symbol.species), so the handshake header
  // was read as "71,69,84,…". Node can't reproduce that, so guard the source.
  it("never calls Buffer#subarray (breaks with the polyfill on Hermes)", () => {
    const source = readFileSync(fileURLToPath(new URL("../../app/src/net/wsServer.ts", import.meta.url)), "utf8");
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /\.subarray\(/);
  });
});
