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

  error(connId: string, msg: object): string | undefined {
    const reply = this.request(connId, msg);
    assert.equal(reply.ok, false, `expected ${JSON.stringify(msg)} to fail`);
    return reply.error;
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

  score(name: string): number {
    return this.state("host").teams.find((t) => t.name === name)!.score;
  }
}

/** Host + lobby with the given teams (one device each), not started yet. */
function setupLobby(h: Harness, teams: [conn: string, name: string][]): string {
  h.connect("host");
  const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
  for (const [conn, name] of teams) {
    h.connect(conn);
    h.ok(conn, { t: "lobby:join", code, name, clientId: conn.toUpperCase() });
  }
  return code;
}

function readyAll(h: Harness, conns: string[]): void {
  for (const conn of conns) h.ok(conn, { t: "team:ready", ready: true });
}

/** Host + teams Rot (a), Blau (b), Grün (c), game started. */
function setupGame(h: Harness, settings: object = {}): string {
  const code = setupLobby(h, [
    ["a", "Rot"],
    ["b", "Blau"],
    ["c", "Grün"],
  ]);
  h.ok("host", { t: "host:settings", settings });
  readyAll(h, ["a", "b", "c"]);
  h.ok("host", { t: "game:start" });
  return code;
}

describe("GameServer", () => {
  let h: Harness;
  beforeEach(() => {
    h = new Harness();
  });

  describe("lobby", () => {
    it("creates lobbies; a joining device is a team", () => {
      h.connect("host");
      const { code } = h.ok("host", { t: "lobby:create", clientId: "H" });
      assert.match(code, /^[A-HJ-KM-NP-Z2-9]{4}$/);
      h.connect("p");
      const state = h.ok("p", { t: "lobby:join", code: code.toLowerCase(), name: "  Die Füchse ", clientId: "P" });
      assert.deepEqual(
        state.teams.map((t: any) => [t.id, t.name, t.score, t.connected, t.ready]),
        [["P", "Die Füchse", 0, true, false]],
      );
      assert.equal(h.error("p", { t: "lobby:join", code: "ZZZZ", name: "x", clientId: "P" }), "Host erreicht, aber Lobby ZZZZ gibt es dort nicht. Stimmt der Code?");
    });

    it("needs a unique team name", () => {
      const code = setupLobby(h, [["a", "Rot"]]);
      h.connect("b");
      assert.equal(h.error("b", { t: "lobby:join", code, name: "  ", clientId: "B" }), "Teamname fehlt");
      assert.equal(h.error("b", { t: "lobby:join", code, name: "rot", clientId: "B" }), "Teamname ist schon vergeben");
      assert.equal(h.state("host").teams.length, 1, "rejected joins must not create a team");
    });

    it("allows at most 8 teams", () => {
      const teams = Array.from({ length: 8 }, (_, i) => [`t${i}`, `Team ${i}`] as [string, string]);
      const code = setupLobby(h, teams);
      h.connect("late");
      assert.match(h.error("late", { t: "lobby:join", code, name: "Neun", clientId: "L" })!, /max\. 8 Teams/);
      // A known team reconnecting is not a new one.
      h.connect("t0b");
      h.ok("t0b", { t: "lobby:join", code, name: "Team 0", clientId: "T0" });
    });

    it("removes a team that leaves before the game", () => {
      setupLobby(h, [["a", "Rot"], ["b", "Blau"]]);
      h.ok("a", { t: "lobby:leave" });
      assert.deepEqual(h.state("host").teams.map((t) => t.name), ["Blau"]);
    });

    it("lets only teams get ready and only the host change settings", () => {
      setupLobby(h, [["a", "Rot"]]);
      assert.equal(h.error("host", { t: "team:ready", ready: true }), "Nur für Teams");
      assert.equal(h.error("a", { t: "host:settings", settings: { targetPoints: 3 } }), "Nur der Host darf das");
    });

    it("clamps settings and resets ready when they change", () => {
      setupLobby(h, [["a", "Rot"]]);
      h.ok("a", { t: "team:ready", ready: true });
      h.ok("host", { t: "host:settings", settings: { winMode: "rounds", totalRounds: 999, targetPoints: 0 } });
      const { settings, teams } = h.state("host");
      assert.equal(settings.winMode, "rounds");
      assert.equal(settings.totalRounds, 50);
      assert.equal(settings.targetPoints, 1);
      assert.equal(teams[0].ready, false);
      // Sending the same values again changes nothing and keeps ready.
      h.ok("a", { t: "team:ready", ready: true });
      h.ok("host", { t: "host:settings", settings: { winMode: "rounds" } });
      assert.equal(h.state("host").teams[0].ready, true);
    });

    it("starts only when every connected team is ready", () => {
      setupLobby(h, [["a", "Rot"], ["b", "Blau"], ["c", "Grün"]]);
      assert.equal(h.error("host", { t: "game:start" }), "Noch nicht alle Teams sind bereit");
      readyAll(h, ["a", "b"]);
      assert.equal(h.error("host", { t: "game:start" }), "Noch nicht alle Teams sind bereit");
      h.game.disconnect("c"); // an offline team does not block the start
      h.ok("host", { t: "game:start" });
      const state = h.state("host");
      assert.equal(state.phase, "playing");
      assert.ok(state.teams.every((t) => !t.ready), "ready is reset for the next game");
    });

    it("can be played through without teams (solo test), and teams may join later", () => {
      const code = setupLobby(h, []);
      h.ok("host", { t: "game:start" });
      h.ok("host", { t: "round:start", song: null });
      h.ok("host", { t: "round:skip" });
      h.connect("a");
      h.ok("a", { t: "lobby:join", code, name: "Rot", clientId: "A" });
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 1 });
      h.ok("host", { t: "game:finish" });
      assert.equal(h.state("host").phase, "finished");
      assert.equal(h.score("Rot"), 1);
    });

    it("finishes and restarts without any team", () => {
      setupLobby(h, []);
      h.ok("host", { t: "game:start" });
      h.ok("host", { t: "game:finish" });
      h.ok("host", { t: "game:restart" });
      assert.equal(h.state("host").phase, "lobby");
    });

    it("does not start while all teams are disconnected", () => {
      setupLobby(h, [["a", "Rot"]]);
      h.game.disconnect("a");
      assert.equal(h.error("host", { t: "game:start" }), "Kein Team ist verbunden");
    });
  });

  describe("rounds", () => {
    it("only lets the host run the game", () => {
      setupGame(h);
      assert.equal(h.error("a", { t: "round:start", song: null }), "Nur der Host darf das");
    });

    it("opens the buzzers with round:start, first buzz wins", () => {
      setupGame(h);
      assert.equal(h.error("a", { t: "buzz" }), "Runde läuft gerade nicht");
      h.ok("host", { t: "round:start", song: { title: "Song", artist: "Band", coverUrl: "https://img/1.jpg" } });
      assert.equal(h.state("a").round.song, null, "song must stay secret while open");
      h.ok("a", { t: "buzz" });
      assert.equal(h.error("b", { t: "buzz" }), "Zu spät — ein anderes Team war schneller");
      assert.equal(h.events("b", "buzzed").length, 1);
      assert.deepEqual(h.state("b").round.buzzer, { teamId: "A", name: "Rot" });
    });

    it("wrong locks the team and reopens; correct resolves and reveals the song with cover", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: { title: "Song", artist: "Band", coverUrl: "https://img/1.jpg" } });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 0 });
      let round = h.state("b").round;
      assert.equal(round.phase, "open");
      assert.deepEqual(round.lockedTeams, ["A"]);
      assert.equal(h.error("a", { t: "buzz" }), "Dein Team ist für diese Runde gesperrt");

      h.ok("b", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 1 });
      const state = h.state("a");
      round = state.round;
      assert.equal(round.phase, "resolved");
      assert.deepEqual(round.song, { title: "Song", artist: "Band", coverUrl: "https://img/1.jpg" });
      assert.equal(h.score("Blau"), 1);
      assert.deepEqual(state.history, [{ number: 1, song: round.song, winnerTeamId: "B", points: 1 }]);
    });

    it("resolves without a point when every team guessed wrong", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      for (const team of ["a", "b", "c"]) {
        h.ok(team, { t: "buzz" });
        h.ok("host", { t: "round:judge", points: 0 });
      }
      const state = h.state("host");
      assert.equal(state.round.phase, "resolved");
      assert.equal(state.history[0].winnerTeamId, null);
    });

    it("validates points against the scoring mode", () => {
      setupGame(h, { scoring: "split" });
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      assert.equal(h.error("host", { t: "round:judge", points: 3 }), "Ungültige Punktzahl");
      h.ok("host", { t: "round:judge", points: 2 });
      assert.equal(h.score("Rot"), 2);
    });

    it("lets the answer time run out without consequences", () => {
      mock.timers.enable({ apis: ["setTimeout", "Date"] });
      try {
        setupGame(h, { answerTimeSec: 10 });
        h.ok("host", { t: "round:start", song: null });
        h.ok("a", { t: "buzz" });
        assert.equal(h.state("host").round.answerRemainingMs, 10_000);
        mock.timers.tick(60_000);
        assert.equal(h.events("host", "result").length, 0, "no automatic judgment");
        h.ok("host", { t: "round:skip" });
        h.ok("host", { t: "round:start", song: null });
        h.ok("a", { t: "buzz" });
        mock.timers.tick(15_000);
        // Host is generous after the time ran out.
        h.ok("host", { t: "round:judge", points: 1 });
        assert.equal(h.score("Rot"), 1);
      } finally {
        mock.timers.reset();
      }
    });

    it("keeps the answer of a team whose phone drops mid-answer", () => {
      const code = setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.game.disconnect("a");
      let state = h.state("host");
      assert.equal(state.round.phase, "answering");
      assert.equal(state.teams.find((t) => t.id === "A")!.connected, false);
      h.ok("host", { t: "round:judge", points: 1 });
      assert.equal(h.score("Rot"), 1);

      // Back with the same client id: same team, same score.
      h.connect("a2");
      state = h.ok("a2", { t: "lobby:join", code, name: "Rot", clientId: "A" });
      const team = state.teams.find((t) => t.id === "A")!;
      assert.equal(team.connected, true);
      assert.equal(team.score, 1);
    });

    it("lets latecomers join a running game", () => {
      const code = setupGame(h);
      h.connect("d");
      h.ok("d", { t: "lobby:join", code, name: "Gelb", clientId: "D" });
      h.ok("host", { t: "round:start", song: null });
      h.ok("d", { t: "buzz" });
    });
  });

  describe("undo", () => {
    it("takes back a correct answer: points and history go, the team answers again", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 1 });
      assert.equal(h.state("host").round.canUndo, true);

      h.ok("host", { t: "round:undo" });
      const state = h.state("b");
      assert.equal(state.round.phase, "answering");
      assert.deepEqual(state.round.buzzer, { teamId: "A", name: "Rot" });
      assert.equal(state.round.canUndo, false);
      assert.equal(h.score("Rot"), 0);
      assert.equal(state.history.length, 0);
      assert.equal(h.events("b", "undone").length, 1);

      h.ok("host", { t: "round:judge", points: 0 });
      assert.equal(h.state("host").round.phase, "open");
    });

    it("takes back a wrong answer: the team is unlocked", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 0 });
      h.ok("host", { t: "round:undo" });
      const round = h.state("host").round;
      assert.equal(round.phase, "answering");
      assert.deepEqual(round.lockedTeams, []);
    });

    it("takes back the wrong answer that ended the round", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      for (const team of ["a", "b", "c"]) {
        h.ok(team, { t: "buzz" });
        h.ok("host", { t: "round:judge", points: 0 });
      }
      h.ok("host", { t: "round:undo" });
      const state = h.state("host");
      assert.equal(state.round.phase, "answering");
      assert.deepEqual(state.round.lockedTeams, ["A", "B"]);
      assert.equal(state.history.length, 0);
    });

    it("only undoes the last judgment, and not after a new buzz or song", () => {
      setupGame(h);
      assert.equal(h.error("host", { t: "round:undo" }), "Nichts zum Rückgängigmachen");
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 0 });
      h.ok("b", { t: "buzz" }); // new answer: the first judgment is final
      assert.equal(h.error("host", { t: "round:undo" }), "Nichts zum Rückgängigmachen");
      h.ok("host", { t: "round:judge", points: 1 });
      h.ok("host", { t: "round:undo" });
      assert.equal(h.error("host", { t: "round:undo" }), "Nichts zum Rückgängigmachen", "undo is one step only");
      h.ok("host", { t: "round:judge", points: 1 });
      h.ok("host", { t: "round:start", song: null });
      assert.equal(h.error("host", { t: "round:undo" }), "Nichts zum Rückgängigmachen");
      assert.equal(h.score("Blau"), 1);
    });
  });

  describe("win conditions", () => {
    it("points mode: decided once a team reaches the target, undo reopens it", () => {
      setupGame(h, { winMode: "points", targetPoints: 2 });
      for (let i = 0; i < 2; i++) {
        assert.equal(h.state("host").decided, false);
        h.ok("host", { t: "round:start", song: null });
        h.ok("a", { t: "buzz" });
        h.ok("host", { t: "round:judge", points: 1 });
      }
      assert.equal(h.state("host").decided, true);
      assert.equal(h.error("host", { t: "round:start", song: null }), "Das Spiel ist entschieden");

      h.ok("host", { t: "round:undo" }); // misclick on the deciding answer
      assert.equal(h.state("host").decided, false);
      h.ok("host", { t: "round:judge", points: 0 });
      h.ok("host", { t: "round:skip" });
      h.ok("host", { t: "round:start", song: null });
    });

    it("rounds mode: decided after the last round", () => {
      setupGame(h, { winMode: "rounds", totalRounds: 1 });
      h.ok("host", { t: "round:start", song: null });
      assert.equal(h.state("host").decided, false, "never decided while a song runs");
      h.ok("host", { t: "round:skip" });
      assert.equal(h.state("host").decided, true);
      assert.equal(h.error("host", { t: "round:start", song: null }), "Das Spiel ist entschieden");
      h.ok("host", { t: "game:finish" });
      assert.equal(h.state("a").phase, "finished");
    });
  });

  describe("after the game", () => {
    it("teams press Weiter (ready) and stay ready in the next lobby", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("a", { t: "buzz" });
      h.ok("host", { t: "round:judge", points: 1 });
      h.ok("host", { t: "game:finish" });
      assert.equal(h.error("a", { t: "buzz" }), "Spiel läuft nicht");

      readyAll(h, ["a", "b"]);
      h.ok("c", { t: "lobby:leave" }); // gone after the game -> dropped on restart
      h.ok("host", { t: "game:restart" });
      const state = h.state("host");
      assert.equal(state.phase, "lobby");
      assert.deepEqual(state.teams.map((t) => [t.name, t.score, t.ready]), [["Rot", 0, true], ["Blau", 0, true]]);
      h.ok("host", { t: "game:start" });
    });

    it("rejects ready changes while playing", () => {
      setupGame(h);
      assert.equal(h.error("a", { t: "team:ready", ready: true }), "Das Spiel läuft schon");
    });
  });

  describe("connection", () => {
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

    it("kicks teams, reopening the buzzers if the kicked team was answering", () => {
      setupGame(h);
      h.ok("host", { t: "round:start", song: null });
      h.ok("b", { t: "buzz" });
      h.ok("host", { t: "host:kick", teamId: "B" });
      assert.equal(h.events("b", "closed").length, 1);
      const state = h.state("host");
      assert.deepEqual(state.teams.map((t) => t.name), ["Rot", "Grün"]);
      assert.equal(state.round.phase, "open");
    });
  });
});
