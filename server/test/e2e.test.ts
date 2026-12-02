import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type AddressInfo, type Server } from "node:net";
import { after, before, describe, it } from "node:test";
import { GameServer } from "../../app/src/engine/game";
import type { LobbyState, ServerMessage } from "../../app/src/engine/protocol";
import { GameClient } from "../../app/src/net/GameClient";
import { createWsServer, type WsConnection } from "../../app/src/net/wsServer";

// The host-phone stack end to end, minus the native TCP library: Node's `net`
// stands in for react-native-tcp-socket, Node 22's global WebSocket for the
// one React Native provides. Same engine, same WS layer, same app client.

class TestClient {
  state: LobbyState | null = null;
  events: ServerMessage[] = [];
  readonly client: GameClient;
  private waiters: (() => void)[] = [];

  constructor(url: string) {
    this.client = new GameClient(url, {
      onMessage: (msg) => {
        if (msg.t === "state") this.state = msg.state;
        else this.events.push(msg);
        for (const w of this.waiters.splice(0)) w();
      },
      onStatus: () => {},
      onReconnected: () => {},
      onLost: () => {},
    });
  }

  /** Waits until `check` holds (re-checked on every incoming message). */
  async until(check: () => boolean, ms = 2000): Promise<void> {
    const deadline = Date.now() + ms;
    while (!check()) {
      if (Date.now() > deadline) throw new Error("timeout waiting for condition");
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }
}

describe("host stack end to end", () => {
  let server: Server;
  let url: string;

  before(async () => {
    const conns = new Map<string, WsConnection>();
    const game = new GameServer({ send: (id, msg) => conns.get(id)?.send(JSON.stringify(msg)) });
    const handle = createWsServer({
      sha1Base64: async (s) => createHash("sha1").update(s).digest("base64"),
      onOpen: (c) => (conns.set(c.id, c), game.connect(c.id)),
      onMessage: (c, text) => game.message(c.id, text),
      onClose: (c) => (conns.delete(c.id), game.disconnect(c.id)),
    });
    server = createServer((s) => handle(s));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => server.close());

  it("plays a full round with two teams", async () => {
    const host = new TestClient(url);
    await host.client.connect();
    const { code } = await host.client.request({ t: "lobby:create", clientId: "host" });

    const anna = new TestClient(url);
    const ben = new TestClient(url);
    await Promise.all([anna.client.connect(), ben.client.connect()]);
    await anna.client.request({ t: "lobby:join", code, name: "Füchse", clientId: "anna" });
    await ben.client.request({ t: "lobby:join", code, name: "Bären", clientId: "ben" });
    await anna.client.request({ t: "team:ready", ready: true });
    await ben.client.request({ t: "team:ready", ready: true });
    await host.until(() => host.state?.teams.filter((t) => t.ready).length === 2);

    await host.client.request({ t: "game:start" });
    await host.client.request({ t: "round:start", song: { title: "Dancing Queen", artist: "ABBA", coverUrl: null } });
    await anna.until(() => anna.state?.round.phase === "open");

    // Both press at once — exactly one wins.
    const results = await Promise.allSettled([anna.client.request({ t: "buzz" }), ben.client.request({ t: "buzz" })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    await host.until(() => host.state?.round.phase === "answering");
    assert.equal(host.events.filter((e) => e.t === "buzzed").length, 1);

    await host.client.request({ t: "round:judge", points: 1 });
    await anna.until(() => anna.state?.round.phase === "resolved");
    assert.equal(anna.state?.round.song?.title, "Dancing Queen");
    assert.equal(anna.state?.teams.reduce((n, t) => n + t.score, 0), 1);

    await host.client.request({ t: "game:finish" });
    await ben.until(() => ben.state?.phase === "finished");
    // Host closing the app = lobby gone for everyone.
    await host.client.request({ t: "lobby:leave" }).catch(() => {});
    await ben.until(() => ben.events.some((e) => e.t === "closed"));
    host.client.close();
    anna.client.close();
    ben.client.close();
  });

  it("rejects requests with readable errors", async () => {
    const c = new TestClient(url);
    await c.client.connect();
    await assert.rejects(c.client.request({ t: "lobby:join", code: "QQQQ", name: "x", clientId: "x" }), /Lobby QQQQ gibt es dort nicht/);
    c.client.close();
  });
});
