# Erkennst du den Song — Projektkontext

## Über das Projekt

Eine plattformübergreifende Mobile-App für das Partyspiel "Erkennst du den Song". Alle Spieler sitzen im gleichen Raum, ein Host steuert das Spiel und spielt Songs über einen Bluetooth-Lautsprecher ab, die anderen nutzen ihre Handys als Buzzer.

### Spielablauf

- Ein Host erstellt eine Lobby; andere treten per QR-Code, Link oder Code bei.
- Spieler organisieren sich in Teams.
- Host konfiguriert Einstellungen (Teamgröße, Anzahl Runden, Antwortzeit, Bewertungsmodus).
- Pro Runde wählt der Host einen Song und spielt ihn auf seinem Gerät ab (an Bluetooth-Lautsprecher gekoppelt).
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

**Node.js + TypeScript + Socket.IO**.

- Gleiche Sprache wie Frontend → ein Sprachwechsel weniger.
- Socket.IO ist Standard für Echtzeit-Kommunikation per WebSocket.
- Läuft als lokaler Server **auf dem Host-Gerät** (siehe Konnektivität unten).

### IDE

**WebStorm** (JetBrains).

- Kostenlos über JetBrains Student Pack mit Uni-E-Mail (Esslingen oder Gdańsk).
- Alternativ: kostenlose Non-Commercial-Lizenz von JetBrains.
- Nicht IntelliJ Ultimate — WebStorm ist gleichwertig für JS/TS, ohne Java-Ballast.

## Architektur

### Konnektivitäts-Modell

**Lokales WLAN — Host fungiert als Server.**

Alle Geräte (Host + Spieler) sind im gleichen WLAN. Der Host startet beim Erstellen einer Lobby einen lokalen Server-Prozess auf seinem Handy. Spieler verbinden sich per QR-Code oder Code direkt mit der lokalen IP des Hosts.

**Discovery:** mDNS/Bonjour (Service-Typ `_erkennstdudensong._tcp`) für Auto-Discovery im lokalen Netz. QR-Code mit `lobby://<host-ip>:<port>/<lobby-code>` als primärer Beitrittsweg.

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

**Status:** Phase 3 (nach Grundprototyp).

**Wichtige Einschränkungen (Stand 2026):**
- Spotify-API erfordert für Playback-Endpunkte ein **Premium-Konto**. In unserem Konzept reicht es, dass *der Host* Premium hat — die Spieler buzzern nur und brauchen kein Premium.
- Im Februar 2026 hat Spotify Developer Mode auf 5 Test-User pro App reduziert; Extended Quota erfordert eine registrierte Firma mit 250.000 MAU. Dieses Projekt bleibt damit realistisch ein Hobby-Projekt für Freundeskreis, kein App-Store-Release.
- Einige Endpunkte (Top-Artist-Tracks, neue Releases, Bulk-Metadaten) wurden entfernt.

**Implementierung:** Web Playback SDK auf dem Host-Gerät; Host autorisiert sich per OAuth gegen Spotify, App steuert Wiedergabe und holt Metadaten (Titel, Interpret, Cover) für Anzeige und Bewertung.

**Fallback (offen):** Lokale MP3-Dateien oder YouTube-IDs als Song-Quelle, falls Spotify-Restriktionen zu einschränkend werden.

## Repo-Struktur

Monorepo. **`server/` ist npm-Workspace, `app/` ist eigenständig** (eigene `node_modules`, eigenes Lockfile). Grund: Expo's Metro-Bundler kommt mit npm-Workspaces nicht out-of-the-box klar; der Aufwand für `metro.config.js`-Anpassungen lohnt sich für ein Solo-Projekt nicht.

```
erkennst-du-den-song/
├── CLAUDE.md           ← diese Datei
├── README.md
├── package.json        ← Workspaces: ["server"]
├── server/             ← Node.js + Socket.IO Backend (npm-Workspace)
│   ├── src/
│   │   ├── index.ts    ← HTTP + Socket.IO + statische Test-Pages
│   │   ├── lobby.ts    ← Lobby-Verwaltung (Codes, Spieler), in-memory
│   │   ├── round.ts    ← Runden-Zustandsautomat (Buzzer-Sperre), pur, ohne Sockets
│   │   └── types.ts
│   ├── public/         ← host.html, player.html (Browser-Testclient)
│   ├── package.json
│   └── tsconfig.json
└── app/                ← React Native + Expo Frontend (standalone)
    ├── App.tsx         ← Provider + React Navigation (Native Stack)
    ├── src/
    │   ├── GameConnection.tsx ← Context: Socket + Lobby-Mitgliedschaft (überlebt Screen-Wechsel)
    │   ├── screens/    ← JoinScreen, BuzzerScreen
    │   ├── storage.ts  ← AsyncStorage-Helper für Server-URL + Name
    │   ├── types.ts    ← Kopie der Event-Typen aus server/src/types.ts (synchron halten!)
    │   └── useCountdown.ts
    ├── app.json
    ├── package.json
    └── tsconfig.json
```

GitHub-Repo: <https://github.com/LeifKa/Erkennst_du_den_Song-App>. Branch `main`. Server läuft im Dev-Modus auf dem Entwicklungs-PC; in Produktion wird er als Bundle in die Host-App eingebettet (Phase 4).

## Roadmap

1. **Phase 1 — Backend-Prototyp:** ✅ Erledigt. Server (Node.js + Socket.IO + TypeScript) + Browser-Testclient (`server/public/host.html`, `player.html`) für End-to-End-Buzzer-Tests. Lobby-Codes, Teams und Punktezählung sind noch Stubs.
2. **Phase 2 — Mobile App (Android):** 🚧 In Arbeit. React Native + Expo.
   - **2a:** ✅ Expo-Scaffold (`app/`, blank-typescript) + Buzzer-Screen (persistierte Server-URL + Name + BUZZ-Button), End-to-End mit Phase-1-Server.
   - **2b:** ✅ Lobby-Codes server-seitig (4 Zeichen, ohne 0/O/1/I/L; Socket.IO-Room pro Lobby); Join-Screen mit Code vor Buzzer-Screen; React Navigation, Screen-Auswahl state-getrieben (`lobby ? Buzzer : Join`). Host-Rolle läuft vorerst nur über `host.html`.
     - Protokoll: `lobby:create` (ack → code), `lobby:join {code,name}` (ack → LobbyState), `lobby:leave`, `lobby:buzz`; Server sendet `lobby:state`, `lobby:buzz:accepted`, `lobby:closed` (Host weg → Lobby gelöscht).
   - **Buzzer-Sperre:** ✅ Runden-Phasen `idle → open → answering → resolved`. Erster Buzz sperrt alle anderen (Node-Event-Loop verarbeitet Pakete strikt nacheinander in Empfangsreihenfolge → kein Lock nötig). Antwortzeit 10 s (`ANSWER_TIME_MS`, später Host-Einstellung), Ablauf zählt als falsch. Falsch → Spieler für die Runde gesperrt, Buzzer wieder offen; sind alle gesperrt → `resolved`. Host-Events: `round:start`, `round:judge {correct}`; Server sendet `round:result` + Rundenzustand in `lobby:state`. Restzeit wird relativ (`answerRemainingMs`) gesendet, da Uhren nicht synchron. Sperre gilt vorerst **pro Spieler**, mit 2c pro Team.
   - **2c:** Team-Management (Beitritt zu Team, Anzeige aller Teams).
   - **2d:** mDNS-Discovery (`_erkennstdudensong._tcp`) + QR-Code-Beitritt (ersetzt manuelle URL-Eingabe). Vermutlich nicht in Expo Go enthalten → Wechsel auf Expo Development Build.
3. **Phase 3 — Spotify-Integration:** OAuth-Flow für Host, Playback-Steuerung, Metadaten-Anzeige.
4. **Phase 4 — Server-Embedding & iOS:** Server in App embedden, iOS-Build, Polish (Animationen, Sounds).
5. **Phase 5 (optional):** Wi-Fi Aware oder Nearby Connections für Internet-unabhängiges Setup; SNTP-Sync für synchrone Animationen.

## Entwicklungs-Setup

- Node.js LTS (v22+).
- WebStorm via JetBrains Student Pack.
- Expo Go App auf Test-Handy (Android) für Live-Testing — aus Play Store installieren.
- Backend starten: `npm run dev` aus Repo-Root. App-Dev-Server: `cd app && npx expo start`. Beide auf demselben WLAN wie das Test-Handy.
- **Hinweis:** Globales `expo-cli` ist seit 2023 deprecated. Stattdessen `npx create-expo-app` zum Scaffolden und `npx expo …` für projektinterne Befehle.

## Hintergrundinfo zu Leif

- Cybernetics-Studium, sehr gut in C++, ordentlich in Python, **kein** JavaScript-Vorwissen.
- Lernziel des Projekts: TypeScript/React Native als Industry Standard, Cross-Platform-Mobile-Entwicklung, lokale Netzwerk-Architektur.
- Bevorzugt strukturierte Erklärungen mit "Warum"-Begründung, nicht nur "Wie".
- Erasmus-Semester in Gdańsk; Projekt ist Nebenprojekt während des Semesters.
