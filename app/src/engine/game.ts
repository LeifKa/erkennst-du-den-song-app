import {
  DEFAULT_SETTINGS,
  SETTINGS_LIMITS,
  type ClientEnvelope,
  type ClientMessage,
  type LobbyClosedReason,
  type LobbyState,
  type Outcome,
  type PlayedRound,
  type Player,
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
  type BuzzRejection,
  type Round,
} from "./round";

// The game server, independent of how bytes travel. Whoever embeds it (Node
// dev server with the `ws` library, or the host phone with a raw TCP socket)
// reports connections, incoming text frames and disconnects, and gets
// outgoing messages through `send`. All rules live here and in round.ts.

// No 0/O, 1/I/L — codes get read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;
const MAX_NAME_LENGTH = 24;
const MAX_TEAMS = 8; // = size of the app's team color palette
const HOST_GRACE_MS = 60_000;

export interface GameServerOptions {
  send(connId: string, msg: ServerMessage): void;
  /** Closes a transport connection (used after kicking a player). */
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
  teams: Map<string, Team>;
  players: Map<string, Player>; // keyed by player (client) id
  round: Round;
  history: PlayedRound[];
  /** clientId -> connId of everyone currently connected (host included). */
  conns: Map<string, string>;
  answerTimer: ReturnType<typeof setTimeout> | null;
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
    const player = lobby.players.get(conn.clientId);
    if (!player) return;
    player.connected = false;
    this.abandonIfAnswering(lobby, player.id);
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
    const player = lobby.players.get(conn.clientId);

    switch (msg.t) {
      case "team:create":
        return this.createTeam(lobby, requirePlayer(player), str(msg.name));
      case "team:join":
        this.joinTeam(lobby, requirePlayer(player), str(msg.teamId));
        return null;
      case "buzz":
        this.buzz(lobby, requirePlayer(player));
        return null;
    }

    if (!isHost) throw new GameError("Nur der Host darf das");
    switch (msg.t) {
      case "host:settings":
        this.updateSettings(lobby, msg.settings ?? {});
        return null;
      case "host:kick":
        this.kick(lobby, str(msg.playerId));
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
      players: new Map(),
      round: newRound(),
      history: [],
      conns: new Map([[clientId, connId]]),
      answerTimer: null,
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
    if (!lobby) throw new GameError("Lobby nicht gefunden");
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

    if (clientId === lobby.hostId) {
      if (lobby.hostGraceTimer) clearTimeout(lobby.hostGraceTimer);
      lobby.hostGraceTimer = null;
      this.log(`[rejoin]     host -> ${lobby.code}`);
    } else {
      const name = rawName.trim().slice(0, MAX_NAME_LENGTH) || "Anonym";
      const existing = lobby.players.get(clientId);
      if (existing) {
        existing.connected = true;
        existing.name = name;
      } else {
        lobby.players.set(clientId, { id: clientId, name, teamId: null, connected: true });
      }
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
    this.removePlayer(lobby, clientId);
    this.log(`[leave]      ${clientId} <- ${lobby.code}`);
    this.broadcastState(lobby);
  }

  private removePlayer(lobby: Lobby, playerId: string): void {
    const player = lobby.players.get(playerId);
    if (!player) return;
    this.abandonIfAnswering(lobby, playerId);
    lobby.players.delete(playerId);
    this.pruneTeam(lobby, player.teamId);
  }

  private kick(lobby: Lobby, playerId: string): void {
    if (!lobby.players.has(playerId)) throw new GameError("Spieler nicht gefunden");
    const connId = lobby.conns.get(playerId);
    lobby.conns.delete(playerId);
    this.removePlayer(lobby, playerId);
    if (connId) {
      const conn = this.conns.get(connId);
      if (conn) conn.code = null;
      this.opts.send(connId, { t: "closed", reason: "kicked" });
      this.opts.drop?.(connId);
    }
    this.log(`[kick]       ${playerId} <- ${lobby.code}`);
    this.broadcastState(lobby);
  }

  private closeLobby(lobby: Lobby, reason: LobbyClosedReason): void {
    if (lobby.answerTimer) clearTimeout(lobby.answerTimer);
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

  private createTeam(lobby: Lobby, player: Player, rawName: string): { teamId: string } {
    this.assertCanPickTeam(lobby, player);
    const name = rawName.trim().slice(0, MAX_NAME_LENGTH);
    if (!name) throw new GameError("Teamname fehlt");
    if (lobby.teams.size >= MAX_TEAMS) throw new GameError(`Maximal ${MAX_TEAMS} Teams`);
    const taken = [...lobby.teams.values()].some((t) => t.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new GameError("Teamname ist schon vergeben");

    const team: Team = { id: randomId(), name, color: this.freeColor(lobby), score: 0 };
    lobby.teams.set(team.id, team);
    this.moveToTeam(lobby, player, team.id);
    this.log(`[team]       "${name}" created in ${lobby.code}`);
    this.broadcastState(lobby);
    return { teamId: team.id };
  }

  private joinTeam(lobby: Lobby, player: Player, teamId: string): void {
    if (player.teamId === teamId) return;
    this.assertCanPickTeam(lobby, player);
    if (!lobby.teams.has(teamId)) throw new GameError("Team nicht gefunden");
    const size = [...lobby.players.values()].filter((p) => p.teamId === teamId).length;
    if (size >= lobby.settings.maxTeamSize) throw new GameError("Team ist voll");
    this.moveToTeam(lobby, player, teamId);
    this.broadcastState(lobby);
  }

  /** During a game only latecomers without a team may pick one — no switching sides mid-game. */
  private assertCanPickTeam(lobby: Lobby, player: Player): void {
    if (lobby.phase !== "lobby" && player.teamId) throw new GameError("Teamwechsel nur vor Spielbeginn");
  }

  private moveToTeam(lobby: Lobby, player: Player, teamId: string): void {
    const oldTeam = player.teamId;
    player.teamId = teamId;
    this.pruneTeam(lobby, oldTeam);
  }

  /** Empty teams vanish before the game; during it they keep their score. */
  private pruneTeam(lobby: Lobby, teamId: string | null): void {
    if (!teamId || lobby.phase !== "lobby") return;
    const stillUsed = [...lobby.players.values()].some((p) => p.teamId === teamId);
    if (!stillUsed) lobby.teams.delete(teamId);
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
    if (patch.maxTeamSize !== undefined) s.maxTeamSize = clampInt(patch.maxTeamSize, SETTINGS_LIMITS.maxTeamSize);
    if (patch.totalRounds !== undefined) s.totalRounds = clampInt(patch.totalRounds, SETTINGS_LIMITS.totalRounds);
    if (patch.answerTimeSec !== undefined) {
      s.answerTimeSec = clampInt(patch.answerTimeSec, SETTINGS_LIMITS.answerTimeSec);
    }
    if (patch.scoring === "either" || patch.scoring === "both" || patch.scoring === "split") {
      s.scoring = patch.scoring;
    }
    this.broadcastState(lobby);
  }

  // ---------- game flow ----------

  private startGame(lobby: Lobby): void {
    if (lobby.phase !== "lobby") throw new GameError("Spiel läuft schon");
    if (this.activeTeamIds(lobby).length === 0) throw new GameError("Mindestens ein Team mit Spielern nötig");
    lobby.phase = "playing";
    lobby.gameId = randomId();
    lobby.round = newRound();
    lobby.history = [];
    for (const team of lobby.teams.values()) team.score = 0;
    this.log(`[game]       ${lobby.code} started`);
    this.broadcastState(lobby);
  }

  private finishGame(lobby: Lobby): void {
    if (lobby.phase !== "playing") throw new GameError("Kein Spiel aktiv");
    this.clearAnswerTimer(lobby);
    if (skipRound(lobby.round)) this.recordRound(lobby);
    lobby.phase = "finished";
    this.log(`[game]       ${lobby.code} finished`);
    this.broadcastState(lobby);
  }

  private restartGame(lobby: Lobby): void {
    this.clearAnswerTimer(lobby);
    lobby.phase = "lobby";
    lobby.round = newRound();
    lobby.history = [];
    for (const team of lobby.teams.values()) team.score = 0;
    // Teams that emptied during the game can go now.
    for (const teamId of [...lobby.teams.keys()]) this.pruneTeam(lobby, teamId);
    this.broadcastState(lobby);
  }

  private startRound(lobby: Lobby, song: unknown): void {
    if (lobby.phase !== "playing") throw new GameError("Spiel läuft nicht");
    const { round } = lobby;
    if (round.phase === "open" || round.phase === "answering") throw new GameError("Runde läuft noch");
    if (round.number >= lobby.settings.totalRounds) throw new GameError("Alle Runden gespielt");
    this.clearAnswerTimer(lobby);
    startRound(round, sanitizeSong(song));
    this.log(`[round]      ${lobby.code} #${round.number} open`);
    this.broadcastState(lobby);
  }

  private buzz(lobby: Lobby, player: Player): void {
    if (lobby.phase !== "playing") throw new GameError("Spiel läuft nicht");
    if (!player.teamId) throw new GameError("Tritt zuerst einem Team bei");
    const buzzer = { playerId: player.id, name: player.name, teamId: player.teamId };
    const answerMs = lobby.settings.answerTimeSec * 1000;
    const rejection = tryBuzz(lobby.round, buzzer, Date.now(), answerMs);
    if (rejection) {
      this.log(`[buzz]       ${lobby.code} ${player.name} rejected: ${rejection}`);
      throw new GameError(rejectionText(rejection));
    }
    this.log(`[buzz]       ${lobby.code} ${player.name} — first`);
    lobby.answerTimer = setTimeout(() => this.finishAnswer(lobby, "timeout", 0), answerMs);
    this.broadcast(lobby, { t: "buzzed", buzzer });
    this.broadcastState(lobby);
  }

  private judge(lobby: Lobby, rawPoints: unknown): void {
    if (lobby.round.phase !== "answering") throw new GameError("Niemand antwortet gerade");
    const max = lobby.settings.scoring === "split" ? 2 : 1;
    const points = typeof rawPoints === "number" ? Math.round(rawPoints) : NaN;
    if (!(points >= 0 && points <= max)) throw new GameError("Ungültige Punktzahl");
    this.finishAnswer(lobby, points > 0 ? "correct" : "wrong", points);
  }

  private finishAnswer(lobby: Lobby, outcome: Outcome, points: number): void {
    this.clearAnswerTimer(lobby);
    const result = resolveAnswer(lobby.round, outcome, points, this.activeTeamIds(lobby));
    if (!result) return;
    const team = lobby.teams.get(result.buzzer.teamId);
    if (team) team.score += result.points;
    this.log(`[answer]     ${lobby.code} ${result.buzzer.name}: ${outcome} -> ${lobby.round.phase}`);
    if (lobby.round.phase === "resolved") this.recordRound(lobby);
    this.broadcast(lobby, { t: "result", result });
    this.broadcastState(lobby);
  }

  private skip(lobby: Lobby): void {
    this.clearAnswerTimer(lobby);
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

  private abandonIfAnswering(lobby: Lobby, playerId: string): void {
    if (lobby.round.phase === "answering" && lobby.round.buzzer?.playerId === playerId) {
      this.clearAnswerTimer(lobby);
      abandonAnswer(lobby.round);
    }
  }

  private clearAnswerTimer(lobby: Lobby): void {
    if (lobby.answerTimer) clearTimeout(lobby.answerTimer);
    lobby.answerTimer = null;
  }

  /** Teams that could still buzz: at least one connected member. */
  private activeTeamIds(lobby: Lobby): string[] {
    const ids = new Set<string>();
    for (const p of lobby.players.values()) if (p.connected && p.teamId) ids.add(p.teamId);
    return [...ids];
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
      players: [...lobby.players.values()].map((p) => ({ ...p })),
      round: toRoundState(lobby.round, Date.now()),
      history: [...lobby.history],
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

function requirePlayer(player: Player | undefined): Player {
  if (!player) throw new GameError("Nur für Spieler");
  return player;
}

function rejectionText(rejection: BuzzRejection): string {
  switch (rejection) {
    case "not-open":
      return "Runde läuft gerade nicht";
    case "locked-out":
      return "Dein Team ist für diese Runde gesperrt";
    case "too-late":
      return "Zu spät — jemand anderes war schneller";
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
