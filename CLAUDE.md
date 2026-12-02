# Erkennst du den Song — Projektkontext

## Über das Projekt

Eine plattformübergreifende Mobile-App für das Partyspiel "Erkennst du den Song". Alle Spieler sitzen im gleichen Raum, ein Host steuert das Spiel und spielt Songs über einen Bluetooth-Lautsprecher ab, die anderen nutzen ihre Handys als Buzzer.

### Spielablauf

- Ein Host erstellt eine Lobby; andere treten per QR-Code, Link oder Code bei.
- Jedes beitretende Handy ist ein Team (mehrere Leute teilen sich ein Handy). Teams melden sich bereit.
- Host konfiguriert Einstellungen (Siegbedingung Punkteziel/Rundenzahl, Antwortzeit, Bewertungsmodus).
- Pro Runde wählt der Host einen Song (einzeln oder per Zufall) und spielt ihn auf seinem Gerät ab (an Bluetooth-Lautsprecher gekoppelt); erst sein Play öffnet die Buzzer.
- Spieler drücken auf ihrem Handy den Buzzer, sobald sie glauben, den Song zu kennen. Das Handy spielt einen Buzzer-Sound ab.
- Der erste Buzzer sperrt alle anderen. Das buzzende Team hat eine festgelegte Zeit, Songtitel und/oder Interpret zu nennen.
- Der Host bewertet die Antwort (richtig/falsch). Bei "richtig" gibt es Animation und Sound auf allen Geräten. Bei "falsch" wird das Team für diese Runde gesperrt, andere können weiterraten.

## Tech-Stack

### Frontend (App)

**React Native mit Expo**, Sprache: **TypeScript**.

Begründung:
- Cross-Platform für iOS und Android aus einer Codebase.
- Größtes Ökosystem unter den Cross-Platform-Frameworks; sehr gute Spotify-SDK-Unterstützung.
- TypeScript ist universell einsetzbar (auch fürs Backend), gute Lernkurve aus C++/Python-Hintergrund.
- Expo erleichtert das Setup und Live-Testing auf echten Geräten.

Phase 1 fokussiert auf Android, iOS folgt später (benötigt Mac und Apple Developer Account).

### Backend (Server)

**TypeScript-Spiel-Engine + schlichtes WebSocket-Protokoll (JSON pro Frame).**

- Die Engine (`app/src/engine/`) ist transportunabhängig und läuft **eingebettet auf dem Host-Handy**: TCP-Server via `react-native-tcp-socket` + eigener minimaler WebSocket-Server (`app/src/net/wsServer.ts`, RFC 6455).
- Warum kein Socket.IO mehr: Auf dem Handy gibt es kein Node.js, Socket.IO-Server läuft dort nicht. WebSocket-*Clients* haben dagegen alle Handys/Browser eingebaut, und ein WebSocket-Server ist auf rohem TCP gut 250 Zeilen.
- `server/` ist ein Node.js-Dev-Server (`ws`-Library), der dieselbe Engine importiert — für Entwicklung, Browser-Testseiten und Expo Go.
- Protokoll: `{t: "<typ>", rid?, ...}`; Requests mit `rid` bekommen `{t:"ack", rid, ok, data|error}` (Request/Response wie früher Socket.IO-Acks). Definiert in `app/src/engine/protocol.ts`.

### IDE

**WebStorm** (JetBrains).

- Kostenlos über JetBrains Student Pack mit Uni-E-Mail (Esslingen oder Gdańsk).
- Alternativ: kostenlose Non-Commercial-Lizenz von JetBrains.
- Nicht IntelliJ Ultimate — WebStorm ist gleichwertig für JS/TS, ohne Java-Ballast.

## Architektur

### Konnektivitäts-Modell

**Lokales WLAN — Host fungiert als Server.**

Alle Geräte (Host + Spieler) sind im gleichen WLAN. Der Host startet beim Erstellen einer Lobby einen lokalen Server-Prozess auf seinem Handy. Spieler verbinden sich per QR-Code oder Code direkt mit der lokalen IP des Hosts.

**Discovery:** mDNS/Bonjour (Service-Typ `_erkennstdudensong._tcp`, ein Service pro Lobby, Code im TXT-Record) für Auto-Discovery im lokalen Netz (`react-native-zeroconf`; Dev-Server via `bonjour-service`). Der QR-Code beim Host ist ein **Web-Link** `http://<ip>:<port>/join?code=<code>` (`app/src/net/links.ts`): Die Handykamera öffnet ihn im Browser, der eingebettete Server liefert dort den **Browser-Buzzer** aus (`app/src/net/buzzerPage.ts`, eine HTML-Datei ohne Build, gleiches Protokoll). So können Spieler ohne App mitspielen, auch auf dem iPhone. Der In-App-Scanner versteht denselben Link; auf Android bietet die Webseite „In der App öffnen“ (`erkennstdudensong://join?host=…&port=…&code=…`) und den APK-Download an. Das alte Format `lobby://<ip>:<port>/<code>` wird weiterhin akzeptiert.
- **Rejoin im Browser:** `clientId` und aktuelle Lobby (Code, Teamname, Host) liegen in `localStorage`. Tab zu, Handy gesperrt, WLAN weg → beim erneuten Öffnen des Links bzw. beim Aufwachen der Seite tritt sie automatisch mit derselben `clientId` wieder bei (gleiches Team, gleiche Punkte). `wsServer.ts` beantwortet dafür einfache HTTP-GETs über den `http`-Handler.

**Begründung dieser Wahl:**
- Latenz im lokalen WLAN: 3–15 ms typisch — für Buzzer-Logik mehr als ausreichend.
- Funktioniert ohne Internet (außer Spotify, das braucht Internet).
- Kein UX-Bruch durch manuelles Hotspot-Aktivieren oder WLAN-Wechsel.
- Realistisch: Bei einer Party zuhause/WG ist immer ein WLAN da.

**Verworfene Alternativen:**
- **Host-Hotspot:** Weder iOS noch Android erlauben Apps, programmatisch einen Personal Hotspot zu starten. User müsste manuell aktivieren — UX-Bruch.
- **Google Nearby Connections:** Android-zentrisch; iOS-Support nur über BLE und sehr langsam. Kein Cross-Platform.
- **Wi-Fi Aware (NAN):** Apple unterstützt es seit iOS 19 (WWDC 2025), aber Cross-Platform-Implementierung ist 2026 noch unausgereift; kaum Library-Support in React Native. Möglicherweise spätere Ergänzung, aber nicht für v1.
- **Cloud-Server:** Funktional OK, aber Leif legt Wert auf lokales Setup wegen Unabhängigkeit von Internet-Latenz.

### Buzzer-Race-Condition: Server-seitige Entscheidung

Der Server entscheidet anhand der **Empfangszeit** der Buzzer-Pakete, wer zuerst war. Keine Client-Zeitstempel.

**Begründung:**
- Im selben WLAN ist die Latenz pro Client praktisch gleich (±2 ms Variation).
- Server-Empfangszeit ist die "Single Source of Truth", kein Cheating-Angriffsvektor durch manipulierte Client-Zeitstempel.
- Standardansatz aller kommerziellen Buzzer-Quiz-Anbieter.

### Zeitsynchronisation (optional, später)

**gPTP / IEEE 802.1AS wird *nicht* eingesetzt.** Auf Standard-Smartphone-WLAN-Stacks gibt es keine Hardware-Timestamps und keine Layer-2-API für Apps. Eine echte gPTP-Implementierung ist auf dieser Plattform nicht möglich.

Falls später eine gemeinsame Zeitbasis gebraucht wird (z.B. für synchrone Animations-Starts auf allen Spielergeräten), wird ein **leichter SNTP-ähnlicher Sync** implementiert: Server schickt periodisch Zeit-Pakete, Clients berechnen Offset. Genauigkeit ±5–20 ms — ausreichend für Animations-Sync, aber **nicht** für Buzzer-Entscheidung.

## Spotify-Integration

**Status:** ✅ Implementiert (`app/src/spotify/`, `app/src/host/Music.tsx`), auf echtem Gerät noch zu testen.

**Wichtige Einschränkungen (Stand 2026):**
- Spotify-API erfordert für Playback-Endpunkte ein **Premium-Konto**. In unserem Konzept reicht es, dass *der Host* Premium hat — die Spieler buzzern nur und brauchen kein Premium.
- Im Februar 2026 hat Spotify Developer Mode auf 5 Test-User pro App reduziert; Extended Quota erfordert eine registrierte Firma mit 250.000 MAU. Dieses Projekt bleibt damit realistisch ein Hobby-Projekt für Freundeskreis, kein App-Store-Release.
- Einige Endpunkte (Top-Artist-Tracks, neue Releases, Bulk-Metadaten) wurden entfernt.

**Implementierung:** Das Web Playback SDK läuft nur im Browser, nicht in React Native. Stattdessen steuert die App per **Web API + Spotify Connect** die Spotify-App auf dem Host-Handy (`PUT /me/player/play|pause`). Login per OAuth Authorization Code + **PKCE** (`expo-auth-session`, kein Client-Secret in der App); Tokens in `expo-secure-store`. Eingebaute Client-ID (`DEFAULT_SPOTIFY_CLIENT_ID` in `app/src/storage.ts`, Leifs Spotify-App); Hosts müssen dort unter „User Management“ freigeschaltet sein (max. 5). In den Einstellungen optional eigene Client-ID.
- Song-Quellen: eigene/kollaborative Playlists (`/playlists/{id}/items`), Lieblingssongs (`/me/tracks`), Suche mit Filtern (`year:1980-1989`, `genre:…`; max. 10 pro Seite → mehrere Seiten). Gefolgte fremde Playlists liefern seit Feb 2026 keine Inhalte mehr.
- Auswahl: Musik-Screen öffnet Songlisten (`MusicTracksScreen`): Song antippen = als Nächstes (vorne in die Warteschlange), **nach rechts wischen = hinten in die Warteschlange** (wie Spotify, `host/SwipeToQueue.tsx`, PanResponder ohne Gesture-Lib), oder ganze Liste als Zufalls-Pool. Die Warteschlange (`upNext` in `Music.tsx`) lässt sich auch während einer laufenden Runde füllen; bei einem Buzz springt die App automatisch zur Spielleitung zurück. Gespielte Songs werden markiert.
- Ablauf: Host merkt Song vor (nur er sieht ihn), Play startet die Musik (zufälliger Startpunkt oder Anfang), dann `round:start` mit Songinfo. Server hält die Songinfo geheim, bis die Runde `resolved` ist. Wiedergabe-Leiste mit Play/Pause, ±10 s und Slider (`seek`, eigener Slider ohne native Lib). Beim Buzz pausiert die Musik automatisch, nach „falsch“ läuft sie nach der Animation weiter.

**Fallback:** Ohne Spotify spielt der Host Musik aus beliebiger Quelle und startet Runden per Knopf (ohne Songinfo).

## Repo-Struktur

Monorepo. **`server/` ist npm-Workspace, `app/` ist eigenständig** (eigene `node_modules`, eigenes Lockfile). Grund: Expo's Metro-Bundler kommt mit npm-Workspaces nicht out-of-the-box klar; der Aufwand für `metro.config.js`-Anpassungen lohnt sich für ein Solo-Projekt nicht.

Die Spiel-Engine liegt in `app/src/engine/`, weil sie in Produktion im Host-Handy läuft. `server/` importiert sie per relativem Pfad (`../../app/src/engine/game`) und führt TypeScript direkt mit `tsx` aus (kein Build). `app/src/engine/` und `app/src/net/` haben je eine `package.json` mit `"type": "module"`, damit Node/tsx die Dateien als ESM lädt — Metro ignoriert das.

```
erkennst-du-den-song/
├── CLAUDE.md
├── README.md
├── package.json          ← Workspaces: ["server"]; dev/start/test/typecheck
├── server/               ← Node-Dev-Server (npm-Workspace)
│   ├── src/index.ts      ← express (statische Testseiten) + ws + Engine + bonjour-service
│   ├── public/           ← host.html, player.html, client.js (Browser-Testclient)
│   └── test/             ← node:test — Engine, WebSocket-Server, End-to-End-Host-Stack
└── app/                  ← React Native + Expo (standalone)
    ├── App.tsx           ← Fonts, Provider, state-getriebene Navigation
    ├── app.json / eas.json
    ├── assets/sounds/    ← generiert von scripts/generate-sounds.mjs
    └── src/
        ├── engine/       ← protocol.ts (Wire-Protokoll), game.ts (GameServer), round.ts (pure Runden-Logik)
        ├── net/          ← wsServer.ts (WebSocket + einfaches HTTP auf rohem TCP), GameClient.ts (Client mit Acks + Reconnect), links.ts (Join-Links), buzzerPage.ts (Browser-Buzzer)
        ├── host/         ← HostServer.ts (eingebetteter Server + mDNS-Publish), Music.tsx (Spotify-Steuerung)
        ├── spotify/      ← auth.ts (PKCE), api.ts (Web API)
        ├── screens/      ← Home, Join, Scan, PlayerLobby, Buzzer, HostLobby, HostGame, MusicSource, Results, History, Settings
        ├── GameConnection.tsx ← Context: Verbindung, Rolle (Host/Spieler), Lobby-State, Events
        ├── discovery.ts  ← mDNS-Lobby-Browser
        ├── history.ts    ← Spielverlauf-Cache (AsyncStorage)
        ├── native.ts     ← Erkennung Expo Go / verfügbare Native-Module, lazy require
        ├── theme.ts, ui.tsx, effects.tsx ← Design-System, Bausteine, Animationen (Konfetti, Buzzer)
        └── sound.ts, storage.ts, useCountdown.ts
```

GitHub-Repo: <https://github.com/LeifKa/erkennst-du-den-song-app>. Branch `main`.

## Spielregeln im Code

Gewünschter Ablauf, Entscheidungen und Umsetzungsplan: `docs/programmablauf.md` (Mermaid-Diagramme).

- **Teams:** **Ein Gerät = ein Team** (Team-ID = `clientId` des Handys). Beim Beitreten wird nur der Teamname eingegeben (eindeutig, max. 8 Teams). Wie viele Leute sich ein Handy teilen, ist der App egal. Nachzügler dürfen einem laufenden Spiel beitreten.
- **Ready:** Host kann erst starten, wenn alle verbundenen Teams bereit sind. Eine Lobby ganz ohne Teams darf starten (Testspiel, wird nicht im Verlauf gespeichert). Einstellungsänderung setzt Ready zurück. Nach dem Spiel = „Weiter“; `game:restart` bringt alle zurück in die Lobby, Ready bleibt erhalten.
- **Phasen:** Spiel `lobby → playing → finished`; Runde `idle → open → answering → resolved`. `round:start` (mit dem ersten Play des Hosts) öffnet die Buzzer. Erster Buzz sperrt alle anderen (Event-Loop = Empfangsreihenfolge, kein Lock nötig). Falsch → Team für die Runde gesperrt; sind alle aktiven Teams gesperrt → `resolved`.
- **Antwortzeit ist nur Anzeige:** kein automatischer Timeout, der Host bewertet ab dem Buzz jederzeit, auch nach Ablauf. `round:undo` nimmt die letzte Bewertung zurück (bis zum nächsten Buzz oder Song).
- **Einstellungen:** Siegbedingung (`points`: zuerst X Punkte – Standard, `rounds`: feste Rundenzahl), Antwortzeit, Bewertungsmodus (`either`: Titel oder Interpret = 1 P., `both`: beides nötig = 1 P., `split`: je Teil 1 P.). `LobbyState.decided` = Siegbedingung erreicht → keine neuen Runden.
- **Identität ohne Account:** Pro Installation eine zufällige `clientId` (AsyncStorage). Reconnect mit derselben ID → gleiches Team mit Punkten. Host-Verbindungsabbruch: 60 s Gnadenfrist, dann wird die Lobby geschlossen.
- **Spielverlauf:** Jedes Gerät speichert beendete (und abgebrochene, mit ≥1 Runde) Spiele lokal: Teams, Punkte, Songs. Max. 50 Einträge.

## Roadmap

1. **Phase 1 — Backend-Prototyp:** ✅ Erledigt.
2. **Phase 2 — Mobile App (Android):** ✅ Code fertig.
   - **2a/2b:** ✅ Expo-App, Lobby-Codes, Join-Screen, Navigation.
   - **Buzzer-Sperre:** ✅ (jetzt pro Team).
   - **2c:** ✅ Team-Management, Host-Einstellungen, Punkte, Spielende mit Siegerehrung.
   - **2d:** ✅ mDNS-Discovery + QR-Code (Anzeige beim Host, Scanner per `expo-camera`, Deep Link). Braucht Development Build.
3. **Phase 3 — Spotify-Integration:** ✅ Code fertig (siehe oben). Auf echtem Gerät zu verifizieren.
4. **Phase 4 — Server-Embedding & iOS:** ✅ Server eingebettet (Host-Handy). ✅ Polish: verspieltes Design (Fredoka, Candy-Farben, „3D“-Kanten), Konfetti, Buzzer-Animation, Sounds, Haptik. ⏳ iOS: Konfiguration vorhanden (Bonjour/Local-Network/Kamera in `app.json`), Build braucht Apple Developer Account (EAS Build in der Cloud geht ohne Mac).
5. **Phase 5 (optional):** Wi-Fi Aware oder Nearby Connections; SNTP-Sync für synchrone Animationen.

**Offene Risiken / auf Gerät testen:** `react-native-tcp-socket` ist laut React Native Directory nicht für die New Architecture getestet (läuft über den Interop-Layer). Falls Hosten auf dem Handy crasht: in `app.json` `"newArchEnabled": false` setzen und neu bauen (SDK 54 unterstützt das noch).

## Entwicklungs-Setup

- Node.js LTS (v22+). Auf diesem PC liegt Node nicht im PATH der Shell — `C:\Program Files\nodejs` voranstellen.
- WebStorm via JetBrains Student Pack.
- Tests: `npm test` (Root). Typecheck: `npm run typecheck`.
- Dev-Server: `npm run dev` aus Repo-Root. App: `cd app && npx expo start`.
- **Testtisch am Laptop:** `npm run dev` + `npm run web` (Expo Web, Port 8081), dann `http://localhost:3000/phones.html`: Host + Team-Handys als Handy-Rahmen nebeneinander, per Maus bedienbar. Jeder Rahmen hat `?device=<name>` → eigene `clientId` (Web: URL-Param, sonst `sessionStorage` pro Tab). Der Browser-Host hostet über den Dev-Server; `/info` liefert dessen WLAN-IP für den QR-Code, damit ein echtes Handy mitspielen kann (Windows-Firewall muss Node auf Port 3000 erlauben). Spotify im Browser braucht die Redirect-URI aus den Einstellungen (mit `127.0.0.1` öffnen) im Spotify-Dashboard.
- Expo Go reicht für Spieler-Flow und Hosten über den Dev-Server. Für Hosten auf dem Handy, mDNS und Spotify-Login: Development Build (`cd app && npm run build:dev`, EAS Cloud-Build — lokal ist kein Android SDK installiert).
- **Verteilung Android:** Fester Link auf die neueste APK: `https://github.com/LeifKa/erkennst-du-den-song-app/releases/latest/download/erkennst-du-den-song.apk` (in der App unter Einstellungen → App weitergeben als QR-Code). Neue APK per GitHub Action `.github/workflows/android-release.yml` (manuell unter Actions starten oder Tag `apk-*` pushen): baut Profil `preview` auf EAS, legt ein GitHub-Release an. Braucht Repo-Secret `EXPO_TOKEN` und ein öffentliches Repo. iOS-App nur mit Apple Developer Program (TestFlight); iPhone-Spieler nutzen den Browser-Buzzer.
- **OTA-Updates:** `expo-updates` mit Channels (`development`/`preview`/`production`), `runtimeVersion: appVersion`. JS-Änderungen verteilen: `cd app && npm run update` (Channel `preview`). Neuer Build nur bei nativen Änderungen oder neuer `version` in `app.json`.
- **Hinweis:** Globales `expo-cli` ist seit 2023 deprecated. Stattdessen `npx create-expo-app` zum Scaffolden und `npx expo …` für projektinterne Befehle.

## Hintergrundinfo zu Leif

- Cybernetics-Studium, sehr gut in C++, ordentlich in Python, **kein** JavaScript-Vorwissen.
- Lernziel des Projekts: TypeScript/React Native als Industry Standard, Cross-Platform-Mobile-Entwicklung, lokale Netzwerk-Architektur.
- Bevorzugt strukturierte Erklärungen mit "Warum"-Begründung, nicht nur "Wie".
- Erasmus-Semester in Gdańsk; Projekt ist Nebenprojekt während des Semesters.
