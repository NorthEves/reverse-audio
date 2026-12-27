# Reverse Audio

<img src="tape.svg" width="270" alt="Lila Kassette mit Rückspultaste">

Sprich ein Wort oder einen Satz ein. Dein Mitspieler hört die Aufnahme rückwärts, spricht die Laute nach und dreht den eigenen Versuch wieder um.

Halte die **Mikrofontaste unten in der Mitte** gedrückt. Wenn **Jetzt sprechen** erscheint, sprich bei weiter gedrückter Taste und lass am Ende los. Die lila Taste links spielt rückwärts ab, die graue Taste rechts vorwärts. Zum Abbrechen wischst du während der Aufnahme nach links.

Die App kürzt lange Stille am Anfang neuer Aufnahmen und lässt einen kleinen Puffer vor dem ersten Laut. Bei einer stummen Aufnahme bleibt der vorige Versuch erhalten.

Mit **0,5×** oder **0,75×** hörst du die Aufnahme langsamer, während die Stimme ihre Tonhöhe behält. Das gilt beim Vorwärts- und Rückwärtshören. Auch während der Wiedergabe kannst du das Tempo wechseln. Gespeichert und verschickt wird die Aufnahme im Originaltempo.

- **Lokal spielen** funktioniert auf einem gemeinsamen Handy. Gebt das Handy nach der Aufnahme weiter. Hört das Rätsel rückwärts, sprecht die Laute nach und hört den Versuch rückwärts an. Über **Auflösen** neben der Frage könnt ihr das Original nach Bestätigung auch vorwärts hören. Mit dem Zurückpfeil oder **Noch mal nachsprechen** könnt ihr es weiter versuchen. Beide Aufnahmen bleiben dabei erhalten.
- **Online spielen** verbindet zwei Freunde. Pro Freund und Richtung dürfen drei Rätsel gleichzeitig offen sein. Bestehende Rätsel bleiben spielbar, auch wenn noch vier oder fünf offen sind. Ein neuer Platz ist frei, sobald weniger als drei eigene Rätsel offen sind. Ihr seht die Tipps und Ergebnisse in eurem Verlauf. Nur der letzte Sprechversuch geht beim Lösen oder Aufgeben zurück, sofern es einen gibt.

Du kannst sofort im Browser spielen. Unter den Spielmodi steht immer **App installieren** mit einer kurzen Anleitung. Antippen öffnet die genauen Schritte für deinen Browser oder den Installationsdialog. Die Anleitung bleibt auch nach dem Lesen oder Abbrechen verfügbar. Startest du Reverse Audio als eigenständige App, entfällt der Hinweis.

Über **Freund einladen** bekommst du einen persönlichen Link, sobald der Server ihn bestätigt hat. Wenn du die Ansicht währenddessen schließt und gleich wieder öffnest, läuft dieselbe Anfrage weiter. Jeder Link ist einmal einlösbar. Mit **Link für eine weitere Person** erhältst du einen neuen Link.

## Stand von v3

[Reverse Audio öffnen](https://reverse.peacefulsooth.com/). Der [Entwicklungszweig](https://github.com/NorthEves/reverse-audio/tree/reverse-audio-v3) ist mit Firebase Spark verbunden. Die [bisherige App](https://northeves.github.io/reverse-audio/) bleibt bis zur mobilen Abnahme auf v2.2. [WEITER.md](WEITER.md) trennt die Ergebnisse im echten Projekt von den automatisierten Tests und nennt die offenen Schritte. Die [Spielregeln und Abnahmekriterien](Reverse-Audio-v3-Interview.md) stehen in den Kapiteln 1–8 und 10.

### Auf diesem Rechner ausprobieren

Im Projektordner mit Node.js `node tools/preview.mjs` starten und [Reverse Audio lokal öffnen](http://localhost:4173/reverse-audio/). Ein Build ist nicht nötig. Zum Beenden im Terminal Strg+C drücken. Der Server lauscht nur auf diesem Rechner. Seine Einladungslinks sind auf einem anderen Handy nicht erreichbar.

**Online spielen nutzt das echte Firebase-Projekt.** Im lokalen Modus bleiben die Aufnahmen im jeweiligen Browser. Die Vorschau, GitHub Pages und die neue Domain haben getrennten lokalen Speicher. Die neue Domain kann die Aufnahmen der bisherigen Kachel nicht direkt lesen. [FIREBASE.md](FIREBASE.md) erklärt die Konfiguration, das Betreiberkonto und den Test mit zwei Konten.

## Automatisierte Tests

`node --test tests/*.test.mjs` startet die lokale Testsuite. Ohne Emulatoren überspringt Node die entsprechenden Firebase-Tests. Für die Abholtests wird `fake-indexeddb` benötigt. Getestet mit Node.js 26 und Java 25. Die folgenden Befehle im Projektordner verwenden für Auth und Firestore ausschließlich das lokale Demoprojekt.

```sh
npm install --no-save --package-lock=false firebase@13.5.1 @firebase/rules-unit-testing@6.0.0 fake-indexeddb@6.2.9 playwright@1.62.1
npx playwright install chromium webkit
npx --yes firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-reverse-audio 'node --test tests/*.test.mjs && node --test tests/play.mjs'
node --test tests/upgrade.mjs
node --test tests/local-play.mjs
node --test tests/mobile-record.mjs
node --test tests/install.mjs
```

Der [Zwei-Spieler-Test](tests/play.mjs) läuft lokal unter `/` wie auf Firebase Hosting und unter `/reverse-audio/` wie auf GitHub Pages. Zwei getrennte Chromium-Profile prüfen die Anmeldung über Testlinks, das Einlösen einer Einladung nach einem Neustart, eine Runde mit simuliertem Mikrofon, die gesperrte Wiedergaberichtung, einen Fehlversuch, einen Fast-Treffer, die Lösung und das Rückaudio. Unter `/` misst der Test auch Dauer und Tonfolge der beiden beim jeweiligen Empfänger gespeicherten Dateien.

Der [Kacheltest](tests/upgrade.mjs) braucht einen Git-Klon mit dem Commit `726aeed`. Er speichert eine Aufnahme in v2.2, unterbricht das Update, startet den Download erneut und prüft nach dem Wechsel die Offline-Wiedergabe in v3.

Der [lokale Tontest](tests/local-play.mjs) nimmt zwei Prüftöne auf. Er misst Tonhöhe, Reihenfolge und Dauer bei allen drei Tempi in beiden Richtungen. Er läuft mit reduzierter Bewegung in Chromium und in WebKit mit den Browserkennungen von Chrome auf dem iPhone und einer installierten Kachel. Das Mikrofon und der Lautsprecher eines echten iPhones müssen separat geprüft werden.

Der [mobile Aufnahmetest](tests/mobile-record.mjs) simuliert einen langsamen Mikrofonstart, zu frühes Loslassen, leeren Vorlauf, echte Stille und eine trotz Signal stumme Recorder-Datei. Er prüft die gespeicherten Töne in Chromium und WebKit. Der lokale Audiopuffer in [capture.js](capture.js) steht nur während des Aufnahmevorgangs zur Verfügung. Er wird weder als zweite Datei gespeichert noch separat verschickt.

Der [Installationstest](tests/install.mjs) prüft die Anleitung nach früherem Ausblenden, den Aufruf des Systemdialogs, Abbrechen, erneutes Öffnen und den Wechsel zwischen Browser und App. Er simuliert die Rückmeldung des Betriebssystems. Zum erneuten Erzeugen der App-Symbole aus [tape.svg](tape.svg) nach einer Änderung der Grafik genügt `node tools/build-icons.mjs` mit Playwright und Chromium. Die fertigen PNGs liegen im Repository.

## Adresse und Hosting

Die Hauptadresse von v3 ist [reverse.peacefulsooth.com](https://reverse.peacefulsooth.com/). Die App liegt direkt am Stamm der Domain. [Firebase Hosting](FIREBASE.md#hosting) liefert ausschließlich die statischen App-Dateien aus. Die bisherige GitHub-Pages-Adresse bleibt vorerst separat erreichbar. Auf der neuen Domain ist eine eigene Kachel erforderlich.

Für ein Update die Kachel mit Internetverbindung öffnen. Dann alle offenen Fenster der App schließen und die Kachel erneut öffnen. Die Version steht unten in den Einstellungen. Beim Aktualisieren die Kachel und die lokalen Browserdaten behalten, damit vorhandene Aufnahmen erhalten bleiben.

## Mobile Abnahme

1. Eine vollständige Runde mit zwei echten Konten über die neue HTTPS-Adresse spielen und die Abholung beider Audios im echten Projekt prüfen.
2. Auf iPhone und Android die Mikrofonfreigabe, Rückkehr aus dem Hintergrund, Ton über den Lautsprecher, installierte Kachel und Offline-Start prüfen.
3. Bei Änderungen der App-Dateien die Release-Nummer in [sw.js](sw.js) erhöhen. Die Cache-Liste bei neuen Modulen ergänzen. Vor einem Wechsel der bisherigen Pages-Adresse die Übernahme der dort gespeicherten Aufnahmen klären.
