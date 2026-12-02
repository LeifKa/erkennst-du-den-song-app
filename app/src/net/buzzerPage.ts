import { APP_DOWNLOAD_URL, APP_SCHEME } from "./links";

// The browser buzzer: one self-contained HTML page (no build step, no assets),
// served by the game server at /join?code=ABCD — on the host phone by the
// embedded server (host/HostServer.ts), on the PC by the dev server.
//
// Why: only the host needs the app (embedded server, Spotify). Players just
// buzz, and every phone has a browser — iPhones too, without an App Store.
//
// It speaks the same protocol as the app (engine/protocol.ts): WebSocket back
// to the server it was loaded from, JSON per frame, requests with `rid`.
//
// Rejoin: the page keeps a client id and the current lobby (code + team name)
// in localStorage. Closing the tab, locking the phone or losing WiFi for a
// moment does not lose the team: reopening the link (or the page waking up)
// joins again with the same client id, and the engine hands back the same
// team with its points — exactly like the app's reconnect.
//
// Written as plain ES5-ish JS inside String.raw, so: no backticks and no
// dollar-brace in the page code below (both would end/interpolate the TS string).

const PALETTE = [
  ["#2F6BFF", "#FFFFFF"],
  ["#FFC928", "#2A2100"],
  ["#14B8A6", "#04312C"],
  ["#7C4DFF", "#FFFFFF"],
  ["#2DB563", "#062B15"],
  ["#5CC8FF", "#06293D"],
  ["#B6DE45", "#1E2A00"],
  ["#1F2B5C", "#FFFFFF"],
]; // = teamPalette in theme.ts (theme.ts imports React Native, so it can't be imported here)

const CONFIG = JSON.stringify({ palette: PALETTE, scheme: APP_SCHEME, download: APP_DOWNLOAD_URL });

export const BUZZER_PAGE_HTML = String.raw`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#FFFFFF">
<title>Erkennst du den Song – Buzzer</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='44' fill='%23E3202E'/></svg>">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;700&display=swap" media="print" onload="this.media='all'">
<style>
:root { --ink:#17171C; --muted:#6C6E7A; --surface:#F3F3F6; --primary:#E3202E; --primary-dark:#B8141F; --team:#FFFFFF; --team-ink:#17171C; }
* { box-sizing:border-box; -webkit-tap-highlight-color:transparent; }
html, body { margin:0; }
body { font-family:Fredoka, ui-rounded, "SF Pro Rounded", system-ui, sans-serif; background:var(--team); color:var(--team-ink);
  transition:background .3s, color .3s; -webkit-user-select:none; user-select:none; touch-action:manipulation; }
main { max-width:480px; margin:0 auto; min-height:100vh; min-height:100dvh; display:flex; flex-direction:column; gap:14px;
  padding:max(20px, env(safe-area-inset-top)) 18px max(24px, env(safe-area-inset-bottom)); }
[hidden] { display:none !important; }
h1 { font-size:30px; margin:12px 0 0; font-weight:700; text-align:center; }
p { margin:0; }
.muted { color:var(--muted); }
.center { text-align:center; }
.code { font-size:52px; letter-spacing:12px; font-weight:700; text-align:center; margin-right:-12px; }
label { font-weight:500; font-size:16px; }
input { font:inherit; font-size:22px; padding:14px 16px; border-radius:14px; border:0; background:var(--surface); color:var(--ink);
  width:100%; -webkit-user-select:text; user-select:text; outline-color:var(--primary); }
.btn { font:inherit; font-weight:700; font-size:20px; padding:15px 18px; border:0; border-radius:999px; background:var(--primary);
  color:#fff; box-shadow:0 5px 0 var(--primary-dark); cursor:pointer; width:100%; }
.btn:active:not(:disabled) { transform:translateY(4px); box-shadow:0 1px 0 var(--primary-dark); }
.btn.light { background:#fff; color:var(--ink); box-shadow:0 5px 0 rgba(0,0,0,.2); }
.btn.ghost { background:transparent; box-shadow:none; color:inherit; opacity:.75; font-weight:500; font-size:16px; padding:10px; }
.btn:disabled { opacity:.5; }
.err { color:var(--primary); min-height:1.3em; text-align:center; font-weight:500; }
.foot { margin-top:auto; display:flex; flex-direction:column; gap:10px; text-align:center; font-size:15px; }
.foot a { color:inherit; font-weight:500; }
.top { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.team { font-size:24px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pill { background:rgba(255,255,255,.88); color:var(--ink); border-radius:999px; padding:6px 14px; font-size:18px; font-weight:700; flex:none; }
.status { font-size:26px; font-weight:700; text-align:center; min-height:2.6em; display:flex; align-items:center; justify-content:center; line-height:1.2; }
.buzzwrap { display:flex; justify-content:center; padding:6px 0 14px; }
#buzz { width:min(74vw, 300px); aspect-ratio:1; border-radius:50%; border:6px solid rgba(255,255,255,.9);
  background:radial-gradient(circle at 35% 30%, #FF6A72, var(--primary) 62%); color:#fff; font:inherit; font-size:42px; font-weight:700;
  box-shadow:0 14px 0 var(--primary-dark), 0 22px 30px rgba(0,0,0,.25); cursor:pointer; touch-action:manipulation; }
#buzz.pressed { transform:translateY(10px); box-shadow:0 4px 0 var(--primary-dark), 0 8px 14px rgba(0,0,0,.25); }
#buzz:disabled { background:#D7D8DE; box-shadow:0 14px 0 #B5B6BD; color:#8A8B94; }
.count { font-size:60px; font-weight:700; text-align:center; line-height:1; }
.card { background:rgba(255,255,255,.92); color:var(--ink); border-radius:22px; padding:14px 16px; }
.song { text-align:center; font-size:17px; }
.song b { display:block; font-size:22px; }
.teams { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.teams li { display:flex; align-items:center; gap:10px; font-size:17px; }
.teams .dot { width:16px; height:16px; border-radius:50%; flex:none; }
.teams .name { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.teams .me { font-weight:700; }
.teams .off { opacity:.45; }
.conn { position:fixed; top:0; left:0; right:0; background:var(--ink); color:#fff; text-align:center; padding:10px; font-size:15px; z-index:5; }
.flash { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; text-align:center; padding:24px;
  font-size:44px; font-weight:700; color:#fff; z-index:4; animation:pop .3s ease-out; }
.flash.correct { background:rgba(19,160,90,.95); }
.flash.wrong { background:rgba(227,32,46,.95); }
.flash.turn { background:rgba(23,23,28,.92); }
@keyframes pop { from { transform:scale(1.15); opacity:0; } to { transform:none; opacity:1; } }
.confetti { position:fixed; top:-24px; width:10px; height:16px; z-index:6; pointer-events:none; animation:fall linear forwards; }
@keyframes fall { to { transform:translateY(115vh) rotate(720deg); } }
</style>
</head>
<body>
<div class="conn" id="conn" hidden>Verbindung zum Host wird wiederhergestellt …</div>
<div class="flash" id="flash" hidden></div>

<main id="join">
  <h1>🎵 Erkennst du den Song</h1>
  <div id="codeShown">
    <p class="center muted">Lobby</p>
    <div class="code" id="codeText"></div>
  </div>
  <div id="codeAsk">
    <label for="codeInput">Lobby-Code</label>
    <input id="codeInput" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD">
  </div>
  <label for="name">Euer Teamname</label>
  <input id="name" maxlength="24" autocomplete="off" placeholder="z. B. Die Ohrwürmer">
  <button class="btn" id="joinBtn">Beitreten</button>
  <p class="err" id="joinErr"></p>
  <div class="foot">
    <p class="muted" id="hint">Läuft direkt im Browser – keine App nötig.</p>
    <a id="openApp" hidden>Ihr habt die App? Hier öffnen</a>
    <a id="getApp" hidden>Android-App herunterladen</a>
  </div>
</main>

<main id="play" hidden>
  <div class="top">
    <div class="team" id="teamName"></div>
    <div class="pill" id="score"></div>
  </div>
  <div class="status" id="status"></div>
  <div class="count" id="count" hidden></div>
  <div class="buzzwrap" id="buzzWrap"><button id="buzz">BUZZ!</button></div>
  <button class="btn light" id="readyBtn" hidden></button>
  <div class="card song" id="song" hidden></div>
  <div class="card"><ul class="teams" id="teams"></ul></div>
  <div class="foot"><button class="btn ghost" id="leaveBtn">Lobby verlassen</button></div>
</main>

<script>
(function () {
  "use strict";
  var CONFIG = ` + CONFIG + String.raw`;
  var params = new URLSearchParams(location.search);
  // ?device=… gives a browser tab its own identity (test table on the laptop, like the app).
  var KEY = "erkennstdudensong" + (params.get("device") ? ":" + params.get("device") : "");
  var store = load();
  if (!store.clientId) {
    store.clientId = "w" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    save();
  }
  var me = store.clientId;
  var codeFromUrl = (params.get("code") || "").toUpperCase();
  // A saved lobby only counts for the same lobby on the same host.
  var session = store.session && store.session.code === codeFromUrl && store.session.host === location.host ? store.session : null;

  var ws = null, rid = 0, pending = {}, retries = 0, retryTimer = null;
  var state = null, receivedAt = 0, joining = null, flashTimer = null;
  var view = "join";
  var HINT = "Läuft direkt im Browser – keine App nötig.";

  function $(id) { return document.getElementById(id); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
  function setSession(s) { session = s; store.session = s; save(); }

  // ---------- connection ----------

  function connect() {
    clearTimeout(retryTimer);
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    var sock = new WebSocket("ws://" + location.host);
    ws = sock;
    sock.onopen = function () {
      retries = 0;
      if (joining) doJoin(joining, false);
      else if (session) doJoin(session.name, true);
    };
    sock.onmessage = function (e) {
      var msg;
      try { msg = JSON.parse(e.data); } catch (x) { return; }
      if (msg.t === "ack") {
        var done = pending[msg.rid];
        delete pending[msg.rid];
        if (done) done(msg);
      } else onEvent(msg);
    };
    sock.onclose = function () {
      if (ws !== sock) return;
      ws = null;
      var waiting = pending;
      pending = {};
      for (var k in waiting) waiting[k]({ ok: false, error: "Verbindung zum Host getrennt" });
      if (session) {
        // Keep trying while we belong to a lobby: WiFi hiccup, phone was locked, host app restarting.
        $("conn").hidden = false;
        retryTimer = setTimeout(connect, Math.min(5000, 500 + retries++ * 1000));
      } else if (joining) {
        joining = null;
        $("joinErr").textContent = "Host nicht erreichbar. Seid ihr im selben WLAN?";
        $("joinBtn").disabled = false;
      }
    };
  }

  /** Sends a request; resolves with the ack. A request that gets no answer kills a half-dead socket. */
  function request(msg, timeoutMs) {
    return new Promise(function (resolve) {
      if (!ws || ws.readyState !== 1) return resolve({ ok: false, error: "Keine Verbindung zum Host" });
      var id = ++rid;
      var sock = ws;
      msg.rid = id;
      pending[id] = resolve;
      sock.send(JSON.stringify(msg));
      setTimeout(function () {
        if (!pending[id]) return;
        delete pending[id];
        resolve({ ok: false, error: "Keine Antwort vom Host" });
        if (ws === sock) sock.close();
      }, timeoutMs || 5000);
    });
  }

  function doJoin(name, auto) {
    request({ t: "lobby:join", code: lobbyCode(), name: name, clientId: me }).then(function (res) {
      $("hint").textContent = HINT;
      if (res.ok) {
        joining = null;
        store.lastName = name;
        setSession({ code: lobbyCode(), name: name, host: location.host });
        $("conn").hidden = true;
        $("joinErr").textContent = "";
        setState(res.data);
        view = "play";
      } else if (auto) {
        if (/Verbindung|Antwort/.test(res.error)) return; // socket problem: onclose retries
        setSession(null);
        view = "join";
        $("conn").hidden = true;
        $("joinErr").textContent = "Wieder beitreten ging nicht: " + res.error;
      } else {
        joining = null;
        $("joinErr").textContent = res.error;
      }
      $("joinBtn").disabled = false;
      render();
    });
  }

  function lobbyCode() { return codeFromUrl || $("codeInput").value.trim().toUpperCase(); }

  function onEvent(msg) {
    if (msg.t === "state") setState(msg.state);
    else if (msg.t === "buzzed") {
      if (msg.buzzer.teamId === me) showFlash("turn", "Ihr seid dran!<br><small>Sagt eure Antwort</small>", 1500);
    } else if (msg.t === "result") {
      var r = msg.result, mine = r.buzzer.teamId === me;
      if (r.outcome === "correct") {
        showFlash("correct", mine ? "Richtig! 🎉<br>+" + r.points : esc(r.buzzer.name) + " hat's!", mine ? 2200 : 1500);
        if (mine) { confetti(); sound("correct"); vibrate([60, 60, 120]); }
      } else if (mine) {
        showFlash("wrong", "Leider falsch", 1600);
        sound("wrong");
        vibrate(300);
      }
    } else if (msg.t === "undone") {
      hideFlash();
    } else if (msg.t === "closed") {
      setSession(null);
      state = null;
      view = "join";
      $("joinErr").textContent = msg.reason === "kicked" ? "Der Host hat euch aus der Lobby entfernt." : "Der Host hat die Lobby geschlossen.";
    }
    render();
  }

  function setState(s) { state = s; receivedAt = Date.now(); }

  // Mobile browsers freeze background tabs and may leave a dead socket behind.
  // Coming back: reconnect, or re-join on the open socket (refreshes the state,
  // and the timeout in request() drops the socket if it is in fact dead).
  function wake() {
    if (document.visibilityState !== "visible" || !session) return;
    if (ws && ws.readyState === 1) doJoin(session.name, true);
    else connect();
  }
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("pageshow", wake);
  window.addEventListener("online", wake);

  // ---------- user actions ----------

  $("joinBtn").onclick = function () {
    unlockAudio();
    var name = $("name").value.trim();
    if (lobbyCode().length !== 4) { $("joinErr").textContent = "Der Lobby-Code hat 4 Zeichen"; return; }
    if (!name) { $("joinErr").textContent = "Gebt euch einen Teamnamen"; $("name").focus(); return; }
    $("joinErr").textContent = "";
    $("joinBtn").disabled = true;
    joining = name;
    if (ws && ws.readyState === 1) doJoin(name, false);
    else connect();
  };
  $("name").onkeydown = function (e) { if (e.key === "Enter") $("joinBtn").onclick(); };

  $("readyBtn").onclick = function () {
    var mine = myTeam();
    request({ t: "team:ready", ready: !(mine && mine.ready) });
  };

  $("leaveBtn").onclick = function () {
    if (!confirm("Lobby wirklich verlassen?")) return;
    request({ t: "lobby:leave" });
    setSession(null);
    state = null;
    view = "join";
    render();
  };

  var buzzing = false;
  $("buzz").addEventListener("pointerdown", function (e) {
    e.preventDefault();
    if ($("buzz").disabled || buzzing) return;
    buzzing = true;
    unlockAudio();
    sound("buzz");
    vibrate(80);
    $("buzz").classList.add("pressed");
    setTimeout(function () { $("buzz").classList.remove("pressed"); buzzing = false; }, 250);
    request({ t: "buzz" }); // too late = someone else was faster; the state shows who
  });
  document.addEventListener("pointerdown", unlockAudio, { once: true });

  // ---------- rendering ----------

  function myTeam() {
    if (!state) return null;
    for (var i = 0; i < state.teams.length; i++) if (state.teams[i].id === me) return state.teams[i];
    return null;
  }

  function esc(s) {
    return String(s).split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;").split('"').join("&quot;");
  }

  function colorsOf(index) { return CONFIG.palette[index % CONFIG.palette.length]; }

  function render() {
    var playing = view === "play" && state;
    $("join").hidden = !!playing;
    $("play").hidden = !playing;
    if (!playing) {
      document.documentElement.style.setProperty("--team", "#FFFFFF");
      document.documentElement.style.setProperty("--team-ink", "#17171C");
      return;
    }
    var mine = myTeam();
    var c = mine ? colorsOf(mine.color) : ["#FFFFFF", "#17171C"];
    document.documentElement.style.setProperty("--team", c[0]);
    document.documentElement.style.setProperty("--team-ink", c[1]);
    document.querySelector("meta[name=theme-color]").setAttribute("content", c[0]);

    $("teamName").textContent = mine ? mine.name : "";
    $("score").textContent = (mine ? mine.score : 0) + (mine && mine.score === 1 ? " Punkt" : " Punkte");

    var r = state.round, phase = state.phase;
    var locked = r.lockedTeams.indexOf(me) >= 0;
    $("buzzWrap").hidden = phase !== "playing";
    $("buzz").disabled = !(phase === "playing" && r.phase === "open" && mine && !locked);
    $("readyBtn").hidden = phase === "playing" || !mine;
    $("readyBtn").textContent = mine && mine.ready ? "Bereit ✓  (zurücknehmen)" : phase === "finished" ? "Weiter" : "Wir sind bereit!";

    $("status").textContent = statusText(mine, locked);
    renderCountdown();

    var showSong = phase === "playing" && r.phase === "resolved" && r.song;
    $("song").hidden = !showSong;
    if (showSong) $("song").innerHTML = "Das war<b>" + esc(r.song.title) + "</b>" + esc(r.song.artist);

    var teams = state.teams.slice();
    if (phase !== "lobby") teams.sort(function (a, b) { return b.score - a.score; });
    $("teams").innerHTML = teams.map(function (t) {
      var cls = (t.id === me ? "me" : "") + (t.connected ? "" : " off");
      var right = phase === "lobby" || phase === "finished" ? (t.ready ? "✓" : "") : String(t.score);
      if (r.lockedTeams.indexOf(t.id) >= 0 && phase === "playing") right = "✗ " + right;
      return '<li class="' + cls + '"><span class="dot" style="background:' + colorsOf(t.color)[0] + '"></span>' +
        '<span class="name">' + esc(t.name) + '</span><span>' + right + "</span></li>";
    }).join("") || '<li class="muted">Noch keine Teams</li>';
  }

  function statusText(mine, locked) {
    var r = state.round;
    if (!mine) return "Ihr seid nicht mehr in der Lobby";
    if (state.phase === "lobby") return mine.ready ? "Bereit! Wartet auf die anderen …" : "Seid ihr bereit?";
    if (state.phase === "finished") {
      var best = state.teams.slice().sort(function (a, b) { return b.score - a.score; });
      if (!best.length) return "Spiel vorbei!";
      if (best.length > 1 && best[0].score === best[1].score) return "Spiel vorbei – Gleichstand!";
      return best[0].id === me ? "🏆 Ihr habt gewonnen!" : "Spiel vorbei – " + best[0].name + " gewinnt!";
    }
    if (r.phase === "idle") return "Der Host sucht den nächsten Song aus …";
    if (r.phase === "open") return locked ? "Ihr seid diese Runde raus" : "Hört gut hin …";
    if (r.phase === "answering") return r.buzzer && r.buzzer.teamId === me ? "Ihr seid dran!" : (r.buzzer ? r.buzzer.name : "") + " antwortet …";
    return state.decided ? "Entschieden! Gleich gibt's die Siegerehrung" : "Runde vorbei";
  }

  function renderCountdown() {
    var r = state && state.round;
    var show = r && state.phase === "playing" && r.phase === "answering" && r.answerRemainingMs !== null;
    $("count").hidden = !show;
    if (show) $("count").textContent = String(Math.ceil(Math.max(0, receivedAt + r.answerRemainingMs - Date.now()) / 1000));
  }
  setInterval(function () { if (view === "play") renderCountdown(); }, 200);

  function showFlash(kind, html, ms) {
    clearTimeout(flashTimer);
    $("flash").className = "flash " + kind;
    $("flash").innerHTML = html;
    $("flash").hidden = false;
    flashTimer = setTimeout(hideFlash, ms);
  }
  function hideFlash() { clearTimeout(flashTimer); $("flash").hidden = true; }
  $("flash").onclick = hideFlash;

  function confetti() {
    var colors = ["#E3202E", "#FFC928", "#2F6BFF", "#2DB563", "#7C4DFF", "#5CC8FF"];
    for (var i = 0; i < 60; i++) {
      var d = document.createElement("div");
      d.className = "confetti";
      d.style.left = Math.random() * 100 + "vw";
      d.style.background = colors[i % colors.length];
      d.style.animationDuration = 1.4 + Math.random() * 1.4 + "s";
      d.style.animationDelay = Math.random() * 0.3 + "s";
      document.body.appendChild(d);
      setTimeout(d.remove.bind(d), 3200);
    }
  }

  // ---------- sound & vibration (no files: synthesized) ----------

  var audio = null;
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!audio && AC) audio = new AC();
      if (audio && audio.state === "suspended") audio.resume();
    } catch (e) {}
  }
  function tone(freq, start, dur, type, vol) {
    if (!audio) return;
    var t = audio.currentTime + start, o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(audio.destination);
    o.start(t);
    o.stop(t + dur);
  }
  function sound(kind) {
    if (kind === "buzz") { tone(160, 0, 0.4, "square", 0.22); tone(107, 0, 0.4, "sawtooth", 0.18); }
    else if (kind === "correct") [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.09, 0.28, "triangle", 0.3); });
    else if (kind === "wrong") { tone(220, 0, 0.25, "sawtooth", 0.2); tone(155, 0.22, 0.45, "sawtooth", 0.2); }
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  // ---------- start ----------

  $("codeShown").hidden = !codeFromUrl;
  $("codeAsk").hidden = !!codeFromUrl;
  $("codeText").textContent = codeFromUrl;
  $("name").value = (session && session.name) || store.lastName || "";
  if (/Android/i.test(navigator.userAgent)) {
    var port = location.port || "80";
    if (codeFromUrl) {
      $("openApp").href = CONFIG.scheme + "://join?host=" + encodeURIComponent(location.hostname) + "&port=" + port + "&code=" + codeFromUrl;
      $("openApp").hidden = false;
    }
    $("getApp").href = CONFIG.download;
    $("getApp").hidden = false;
  }
  if (session) {
    $("joinErr").textContent = "";
    $("hint").textContent = "Verbinde wieder als „" + session.name + "“ …";
    $("joinBtn").disabled = true;
    connect();
  }
  render();
})();
</script>
</body>
</html>
`;
