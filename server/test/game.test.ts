import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { GameServer } from "../../app/src/engine/game";
import type { LobbyState, ServerMessage } from "../../app/src/engine/protocol";

// Drives the engine with fake connections and records what it sends.
class Harness {
  readonly sent = new Map<string, ServerMessage[]>();
  readonly game = new GameServer({
    send: (connId, msg) => this.sent.get(connId)?.push(msg),
    hostGraceMs: 1000,
  });
  private rid = 0;

  connect(connId: string): void {
    this.sent.set(connId, []);
    this.game.connect(connId);
  }

  /** Sends a request and returns its ack. */
  request(connId: string, msg: object): { ok: boolean; data?: any; error?: string } {
    const rid = ++this.rid;
    this.game.message(connId, JSON.stringify({ ...msg, rid }));
    const ack = this.sent.get(connId)!.find((m) => m.t === "ack" && m.rid === rid);
    assert.ok(ack && ack.t === "ack", `no ack for ${JSON.stringify(msg)}`);
    return ack as any;
  }

  ok(connId: string, msg: object): any {
    const reply = this.request(connId, msg);
    assert.equal(reply.ok, true, reply.error);
    return reply.data;
  }

  state(connId: string): LobbyState {
    const states = this.sent.get(connId)!.filter((m) => m.t === "state");
    const last = states.at(-1);
    assert.ok(last && last.t === "state");
    return last.state;
  }

  events(connId: string, t: ServerMessage["t"]): ServerMessage[] {
    return this.sent.get(connId)!.filter((m) => m.t === t);
  }
}

/** Host + two teams (A: alice+bob, B: carol), game started. */
function setupGame(h: Harness): string {
  h.connect("host");
  const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
  for (const [conn, name] of [["a", "Alice"], ["b", "Bob"], ["c", "Carol"]]) {
    h.connect(conn);
    h.ok(conn, { t: "lobby:join", code, name, clientId: name });
  }
  const { teamId: teamA } = h.ok("a", { t: "team:create", name: "Rot" });
  h.ok("b", { t: "team:join", teamId: teamA });
  h.ok("c", { t: "team:create", name: "Blau" });
  h.ok("host", { t: "game:start" });
  return code;
}

describe("GameServer", () => {
  let h: Harness;
  beforeEach(() => {
    h = new Harness();
  });

  it("creates lobbies and joins with case-insensitive codes", () => {
    h.connect("host");
    const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
    assert.match(code, /^[A-HJ-KM-NP-Z2-9]{4}$/);
    h.connect("p");
    const state = h.ok("p", { t: "lobby:join", code: code.toLowerCase(), name: "  Paul ", clientId: "P" });
    assert.equal(state.players[0].name, "Paul");
    assert.equal(h.request("p", { t: "lobby:join", code: "ZZZZ", name: "x", clientId: "P" }).ok, false);
  });

  it("enforces team size and unique team names", () => {
    h.connect("host");
    const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
    h.ok("host", { t: "host:settings", settings: { maxTeamSize: 1 } });
    h.connect("a");
    h.connect("b");
    h.ok("a", { t: "lobby:join", code, name: "A", clientId: "A" });
    h.ok("b", { t: "lobby:join", code, name: "B", clientId: "B" });
    const { teamId } = h.ok("a", { t: "team:create", name: "Rot" });
    assert.equal(h.request("b", { t: "team:join", teamId }).error, "Team ist voll");
    assert.equal(h.request("b", { t: "team:create", name: "rot" }).error, "Teamname ist schon vergeben");
  });

  it("removes empty teams in the lobby phase", () => {
    h.connect("host");
    const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
    h.connect("a");
    h.ok("a", { t: "lobby:join", code, name: "A", clientId: "A" });
    h.ok("a", { t: "team:create", name: "Rot" });
    h.ok("a", { t: "team:create", name: "Blau" });
    assert.deepEqual(h.state("host").teams.map((t) => t.name), ["Blau"]);
  });

  it("only lets the host run the game", () => {
    setupGame(h);
    assert.equal(h.request("a", { t: "round:start", song: null }).error, "Nur der Host darf das");
  });

  it("first buzz wins, wrong answer locks the whole team", () => {
    setupGame(h);
    h.ok("host", { t: "round:start", song: { title: "Song", artist: "Band", coverUrl: null } });
    assert.equal(h.state("a").round.song, null, "song must stay secret while open");
    h.ok("a", { t: "buzz" });
    assert.equal(h.request("c", { t: "buzz" }).error, "Zu spät — jemand anderes war schneller");
    assert.equal(h.events("c", "buzzed").length, 1);

    h.ok("host", { t: "round:judge", points: 0 });
    let round = h.state("c").round;
    assert.equal(round.phase, "open");
    assert.equal(round.lockedTeams.length, 1);
    // Bob is in Alice's team -> locked as well.
    assert.equal(h.request("b", { t: "buzz" }).error, "Dein Team ist für diese Runde gesperrt");

    h.ok("c", { t: "buzz" });
    h.ok("host", { t: "round:judge", points: 1 });
    const state = h.state("a");
    round = state.round;
    assert.equal(round.phase, "resolved");
    assert.deepEqual(round.song, { title: "Song", artist: "Band", coverUrl: null });
    assert.equal(state.teams.find((t) => t.name === "Blau")!.score, 1);
    assert.equal(state.history.length, 1);
    assert.equal(state.history[0].winnerTeamId, state.teams.find((t) => t.name === "Blau")!.id);
  });

  it("resolves when every team guessed wrong", () => {
    setupGame(h);
    h.ok("host", { t: "round:start", song: null });
    h.ok("a", { t: "buzz" });
    h.ok("host", { t: "round:judge", points: 0 });
    h.ok("c", { t: "buzz" });
    h.ok("host", { t: "round:judge", points: 0 });
    const state = h.state("host");
    assert.equal(state.round.phase, "resolved");
    assert.equal(state.history[0].winnerTeamId, null);
  });

  it("validates points against the scoring mode", () => {
    h.connect("host");
    const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
    h.ok("host", { t: "host:settings", settings: { scoring: "split" } });
    h.connect("a");
    h.ok("a", { t: "lobby:join", code, name: "A", clientId: "A" });
    h.ok("a", { t: "team:create", name: "Rot" });
    h.ok("host", { t: "game:start" });
    h.ok("host", { t: "round:start", song: null });
    h.ok("a", { t: "buzz" });
    assert.equal(h.request("host", { t: "round:judge", points: 3 }).ok, false);
    h.ok("host", { t: "round:judge", points: 2 });
    assert.equal(h.state("a").teams[0].score, 2);
  });

  it("times out an answer like a wrong one", () => {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      mock.timers.tick(10_000);
      const results = h.events("host", "result");
      assert.equal(results.length, 1);
      assert.equal(results[0].t === "result" && results[0].result.outcome, "timeout");
      assert.equal(h.state("host").round.phase, "open");
    } finally {
      mock.timers.reset();
    }
  });

  it("stops after the configured number of rounds", () => {
    setupGame(h);
    h.ok("host", { t: "game:finish" });
    h.ok("host", { t: "game:restart" });
    h.ok("host", { t: "host:settings", settings: { totalRounds: 1 } });
    h.ok("host", { t: "game:start" });
    h.ok("host", { t: "round:start", song: null });
    h.ok("host", { t: "round:skip" });
    assert.equal(h.request("host", { t: "round:start", song: null }).error, "Alle Runden gespielt");
    h.ok("host", { t: "game:finish" });
    assert.equal(h.state("a").phase, "finished");
  });

  it("keeps team and score when a player reconnects", () => {
    const code = setupGame(h);
    h.ok("host", { t: "round:start", song: null });
    h.ok("a", { t: "buzz" });
    h.game.disconnect("a"); // mid-answer -> buzzers reopen
    assert.equal(h.state("host").round.phase, "open");
    assert.equal(h.state("host").players.find((p) => p.id === "Alice")!.connected, false);

    h.connect("a2");
    const state = h.ok("a2", { t: "lobby:join", code, name: "Alice", clientId: "Alice" });
    const alice = state.players.find((p: any) => p.id === "Alice");
    assert.equal(alice.connected, true);
    assert.ok(alice.teamId);
    h.ok("a2", { t: "buzz" });
  });

  it("closes the lobby when the host leaves, after a grace period on drop", () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const code = setupGame(h);
      h.game.disconnect("host");
      mock.timers.tick(500);
      h.connect("host2");
      h.ok("host2", { t: "lobby:join", code, name: "", clientId: "H" }); // host back in time
      mock.timers.tick(1000);
      assert.equal(h.events("a", "closed").length, 0);

      h.ok("host2", { t: "lobby:leave" });
      assert.equal(h.events("a", "closed").length, 1);
    } finally {
      mock.timers.reset();
    }
  });

  it("kicks players", () => {
    setupGame(h);
    h.ok("host", { t: "host:kick", playerId: "Bob" });
    assert.equal(h.events("b", "closed").length, 1);
    assert.equal(h.state("host").players.length, 2);
  });
});
