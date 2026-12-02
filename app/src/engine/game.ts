import {
  DEFAULT_SETTINGS,
  MAX_TEAMS,
  SETTINGS_LIMITS,
  type ClientEnvelope,
  type ClientMessage,
  type LobbyClosedReason,
  type LobbyState,
  type Outcome,
  type PlayedRound,
  type ServerMessage,
  type Settings,
  type Team,
} from "./protocol";
import {
  abandonAnswer,
  newRound,
  resolveAnswer,
  skipRound,
  startRound,
  toRoundState,
  tryBuzz,
  undoJudgment,
  type BuzzRejection,
  type Round,
} from "./round";

// The game server, independent of how bytes travel. Whoever embeds it (Node
// dev server with the `ws` library, or the host phone with a raw TCP socket)
// reports connections, incoming text frames and disconnects, and gets
// outgoing messages through `send`. All rules live here and in round.ts.
//
// One device = one team: a team is identified by the client id of its phone.

// No 0/O, 1/I/L — codes get read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;
const MAX_NAME_LENGTH = 24;
const HOST_GRACE_MS = 60_000;

export interface GameServerOptions {
  send(connId: string, msg: ServerMessage): void;
  /** Closes a transport connection (used after kicking a team). */
  drop?(connId: string): void;
  log?(line: string): void;
  onLobbyOpened?(code: string): void;
  onLobbyClosed?(code: string): void;
  /** How long a host whose connection dropped may come back before the lobby closes. */
  hostGraceMs?: number;
}

interface Lobby {
  code: string;
  hostId: string;
  gameId: string;
  phase: LobbyState["phase"];
  settings: Settings;
  teams: Map<string, Team>; // keyed by team (= client) id
  round: Round;
  history: PlayedRound[];
  /** clientId -> connId of everyone currently connected (host included). */
  conns: Map<string, string>;
  hostGraceTimer: ReturnType<typeof setTimeout> | null;
  nextColor: number;
}

interface Conn {
  clientId: string | null;
  code: string | null;
}

/** Thrown by handlers; becomes the error text of the ack. */
class GameError extends Error {}

export class GameServer {
  private readonly lobbies = new Map<string, Lobby>();
  private readonly conns = new Map<string, Conn>();
  private readonly opts: GameServerOptions;

  constructor(opts: GameServerOptions) {
    this.opts = opts;
  }

  // ---------- transport hooks ----------

  connect(connId: string): void {
    this.conns.set(connId, { clientId: null, code: null });
    this.log(`[connect]    ${connId}`);
  }

  disconnect(connId: string): void {
    this.log(`[disconnect] ${connId}`);
    const conn = this.conns.get(connId);
    this.conns.delete(connId);
    if (!conn?.code || !conn.clientId) return;
    const lobby = this.lobbies.get(conn.code);
    // A newer connection of the same client may already have taken over.
    if (!lobby || lobby.conns.get(conn.clientId) !== connId) return;
    lobby.conns.delete(conn.clientId);

    if (conn.clientId === lobby.hostId) {
      // Phones drop WiFi for a moment all the time — give the host a chance to come back.
      lobby.hostGraceTimer = setTimeout(
        () => this.closeLobby(lobby, "host-left"),
        this.opts.hostGraceMs ?? HOST_GRACE_MS,
      );
      return;
    }
    const team = lobby.teams.get(conn.clientId);
    if (!team) return;
    // The team keeps its place (and its answer, if it was answering: the
    // people are still in the room, the host can judge them anyway).
    team.connected = false;
    this.broadcastState(lobby);
  }

  /** One incoming text frame. */
  message(connId: string, raw: string): void {
    const conn = this.conns.get(connId);
    if (!conn) return;
    let msg: ClientEnvelope;
    try {
      msg = JSON.parse(raw);
      if (typeof msg !== "object" || msg === null || typeof msg.t !== "string") throw new Error();
    } catch {
      this.log(`[bad]        ${connId}: unparsable message`);
      return;
    }
    const rid = typeof msg.rid === "number" ? msg.rid : null;
    try {
      const data = this.dispatch(connId, conn, msg);
      if (rid !== null) this.opts.send(connId, { t: "ack", rid, ok: true, data: data ?? null });
    } catch (e) {
      const error = e instanceof GameError ? e.message : "Interner Fehler";
      if (!(e instanceof GameError)) this.log(`[error]      ${String(e)}`);
      if (rid !== null) this.opts.send(connId, { t: "ack", rid, ok: false, error });
    }
  }

  /** Stops all timers (server shutdown). */
  shutdown(): void {
    for (const lobby of [...this.lobbies.values()]) this.closeLobby(lobby, "host-left");
  }

  // ---------- message handling ----------

  private dispatch(connId: string, conn: Conn, msg: ClientMessage): unknown {
    switch (msg.t) {
      case "lobby:create":
        return this.createLobby(connId, conn, str(msg.clientId));
      case "lobby:join":
        return this.joinLobby(connId, conn, str(msg.code), str(msg.name), str(msg.clientId));
      case "lobby:leave":
        this.leave(connId, conn);
        return null;
    }

    const lobby = conn.code ? this.lobbies.get(conn.code) : undefined;
    if (!lobby || !conn.clientId) throw new GameError("Nicht in einer Lobby");
    const isHost = conn.clientId === lobby.hostId;
    const team = lobby.teams.get(conn.clientId);

    switch (msg.t) {
      case "team:ready":
        this.setReady(lobby, requireTeam(team), msg.ready === true);
        return null;
      case "buzz":
        this.buzz(lobby, requireTeam(team));
        return null;
    }

    if (!isHost) throw new GameError("Nur der Host darf das");
    switch (msg.t) {
      case "host:settings":
        this.updateSettings(lobby, msg.settings ?? {});
        return null;
      case "host:kick":
        this.kick(lobby, str(msg.teamId));
        return null;
      case "game:start":
        this.startGame(lobby);
        return null;
      case "game:finish":
        this.finishGame(lobby);
        return null;
      case "game:restart":
        this.restartGame(lobby);
        return null;
      case "round:start":
        this.startRound(lobby, msg.song ?? null);
        return null;
      case "round:skip":
        this.skip(lobby);
        return null;
      case "round:judge":
        this.judge(lobby, msg.points);
        return null;
      case "round:undo":
        this.undo(lobby);
        return null;
    }
    throw new GameError("Unbekannte Nachricht");
  }

  private createLobby(connId: string, conn: Conn, clientId: string): { code: string } {
    if (!clientId) throw new GameError("clientId fehlt");
    this.leave(connId, conn);
    let code: string;
    do code = randomCode();
    while (this.lobbies.has(code));
    const lobby: Lobby = {
      code,
      hostId: clientId,
      gameId: randomId(),
      phase: "lobby",
      settings: { ...DEFAULT_SETTINGS },
      teams: new Map(),
      round: newRound(),
      history: [],
      conns: new Map([[clientId, connId]]),
      hostGraceTimer: null,
      nextColor: 0,
    };
    this.lobbies.set(code, lobby);
    conn.clientId = clientId;
    conn.code = code;
    this.log(`[create]     ${code} by host ${clientId}`);
    this.opts.onLobbyOpened?.(code);
    this.broadcastState(lobby);
    return { code };
  }

  private joinLobby(connId: string, conn: Conn, code: string, rawName: string, clientId: string): LobbyState {
    if (!clientId) throw new GameError("clientId fehlt");
    const lobby = this.lobbies.get(normalizeCode(code));
    if (!lobby) throw new GameError(`Host erreicht, aber Lobby ${normalizeCode(code)} gibt es dort nicht. Stimmt der Code?`);
    const isHost = clientId === lobby.hostId;

    // Validate before touching any state, so a rejected join changes nothing.
    const existing = lobby.teams.get(clientId);
    const name = rawName.trim().slice(0, MAX_NAME_LENGTH);
    if (!isHost) {
      if (!name) throw new GameError("Teamname fehlt");
      const taken = [...lobby.teams.values()].some(
        (t) => t.id !== clientId && t.name.toLowerCase() === name.toLowerCase(),
      );
      if (taken) throw new GameError("Teamname ist schon vergeben");
      if (!existing && lobby.teams.size >= MAX_TEAMS) throw new GameError(`Lobby ist voll (max. ${MAX_TEAMS} Teams)`);
    }

    if (conn.code !== lobby.code || conn.clientId !== clientId) this.leave(connId, conn);
    // Same client on a new connection (app reconnect): the old one is stale.
    const oldConnId = lobby.conns.get(clientId);
    if (oldConnId && oldConnId !== connId) {
      const old = this.conns.get(oldConnId);
      if (old) old.code = null;
    }
    lobby.conns.set(clientId, connId);
    conn.clientId = clientId;
    conn.code = lobby.code;

    if (isHost) {
      if (lobby.hostGraceTimer) clearTimeout(lobby.hostGraceTimer);
      lobby.hostGraceTimer = null;
      this.log(`[rejoin]     host -> ${lobby.code}`);
    } else if (existing) {
      existing.connected = true;
      existing.name = name;
      this.log(`[rejoin]     "${name}" -> ${lobby.code}`);
    } else {
      // Latecomers may join a running game; they start with 0 points.
      lobby.teams.set(clientId, {
        id: clientId,
        name,
        color: this.freeColor(lobby),
        score: 0,
        connected: true,
        ready: false,
      });
      this.log(`[join]       "${name}" (${clientId}) -> ${lobby.code}`);
    }
    this.broadcastState(lobby);
    return this.toState(lobby);
  }

  private leave(connId: string, conn: Conn): void {
    const lobby = conn.code ? this.lobbies.get(conn.code) : undefined;
    const clientId = conn.clientId;
    conn.code = null;
    if (!lobby || !clientId || lobby.conns.get(clientId) !== connId) return;
    lobby.conns.delete(clientId);

    if (clientId === lobby.hostId) {
      this.closeLobby(lobby, "host-left");
      return;
    }
    const team = lobby.teams.get(clientId);
    if (!team) return;
    // Before the game a team that leaves is gone. During and after it, it
    // keeps its score for the scoreboard (and can come back).
    if (lobby.phase === "lobby") this.removeTeam(lobby, clientId);
    else team.connected = false;
    this.log(`[leave]      ${clientId} <- ${lobby.code}`);
    this.broadcastState(lobby);
  }

  private removeTeam(lobby: Lobby, teamId: string): void {
    if (lobby.round.phase === "answering" && lobby.round.buzzer?.teamId === teamId) abandonAnswer(lobby.round);
    lobby.round.lockedTeams.delete(teamId);
    lobby.teams.delete(teamId);
  }

  private kick(lobby: Lobby, teamId: string): void {
    if (!lobby.teams.has(teamId)) throw new GameError("Team nicht gefunden");
    const connId = lobby.conns.get(teamId);
    lobby.conns.delete(teamId);
    this.removeTeam(lobby, teamId);
    if (connId) {
      const conn = this.conns.get(connId);
      if (conn) conn.code = null;
      this.opts.send(connId, { t: "closed", reason: "kicked" });
      this.opts.drop?.(connId);
    }
    this.log(`[kick]       ${teamId} <- ${lobby.code}`);
    this.broadcastState(lobby);
  }

  private closeLobby(lobby: Lobby, reason: LobbyClosedReason): void {
    if (lobby.hostGraceTimer) clearTimeout(lobby.hostGraceTimer);
    for (const [clientId, connId] of lobby.conns) {
      if (clientId !== lobby.hostId) this.opts.send(connId, { t: "closed", reason });
      const conn = this.conns.get(connId);
      if (conn) conn.code = null;
    }
    this.lobbies.delete(lobby.code);
    this.log(`[close]      ${lobby.code}`);
    this.opts.onLobbyClosed?.(lobby.code);
  }

  // ---------- teams & settings ----------

  private setReady(lobby: Lobby, team: Team, ready: boolean): void {
    if (lobby.phase === "playing") throw new GameError("Das Spiel läuft schon");
    team.ready = ready;
    this.broadcastState(lobby);
  }

  private freeColor(lobby: Lobby): number {
    const used = new Set([...lobby.teams.values()].map((t) => t.color));
    for (let i = 0; i < MAX_TEAMS; i++) {
      const color = (lobby.nextColor + i) % MAX_TEAMS;
      if (!used.has(color)) {
        lobby.nextColor = color + 1;
        return color;
      }
    }
    return 0;
  }

  private updateSettings(lobby: Lobby, patch: Partial<Settings>): void {
    if (lobby.phase !== "lobby") throw new GameError("Einstellungen nur vor Spielbeginn");
    const s = lobby.settings;
    const before = JSON.stringify(s);
    if (patch.winMode === "points" || patch.winMode === "rounds") s.winMode = patch.winMode;
    if (patch.targetPoints !== undefined) s.targetPoints = clampInt(patch.targetPoints, SETTINGS_LIMITS.targetPoints);
    if (patch.totalRounds !== undefined) s.totalRounds = clampInt(patch.totalRounds, SETTINGS_LIMITS.totalRounds);
    if (patch.answerTimeSec !== undefined) {
      s.answerTimeSec = clampInt(patch.answerTimeSec, SETTINGS_LIMITS.answerTimeSec);
    }
    if (patch.scoring === "either" || patch.scoring === "both" || patch.scoring === "split") {
      s.scoring = patch.scoring;
    }
    // Teams said "ready" to the old settings — they have to confirm the new ones.
    if (JSON.stringify(s) !== before) for (const team of lobby.teams.values()) team.ready = false;
    this.broadcastState(lobby);
  }

  // ---------- game flow ----------

  private startGame(lobby: Lobby): void {
    if (lobby.phase !== "lobby") throw new GameError("Spiel läuft schon");
    // An empty lobby may start: the host tries the app alone (teams can still join later).
    const active = [...lobby.teams.values()].filter((t) => t.connected);
    if (lobby.teams.size > 0 && active.length === 0) throw new GameError("Kein Team ist verbunden");
    if (active.some((t) => !t.ready)) throw new GameError("Noch nicht alle Teams sind bereit");
    lobby.phase = "playing";
    lobby.gameId = randomId();
    lobby.round = newRound();
    lobby.history = [];
    for (const team of lobby.teams.values()) {
      team.score = 0;
      team.ready = false; // "ready" after the game means "play again"
    }
    this.log(`[game]       ${lobby.code} started`);
    this.broadcastState(lobby);
  }

  private finishGame(lobby: Lobby): void {
    if (lobby.phase !== "playing") throw new GameError("Kein Spiel aktiv");
    if (skipRound(lobby.round)) this.recordRound(lobby);
    lobby.phase = "finished";
    this.log(`[game]       ${lobby.code} finished`);
    this.broadcastState(lobby);
  }

  /** Back to the waiting lobby. Teams that pressed "Weiter" on the results stay ready. */
  private restartGame(lobby: Lobby): void {
    lobby.phase = "lobby";
    lobby.round = newRound();
    lobby.history = [];
    for (const team of lobby.teams.values()) team.score = 0;
    // Teams that left during the game can go now.
    for (const team of [...lobby.teams.values()]) if (!team.connected) lobby.teams.delete(team.id);
    this.broadcastState(lobby);
  }

  private startRound(lobby: Lobby, song: unknown): void {
    if (lobby.phase !== "playing") throw new GameError("Spiel läuft nicht");
    const { round } = lobby;
    if (round.phase === "open" || round.phase === "answering") throw new GameError("Runde läuft noch");
    if (this.isDecided(lobby)) throw new GameError("Das Spiel ist entschieden");
    startRound(round, sanitizeSong(song));
    this.log(`[round]      ${lobby.code} #${round.number} open`);
    this.broadcastState(lobby);
  }

  private buzz(lobby: Lobby, team: Team): void {
    if (lobby.phase !== "playing") throw new GameError("Spiel läuft nicht");
    const buzzer = { teamId: team.id, name: team.name };
    const rejection = tryBuzz(lobby.round, buzzer, Date.now(), lobby.settings.answerTimeSec * 1000);
    if (rejection) {
      this.log(`[buzz]       ${lobby.code} ${team.name} rejected: ${rejection}`);
      throw new GameError(rejectionText(rejection));
    }
    this.log(`[buzz]       ${lobby.code} ${team.name} — first`);
    this.broadcast(lobby, { t: "buzzed", buzzer });
    this.broadcastState(lobby);
  }

  private judge(lobby: Lobby, rawPoints: unknown): void {
    const max = lobby.settings.scoring === "split" ? 2 : 1;
    const points = typeof rawPoints === "number" ? Math.round(rawPoints) : NaN;
    if (!(points >= 0 && points <= max)) throw new GameError("Ungültige Punktzahl");
    const outcome: Outcome = points > 0 ? "correct" : "wrong";
    const result = resolveAnswer(lobby.round, outcome, points, this.activeTeamIds(lobby));
    if (!result) throw new GameError("Niemand antwortet gerade");
    const team = lobby.teams.get(result.buzzer.teamId);
    if (team) team.score += result.points;
    this.log(`[answer]     ${lobby.code} ${result.buzzer.name}: ${outcome} -> ${lobby.round.phase}`);
    if (lobby.round.phase === "resolved") this.recordRound(lobby);
    this.broadcast(lobby, { t: "result", result });
    this.broadcastState(lobby);
  }

  private undo(lobby: Lobby): void {
    if (lobby.phase !== "playing") throw new GameError("Spiel läuft nicht");
    const { round } = lobby;
    const wasResolved = round.phase === "resolved";
    const result = undoJudgment(round);
    if (!result) throw new GameError("Nichts zum Rückgängigmachen");
    const team = lobby.teams.get(result.buzzer.teamId);
    if (team) team.score -= result.points;
    if (wasResolved && lobby.history.at(-1)?.number === round.number) lobby.history.pop();
    this.log(`[undo]       ${lobby.code} ${result.buzzer.name}: ${result.outcome} taken back`);
    this.broadcast(lobby, { t: "undone", result });
    this.broadcastState(lobby);
  }

  private skip(lobby: Lobby): void {
    if (!skipRound(lobby.round)) throw new GameError("Keine laufende Runde");
    this.recordRound(lobby);
    this.broadcastState(lobby);
  }

  private recordRound(lobby: Lobby): void {
    const { round } = lobby;
    const won = round.pointsAwarded > 0 && round.buzzer;
    lobby.history.push({
      number: round.number,
      song: round.song,
      winnerTeamId: won ? round.buzzer!.teamId : null,
      points: round.pointsAwarded,
    });
  }

  /** Teams that could still buzz: connected. */
  private activeTeamIds(lobby: Lobby): string[] {
    return [...lobby.teams.values()].filter((t) => t.connected).map((t) => t.id);
  }

  /** Win condition reached between rounds (never while a song is running). */
  private isDecided(lobby: Lobby): boolean {
    const { round, settings } = lobby;
    if (lobby.phase !== "playing" || round.phase === "open" || round.phase === "answering") return false;
    if (settings.winMode === "rounds") return round.number >= settings.totalRounds;
    return [...lobby.teams.values()].some((t) => t.score >= settings.targetPoints);
  }

  // ---------- output ----------

  private toState(lobby: Lobby): LobbyState {
    return {
      code: lobby.code,
      hostId: lobby.hostId,
      gameId: lobby.gameId,
      phase: lobby.phase,
      settings: { ...lobby.settings },
      teams: [...lobby.teams.values()].map((t) => ({ ...t })),
      round: toRoundState(lobby.round, Date.now()),
      history: [...lobby.history],
      decided: this.isDecided(lobby),
    };
  }

  private broadcastState(lobby: Lobby): void {
    this.broadcast(lobby, { t: "state", state: this.toState(lobby) });
  }

  private broadcast(lobby: Lobby, msg: ServerMessage): void {
    for (const connId of lobby.conns.values()) this.opts.send(connId, msg);
  }

  private log(line: string): void {
    this.opts.log?.(line);
  }
}

function requireTeam(team: Team | undefined): Team {
  if (!team) throw new GameError("Nur für Teams");
  return team;
}

function rejectionText(rejection: BuzzRejection): string {
  switch (rejection) {
    case "not-open":
      return "Runde läuft gerade nicht";
    case "locked-out":
      return "Dein Team ist für diese Runde gesperrt";
    case "too-late":
      return "Zu spät — ein anderes Team war schneller";
  }
}

function sanitizeSong(song: unknown): Round["song"] {
  if (typeof song !== "object" || song === null) return null;
  const s = song as Record<string, unknown>;
  return {
    title: String(s.title ?? "").slice(0, 200),
    artist: String(s.artist ?? "").slice(0, 200),
    coverUrl: typeof s.coverUrl === "string" ? s.coverUrl : null,
  };
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function clampInt(value: unknown, { min, max }: { min: number; max: number }): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : min;
  return Math.min(max, Math.max(min, n));
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}
