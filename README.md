# Reverse Audio

<img src="tape.svg" width="270" alt="Lila Kassette mit Rückspultaste">

Sprich ein Wort oder einen Satz ein. Dein Mitspieler hört die Aufnahme rückwärts, spricht die Laute nach und dreht den eigenen Versuch wieder um.

- **Lokal spielen** funktioniert auf einem gemeinsamen Handy. Haltet das Mikrofon gedrückt, lasst zum Stoppen los und gebt das Handy weiter. Nach zehn Sekunden endet die Aufnahme automatisch. Ratet mündlich und vergleicht eure Stimmen beim Auflösen.
- **Online spielen** verbindet zwei Freunde. Pro Richtung dürfen gleichzeitig fünf Rätsel offen sein. Ihr seht die Tipps und Ergebnisse in eurem Verlauf. Nur der letzte Sprechversuch geht beim Lösen oder Aufgeben zurück, sofern es einen gibt.

## Stand von v3

**[Hier weiterarbeiten](WEITER.md)** führt zum aktuellen Übergabestand, den geprüften Funktionen und der noch offenen Firebase-Einrichtung.

Die [bisherige App](https://northeves.github.io/reverse-audio/) bleibt bis zum Wechsel erreichbar. Dieser Zweig enthält die neue Oberfläche und die Firebase-Anbindung. Die [Interviewdatei](Reverse-Audio-v3-Interview.md) hält die Spielregeln und den damaligen Stand vor der Umsetzung fest.

Zum Ausprobieren des lokalen Spiels genügt im Projektordner `python3 -m http.server 4173 --bind 127.0.0.1`. Öffne [die lokale Adresse](http://127.0.0.1:4173/). Es ist kein Build nötig. Das Spiel speichert die Aufnahme im jeweiligen Browser. Beim Wechsel auf die bisherige Webadresse bleiben dort vorhandene Aufnahmen im selben Browserprofil erhalten.

Solange [firebase-config.js](firebase-config.js) auf `null` steht, bleibt die Online-Funktion abgeschaltet. [Firebase einrichten](FIREBASE.md) erklärt die Konfiguration, Zugriffsregeln, Einrichtung des ersten Administrators und den Test mit zwei Konten. Bei einem Gerätewechsel können bereits abgeholte Aufnahmen fehlen. Der Verlauf und die Wertung bleiben erhalten.

## Tests

Mit Node.js 24 laufen die lokalen Tests über `node --test tests/*.test.mjs`. Ohne Firestore-Emulator wird der Test der Datenbankregeln übersprungen.

Die folgenden Entwicklungstests benötigen zusätzlich Java 21, die Firebase-CLI, das Firebase-Testpaket und Chromium. Alle Konten, Einladungen und Audiodaten für die Tests bleiben in der isolierten Testumgebung. Die Befehle im Projektordner ausführen.

```sh
npm install --no-save --package-lock=false firebase@13.5.1 @firebase/rules-unit-testing@6.0.0 fake-indexeddb@6.2.9 playwright@1.62.1
npx playwright install chromium
npx --yes firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-reverse-audio 'node --test tests/*.test.mjs && node --test tests/play.mjs'
```

Der Browsertest öffnet zwei getrennte Profile, prüft die Anmeldung über Testlinks, löst eine Einladung ein und spielt eine Runde mit einem simulierten Mikrofon. Er kontrolliert die gesperrte Wiedergaberichtung, einen Fehlversuch, einen Fast-Treffer, die Lösung und das zurückgesendete Audio.

## Vor dem Wechsel auf der bisherigen Adresse

1. Im eigenen Firebase-Projekt die Regeln veröffentlichen und beide Anmeldewege mit derselben bestätigten Adresse prüfen.
2. Auf iPhone und Android die Mikrofonfreigabe, Rückkehr aus dem Hintergrund, Ton über den Lautsprecher, installierte Kachel und Offline-Start prüfen.
3. Bei Änderungen der App-Dateien die Release-Nummer in [sw.js](sw.js) erhöhen. Die Cache-Liste bei neuen Modulen ergänzen. Erst nach erfolgreicher Prüfung den getesteten Stand auf die bisherige Pages-Adresse übernehmen.

