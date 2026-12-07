# PDF Crawler

Ein Node.js-Projekt zum Crawlen von Webseiten, Finden von PDF-Links und Herunterladen bzw. Auswerten von PDF-Dateien.

## Projektstruktur

- `src/` - Quellcode
  - `index.js` - Einstiegspunkt der Anwendung
  - `crawler.js` - Logik zum Crawlen und Suchen von PDFs
  - `downloader.js` - Logik zum Herunterladen von PDFs
  - `watcher.js` - Regelmäßige Suche nach Watchlist-Begriffen und Telegram-Alarme
- `watchlist.json` - Begriffe, nach denen gesucht werden soll
- `downloads/` - Standardordner für heruntergeladene PDFs

## Installation

```bash
npm install
```

## Starten

Entwicklungsmodus mit automatischem Neustart:
```bash
npm run dev
```

Produktionsmodus:
```bash
npm start
```

### ALDI Nord Prospekte crawlen

```bash
npm start
```

Optional können URL und Ausgabeordner angegeben werden:

```bash
npm start -- --url https://www.aldi-nord.de/prospekte/aldi-aktuell.html --output ./downloads --text-output ./downloads/text
```

Die Textdateien werden unter `downloads/text` abgelegt. Eine Übersicht mit den
Quell-URLs und erzeugten Dateien steht in `downloads/manifest.json`.

### Telegram-Watcher

Suchbegriffe werden in `watchlist.json` eingetragen:

```json
{
  "terms": ["Kaffee", "Olivenöl", "Waschmittel"]
}
```

Trage Token und Chat-ID in die lokale Datei `.env` im Projektordner ein:

```env
TELEGRAM_BOT_TOKEN=dein-bot-token
TELEGRAM_CHAT_ID=deine-chat-id
# Optional:
# ALDI_PROSPECT_URL=https://www.aldi-nord.de/prospekte.html
```

Die `.env`-Datei wird beim Start des Watchers automatisch geladen und ist durch
`.gitignore` vom Git-Tracking ausgeschlossen. Danach starten:

```bash
npm run watch
```

Der Watcher prüft sofort beim Start und anschließend alle 6 Stunden. Für jeden
Prospekt, der Begriffe aus der Watchlist enthält, wird bei jedem Prüflauf eine
Telegram-Nachricht gesendet. Der Watcher läuft im Vordergrund; mit `Ctrl+C` wird
er beendet.

Falls Telegram einen HTTP-400-Fehler meldet, zeigt der Watcher nun auch die
Telegram-Fehlerbeschreibung an. Bei `chat not found` zuerst den Bot im Zielchat
mit `/start` aktivieren und die `TELEGRAM_CHAT_ID` in `.env` prüfen.

### Watcher mit Docker starten

Voraussetzung: Docker mit Docker Compose. Stelle sicher, dass `.env` und
`watchlist.json` ausgefüllt sind, und starte den Container im Projektordner:

```bash
docker compose up -d --build
```

Logs anzeigen und den Container beenden:

```bash
docker compose logs -f
docker compose down
```

Der Container startet nach einem Neustart automatisch wieder. `.env` und
`watchlist.json` werden zur Laufzeit read-only unter `/app/config` eingebunden,
nicht in das Image kopiert. Nach einer Watchlist-Änderung den Container neu
starten, damit die Begriffe neu geladen werden.

Für einen Linux-/Unraid-Docker-Host gibt es außerdem das Bash-Script
`create_container.sh`. Im Projektordner auf dem Docker-Host ausführen:

```bash
bash create_container.sh
```

Das Script baut das Image aus dem lokalen Projekt und erstellt den Container
`aldi-prospect-watcher`. Der Konfigurationsordner wird als read-only Volume nach
`/app/config` eingebunden. Watchlist und `.env` liegen persistent unter
`/mnt/user/appdata/aldi-prospect-watcher` (änderbar über `APPDATA_DIR`). Beim
ersten Start wird die Watchlist dorthin kopiert. Wenn Telegram-Zugangsdaten
fehlen, fragt das Script interaktiv nach Bot-Token (verdeckt) und Chat-ID und
speichert sie in der geschützten `.env`. Danach wird der Container direkt
erstellt und gestartet. Logs: `docker logs -f aldi-prospect-watcher`.

### Repository klonen und Watcher einrichten

Auf dem Linux-/Unraid-Docker-Host müssen Git und Docker verfügbar sein. Ersetze
im folgenden Befehl die Platzhalter durch die URL und den Ordnernamen deines
Git-Repositories:

```bash
REPO_URL="https://github.com/alexwitzke/pdf_crawler.git"
git clone "$REPO_URL" pdf_crawler
cd pdf_crawler
```

Trage die gewünschten Suchbegriffe in `watchlist.json` ein, zum Beispiel:

```json
{
  "terms": ["Teefilter", "Teebeutel", "Olivenöl"]
}
```

Starte dann das Setup-Script:

```bash
bash create_container.sh
```

Beim ersten Start kopiert das Script die Watchlist nach
`/mnt/user/appdata/aldi-prospect-watcher` und fragt interaktiv nach
`TELEGRAM_BOT_TOKEN` und `TELEGRAM_CHAT_ID`, falls sie dort noch nicht
konfiguriert sind. Der Bot-Token wird bei der Eingabe nicht angezeigt. Das
Script speichert beide Werte in `.env`, bindet den Konfigurationsordner als
read-only Volume ein, baut das Image und startet den Watcher. Vorhandene
Zugangsdaten bleiben erhalten. Den Status und die Logs kannst du so prüfen:

```bash
docker ps --filter name=aldi-prospect-watcher
docker logs -f aldi-prospect-watcher
```
