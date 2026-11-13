# Programmablauf

Stand: 13.11.2026. Grundlage ist Leifs Beschreibung des gewünschten Ablaufs (Soll) inklusive der Entscheidungen aus der zweiten Runde. Die Umsetzungsschritte 1–5 (Abschnitt 5) sind im Code auf `feat/full-roadmap` umgesetzt; auf echten Handys ist das noch nicht getestet. Offen ist nur die Funktion Profilbilder (kommt später).

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Teams | **Ein Gerät = ein Team.** Wie viele Leute davor sitzen, ist der App egal. Beim Beitreten gibt man nur den Teamnamen ein |
| Antwort-Timer | **Nur Info, keine Spielregel.** Läuft nach dem Buzz ab, Hintergrund verläuft grün → gelb → rot und bleibt bei 0 rot. Der Host bewertet ab dem Buzz jederzeit, auch nach Ablauf |
| Anzeige beim Buzz | Buzzer-Team: **großer** Timer. Andere Teams: Buzzer ausgegraut, **kleiner** Timer. Host: Timer als Info + Richtig/Falsch |
| Nach der Bewertung | Kurze Animation auf allen Geräten. Falsch: Team gesperrt (grauer Buzzer), die Buzzer der anderen werden wieder farbig |
| Musiksteuerung | Host bestimmt selbst, wann die Musik läuft: Play, Pause und ein **Wiedergabe-Slider** zum Zurückspringen |
| Song-Auswahl | Wunsch: Songs direkt in der App aus Spotify auswählen. Mindestens: Playlist wählen (siehe Abschnitt 4) |
| Siegbedingung | Einstellbar. **Standard: Punkteziel** (wer zuerst X Punkte hat). Alternativ feste Rundenzahl |
| Einstellungen | Nur der Host bearbeitet sie (in der Wartelobby). Teams sehen sie **nur an**, kompakt und schön aufbereitet |
| Buzzer öffnen | Mit dem **ersten Play** des Hosts. Ein gewählter, aber noch nicht gestarteter Song öffnet die Buzzer nicht |
| Musik nach „falsch“ | Läuft nach der Animation **automatisch** weiter |
| Rückgängig | Nur die **letzte** Bewertung, solange der nächste Song noch nicht läuft |
| Auflösung | Nach jeder Runde sehen alle Teams Titel, Interpret und **Cover** |
| Profilbilder | Eigene Bilder von Leif, kommt **später**. Bis dahin bleibt es bei der Teamfarbe |

## 1. Soll-Ablauf

Die Farben zeigen, wie weit der Code schon passt:

- 🟩 **grün**: so umgesetzt
- 🟨 **gelb**: umgesetzt, aber anders als jetzt gewünscht
- 🟥 **rot**: fehlt noch
- ⬜ **grau gestrichelt**: kommt später (nicht Teil der jetzigen Umsetzung)

```mermaid
flowchart TD
    start([App starten]) --> home["Startbildschirm<br/>Spiel hosten · Spiel joinen · ⚙️"]
    home -->|"⚙️"| appSettings[Allgemeine Einstellungen]

    %% Host
    home -->|Spiel hosten| lobbyOpen["Lobby aktiv<br/>Code + QR-Code sichtbar"]
    lobbyOpen --> hostWait["Wartelobby Host<br/>Teams sehen, Einstellungen bearbeiten,<br/>Musik wählen"]

    %% Team
    home -->|Spiel joinen| joinChoice{"Wie beitreten?<br/>QR-Code · 4-stelliger Code"}
    joinChoice --> teamName["Teamnamen eingeben<br/>(ein Gerät = ein Team)"]
    teamName --> avatar["Zufälliges Profilbild zuweisen<br/>(später, eigene Bilder)"]
    avatar --> teamWait["Wartelobby Team<br/>alle Teams sehen,<br/>Einstellungen nur ansehen, Ready drücken"]

    %% Start
    hostWait --> ready{Alle Teams ready?}
    teamWait --> ready
    ready -->|nein| hostWait
    ready -->|"ja → Host startet"| pick["Host wählt Song<br/>(Spotify in der App)"]

    %% Runde
    pick --> play["Host startet Musik<br/>Play · Pause · Slider<br/>Buzzer offen"]
    play -->|Team buzzert| buzz["Musik pausiert,<br/>Buzzer-Sound beim Host,<br/>Effekt auf dem Team-Handy"]
    buzz --> answering["Antwortphase<br/>Buzzer-Team: großer Timer, grün → gelb → rot<br/>andere Teams: grauer Buzzer, kleiner Timer<br/>Host: Timer + Richtig / Falsch"]
    answering --> judge{"Host bewertet<br/>jederzeit, auch nach Timer-Ende"}
    judge -->|richtig| point["Punkt für das Team<br/>Animation + Sound,<br/>Auflösung mit Titel, Interpret, Cover"]
    judge -->|falsch| locked["Animation, Team gesperrt (grauer Buzzer),<br/>andere Buzzer wieder farbig,<br/>Musik läuft automatisch weiter"]
    point -.->|verklickt: rückgängig| judge
    locked -.->|verklickt: rückgängig| judge
    locked --> anyLeft{Noch ungesperrte Teams?}
    anyLeft -->|ja| play
    anyLeft -->|nein| noPoint["Runde vorbei, kein Punkt<br/>Auflösung mit Titel, Interpret, Cover"]

    %% Spielende
    point --> gameOver{"Siegbedingung erreicht?<br/>Standard: Punkteziel<br/>alternativ: Rundenzahl"}
    noPoint --> gameOver
    gameOver -->|nein| pick
    gameOver -->|ja| victory[Siegesanimation beim Gewinnerteam]
    victory --> again[Alle drücken „Weiter“]
    again --> hostWait
    again --> teamWait

    classDef ok fill:#c8f2d4,stroke:#2e8b57,color:#111
    classDef diff fill:#fff1b8,stroke:#c9a400,color:#111
    classDef missing fill:#ffd0d0,stroke:#c0392b,color:#111
    classDef later fill:#eeeeee,stroke:#999,stroke-dasharray:5 5,color:#555
    class start,home,appSettings,lobbyOpen,buzz,point,anyLeft,noPoint ok
    class hostWait,joinChoice,teamName,teamWait,pick,play,answering,judge,locked,gameOver,victory,again,ready ok
    class avatar later
```

## 2. Zustandsautomat einer Runde

### Soll

Gegenüber der alten Version fallen zwei Regeln weg bzw. kommen dazu: Der Timer beendet die Antwortphase **nicht** mehr, und der Host kann seine letzte Bewertung **zurücknehmen**. So ist es jetzt in `app/src/engine/round.ts` umgesetzt.

```mermaid
stateDiagram-v2
    [*] --> idle: Spiel gestartet
    idle --> open: Host wählt Song und drückt Play (Buzzer gehen auf)
    open --> answering: erster Buzz (Server-Empfangszeit), Musik pausiert
    answering --> resolved: Host - richtig → Punkt
    answering --> open: Host - falsch → Team gesperrt, Musik läuft automatisch weiter
    answering --> resolved: Host - falsch → alle Teams gesperrt
    open --> resolved: Host überspringt
    resolved --> answering: Host - rückgängig
    open --> answering: Host - rückgängig (nach „falsch“)
    resolved --> idle: Siegbedingung nicht erreicht
    resolved --> [*]: Siegbedingung erreicht → Siegerehrung

    note right of answering
        Timer läuft nur als Anzeige.
        Bei 0 bleibt er rot, die Phase ändert sich nicht.
    end note
    note left of resolved
        Rückgängig nur für die letzte Bewertung,
        solange der nächste Song nicht läuft.
        Alle Teams sehen Titel, Interpret und Cover.
    end note
```

### Vorher (zum Vergleich)

So entschied die Engine vor dem Umbau:

```mermaid
stateDiagram-v2
    [*] --> idle: Spiel gestartet
    idle --> open: Host startet Song (Musik + Buzzer gleichzeitig)
    open --> answering: erster Buzz
    answering --> resolved: richtig → Punkt
    answering --> open: falsch / Timeout → Team gesperrt
    answering --> resolved: falsch / Timeout → alle gesperrt
    open --> resolved: Host überspringt
    resolved --> open: nächster Song
    resolved --> [*]: letzte Runde → Siegerehrung
```

## 3. Was sich im Code ändern musste

Alle Punkte sind umgesetzt (außer den Profilbildern, die kommen später).

### Engine (`app/src/engine/`)

| Änderung | Umfang |
|---|---|
| **Ein Gerät = ein Team:** Spieler und Team zusammenlegen. `team:create`/`team:join` und die Einstellung „max. Teamgröße“ entfallen, beim Beitreten wird der Teamname übergeben | groß, betrifft fast alle Screens |
| **Timer ohne Folgen:** automatischer Timeout entfällt, Restzeit wird nur noch angezeigt (darf negativ bzw. 0 werden) | klein |
| **Rückgängig:** letzte Bewertung zurücknehmen (Punkte abziehen, Sperre aufheben), solange der nächste Song nicht gestartet ist | mittel |
| **Ready-Status** pro Team, Start erst wenn alle bereit | klein |
| **Siegbedingung** Punkteziel oder Rundenzahl als Einstellung | klein |
| **„Weiter“ nach Spielende:** alle bestätigen, dann zurück in die Wartelobby (ließe sich mit dem Ready-Status lösen) | klein |

### App

| Änderung | Umfang |
|---|---|
| Beitreten: nur Teamname. Code-Eingabe **ohne IP**: die App sucht die Lobby mit dem Code per mDNS im WLAN | mittel |
| Team-Wartelobby: Einstellungen als schöne Info-Karte, Ready-Button, Profilbild | mittel |
| Buzzer-Screen: großer Timer mit Farbverlauf grün → gelb → rot für das Buzzer-Team, ausgegrauter Buzzer + kleiner Timer für die anderen, Animation nach der Bewertung | mittel |
| Host-Spiel-Screen: Song wählen und Play sind getrennt (erstes Play öffnet die Buzzer), Pause/Slider, automatisches Weiterspielen nach „falsch“, Rückgängig-Button | mittel |
| Spotify-Auswahl in der App (siehe Abschnitt 4) | groß |
| Auflösung mit Titel, Interpret und Cover | ✅ schon vorhanden |
| ~~Profilbilder~~: kommt später, Leif liefert eigene Bilder | später |

## 4. Eingebettete Spotify-Oberfläche?

**Die echte Spotify-Oberfläche lässt sich nicht einbetten:**
- Das **Web Playback SDK** (Spotify im Browser) läuft offiziell nur in Desktop-Browsern. In einer WebView auf dem Handy fehlt der Kopierschutz (DRM), den Spotify zum Abspielen braucht.
- Der **Web-Player** `open.spotify.com` leitet auf Handys zur Spotify-App um.
- Das **Spotify-Embed-Widget** (wie auf Webseiten) zeigt nur einzelne Songs oder Playlists an, ohne Suchen und Stöbern, und spielt ohne Login nur 30-Sekunden-Vorschauen.

**Was geht und sich fast genauso anfühlt:** Eine **eigene Musik-Ansicht in der App**, gebaut auf der Spotify Web API, die wir ohnehin schon nutzen:
- eigene Playlists durchblättern, Lieblingssongs, Suche (mit Cover, Titel, Interpret)
- einen **einzelnen Song antippen**, und er wird für die nächste Runde gewählt. Auch „zufällig aus Playlist“ bleibt als Option.
- Play, Pause und Slider über die Spotify-Connect-Befehle (`play`, `pause`, `seek`, Fortschritt per `GET /me/player`). Das funktioniert, weil der Host Premium hat.

Abgespielt wird weiterhin in der Spotify-App im Hintergrund, die Bedienung passiert komplett in unserer App. Einziger Unterschied zum „echten“ Spotify: Es sieht aus wie unsere App, nicht wie Spotify. Das verlangen Spotifys Design-Richtlinien sogar, nachbauen dürfen wir die Spotify-Oberfläche nicht, nur Logo und Quellenhinweis zeigen.

## 5. Umsetzungsreihenfolge

Alle Fragen zum Konzept sind geklärt. Geplante Reihenfolge, weil die späteren Schritte auf den früheren aufbauen:

1. ✅ **Engine:** ein Gerät = ein Team, Timer ohne Folgen, Buzzer öffnen erst mit Play, Rückgängig, Ready-Status, Siegbedingung (Punkteziel/Rundenzahl). Dazu die Tests anpassen. Die Screens sind so weit nachgezogen, dass alles funktioniert (Teamname beim Beitreten, Bereit-Button, Rückgängig, Siegbedingung in den Einstellungen), aber noch ohne das neue Design.
2. ✅ **Beitreten und Wartelobby:** Teamname statt Spielername, Code-Eingabe ohne IP (mDNS), Ready-Button, Einstellungen als Info-Karte für Teams.
3. ✅ **Spielablauf-Screens:** Buzzer-Screen mit großem/kleinem Timer und Farbverlauf, Host-Screen mit getrenntem Song-Wählen und Play, Pause/Slider, Rückgängig.
4. ✅ **Spotify-Auswahl in der App:** Playlists, Lieblingssongs und Suche durchblättern, einzelnen Song wählen.
5. ✅ **Spielende:** Siegesanimation auf den Handys der Gewinner, Platzierung für alle anderen, „Weiter“ für alle, zurück in die Wartelobby.
6. **Später:** Profilbilder mit Leifs eigenen Bildern.
