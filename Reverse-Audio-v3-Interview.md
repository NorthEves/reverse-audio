# Reverse Audio v3 · Entscheidungen und Übergabe

**Stand 27. Dezember 2026** · Aus dem Produktinterview vom 26. und 27. Dezember  
**Projekt** [NorthEves/reverse-audio](https://github.com/NorthEves/reverse-audio) · **Arbeitszweig** [reverse-audio-v3](https://github.com/NorthEves/reverse-audio/tree/reverse-audio-v3) · **Bisherige Adresse** [Reverse Audio](https://northeves.github.io/reverse-audio/)

Dieses Dokument enthält die zuletzt vereinbarten Spielregeln, den geprüften Entwicklungsstand und die Abnahmekriterien. Es fasst das Interview nach Themen zusammen. Bei einer geänderten Entscheidung gilt die letzte bestätigte Fassung. Die Kapitel 1 bis 8 beschreiben das Ziel. Kapitel 9 beschreibt, was tatsächlich im Repository liegt. Kapitel 10 enthält die Prüffälle. Kapitel 11 trennt Vorschläge und offene Punkte von den festen Entscheidungen.

## 1. Auftrag und Veröffentlichung

- Die bestehende Web-App läuft auf iPhone und Android über einen Link und lässt sich auf dem Home-Bildschirm ablegen. Die neue Version soll die bisherige App unter derselben Adresse ersetzen. Die vorhandene Kachel soll weiter funktionieren.
- Die alte Version bleibt bis zum getesteten Wechsel verfügbar. Im Entwicklungszweig arbeiten, die vorhandenen lokalen Aufnahmen berücksichtigen und vor dem Wechsel den Start über die alte Kachel sowie das Offline-Verhalten testen. Keine zweite dauerhaft getrennte App und keine Veröffentlichung in App-Stores.
- Zwei Spielmodi mit einer gemeinsamen, modernen und aufgeräumten Oberfläche. Der Start unterscheidet klar zwischen **Lokal spielen** auf einem gemeinsamen Handy und **Online spielen** mit Freunden auf getrennten Geräten. Gestaltungsspielraum bei Farben und Details.
- Möglichst wenig Infrastruktur. Kein eigener Server, kein NAS-Betrieb, kein zusätzlicher Maildienst, keine Zahlungsdaten. GitHub Pages bleibt für die vorhandene Adresse vorgesehen. Für den Online-Modus ist Firebase Spark ausgewählt. Keine automatischen Push-Mitteilungen in der ersten Version.

## 2. Gemeinsame Aufnahme und Wiedergabe

- Mikrofon gedrückt halten, zum Stoppen loslassen. Ein sichtbarer Countdown zeigt die verbleibende Zeit. Nach **höchstens zehn Sekunden** endet jede Aufnahme automatisch. Das gilt für Originale und eigene Sprechversuche in beiden Modi.
- Das Loslassen und das Zeitlimit beenden nur die Aufnahme. Der Ersteller kann sein Rätsel vorwärts und rückwärts anhören, verwerfen und beliebig oft neu aufnehmen, bevor er es weitergibt oder sendet.
- Auf der Lösungsseite bleibt das ursprüngliche Rätsel oben geschützt und jederzeit rückwärts abspielbar. Eine langsamere Wiedergabe erleichtert das Nachsprechen. Die eigenen Sprechversuche haben darunter eine eigene Aufnahmetaste und eigene Tasten für Vorwärts- und Rückwärtswiedergabe.
- Zwischen Rätsel und Versuch muss niemand die Seite wechseln. Ein neuer Versuch darf nur den eigenen vorherigen Versuch ersetzen. Die ursprüngliche Aufnahme bleibt unangetastet.
- Vor der Auflösung darf die ratende Person das Rätsel in der App nur rückwärts hören. Die Beschränkung gilt ausschließlich für das fremde Rätsel. Eigene Versuche sind in beiden Richtungen hörbar.
- Bestehende Stärken erhalten. Dazu zählen die lokale Speicherung beim Wechsel in den Hintergrund und eine gut hörbare Wiedergabe über den Handylautsprecher nach einer Aufnahme.

## 3. Lokal auf einem Handy

1. **Rätsel aufnehmen.** Der erste Spieler nimmt etwas auf und kann es prüfen oder ersetzen. „Handy weitergeben“ öffnet die geschützte Lösungsansicht.
2. **Nachsprechen und raten.** Der zweite Spieler hört das Rätsel rückwärts, probiert eigene Aufnahmen aus und rät mündlich. Das Original bleibt auf derselben Seite erreichbar.
3. **Auflösen.** Das ursprüngliche Rätsel ist jetzt auch vorwärts abspielbar. Die beiden Spieler beurteilen die Antwort selbst.
4. **Neue Runde.** Erst nach Bestätigung wird die lokale Runde zurückgesetzt. Wer abbricht, behält die Aufnahmen.

Der lokale Modus ist frei zugänglich, nach dem ersten Laden offline nutzbar und unabhängig von Firebase. Keine Anmeldung, Einladung, Texteingabe oder automatische Wertung. Lokale Spielaufnahmen werden nicht hochgeladen.

## 4. Online-Zugang, Einladungen und Freundschaften

### Anmeldung

- Der Online-Modus verwendet einen großen Button **„Mit Google anmelden“**. Darunter steht **„Mit E-Mail anmelden“** als dezenter, gut lesbarer grauer Link. Die zweite Option sendet einen Anmeldelink. Es gibt kein eigenes App-Passwort und keinen Zahlencode.
- Beide Wege sollen bei derselben bestätigten E-Mail-Adresse zum selben Spielerkonto führen. Die Identität über den Authentifizierungsdienst prüfen und bei Bedarf beide Wege nach sicherer Bestätigung verknüpfen. Ein bloßer Vergleich eingetippter Adressen reicht zur Zuordnung nicht aus.
- Der Benutzername, die Freundschaften, offenen Runden, Textverläufe und Statistiken bleiben beim Wechsel des Anmeldewegs erhalten. Die E-Mail-Adresse ist für Mitspieler unsichtbar. Angemeldet bleiben, soweit der Browser dies zulässt.
- Beim ersten Einstieg einen eindeutigen Benutzernamen vergeben. Der Betreiber benötigt eine einmalige Einrichtung als Administrator und kann ohne Einladung starten. Das konkrete Konto ist noch einzurichten.

### Einzelne Personen einladen

- Jeder registrierte Spieler darf einen Einladungslink für eine Person erzeugen. Das System-Teilen-Menü ermöglicht den Versand etwa über WhatsApp. Keine Gruppenlinks und keine persönliche Freigabe jeder Registrierung durch den Betreiber.
- Das Öffnen des Links, eine Linkvorschau oder ein abgebrochener Login verbraucht die Einladung nicht. Erst die erfolgreiche Einlösung verbraucht sie genau einmal. Auch bei gleichzeitiger Einlösung durch zwei Geräte darf nur eine Registrierung damit gelingen.
- Nach dem Öffnen und der Anmeldung kann die eingeladene Person die Freundschaft zum Einladenden direkt bestätigen. Dafür ist keine zusätzliche Namenssuche nötig. Der Einladungslink muss den Anmeldevorgang überstehen.
- Eine Spieleinladung und ein Anmeldelink per E-Mail sind verschiedene Dinge. Die Spieleinladung wird von der App erzeugt und über das Teilen-Menü verschickt. Sie verbraucht keine Firebase-Anmeldemail.

### Bereits registrierte Freunde finden

Den vollständigen Benutzernamen kennen und eintippen, Freundschaft anfragen, Annahme abwarten. Keine öffentliche Spielerliste und keine Vorschläge anhand von Namensanfängen. Erst nach bestätigter Freundschaft dürfen beide einander Rätsel schicken.

## 5. Online spielen

### Fünf offene Rätsel je Richtung

Beide spielen zeitversetzt und unabhängig. Kein Zugzwang, keine feste Partielänge, kein Duell mit wechselnden Zügen. Pro Freund stehen oben die offenen Aufgaben, darunter der gemeinsame Verlauf der abgeschlossenen Runden. Eingehende und ausgehende Aufgaben müssen klar unterscheidbar sein.

| Situation | Erwartetes Verhalten |
| --- | --- |
| A hat B fünf noch offene Rätsel geschickt | A sieht für B „5 von 5 offen“. Ein sechstes Rätsel an B ist gesperrt. |
| B hat A noch keines geschickt | B kann weiterhin fünf Rätsel an A schicken. Zwischen beiden sind also bis zu zehn offene Runden möglich. |
| A möchte C ein Rätsel schicken | Das Paar A und C hat eigene Plätze in beiden Richtungen. |
| B beendet ein Rätsel von A | Bei A wird genau ein Platz für B frei. Die Gegenrichtung bleibt unverändert. |
| B öffnet die App lange nicht | Die Runde bleibt offen. Kein Verfall, kein automatisches Auflösen, kein Zurückziehen durch A. |

### Erstellen und Lösen

1. Der Ersteller wählt einen Freund, nimmt das Rätsel auf und tippt die Lösung ein. Erlaubt sind freier Text, einzelne Wörter, Sätze und Redewendungen. Es gibt keine vereinbarte Wortzahl. Erst **„Absenden“** verschickt die geprüfte Aufnahme mit dem zugehörigen Rätsel.
2. Der Ratende hört die Rückwärtsaufnahme beliebig oft und darf das Tempo verringern. Er kann die Lösung sofort eintippen, auch ohne Mikrofonfreigabe. Eigene Sprechversuche sind freiwillig.
3. Beim Probieren bleiben die Aufnahmen privat auf dem Gerät. Jeder neue, abgeschlossene Sprechversuch ersetzt den vorherigen. Ein falscher oder fast richtiger Texttipp überträgt keinen Ton.
4. Bei einem Treffer oder freiwilligem Auflösen wird automatisch **nur der letzte eigene Sprechversuch** an den Ersteller zurückgeschickt, sofern eine Aufnahme existiert. Kein separater Senden-Knopf für den Ratenden. Der Ersteller kann den Versuch vorwärts und rückwärts anhören.
5. Ohne eigenen Sprechversuch geht nur das Ergebnis zurück. Ein direkter Treffer zählt ganz normal. Bei technischem Abbruch geht keine Aufnahme zurück.

### Textprüfung und Ergebnis

Groß- und Kleinschreibung, überflüssige Leerzeichen und Satzzeichen bei der Prüfung ignorieren. Den tatsächlich eingereichten Text für den Verlauf erhalten. Keine manuellen Korrekturen der Wertung durch den Ersteller und keine vom Ersteller gesendeten Lösungshinweise.

| Ereignis | Anzeige und Wertung | Audio und Platz |
| --- | --- | --- |
| Richtiger Tipp | Gewonnen für den Ratenden. Der Treffer steht im Verlauf. | Lösung und Original vorwärts freigeben. Letzten Versuch zurücksenden, falls vorhanden. Platz frei. |
| Fast richtig | Ab fünf Buchstaben in der Lösung bei genau einer Einfügung, Auslassung, Ersetzung oder Vertauschung benachbarter Buchstaben. „Fast richtig! Überprüfe noch mal deine Schreibweise.“ Tipp im Verlauf, kein Fehlversuch. | Runde offen, kein Tonversand. |
| Falscher Tipp | Tipp im Verlauf, Fehlversuchszähler um eins erhöhen. Keine automatische Niederlage. | Runde offen, kein Tonversand. |
| „Auflösen“ | Freiwillige Aufgabe. Als verloren für den Ratenden werten. | Lösung und Original vorwärts freigeben. Letzten Versuch zurücksenden, falls vorhanden. Platz frei. |
| „Runde abbrechen“ | Sonderfall bei nachweislich fehlendem Rätselton auf Gerät und Server. Empfänger beendet manuell. Als abgebrochen im Verlauf belassen, für beide ungewertet. | Kein Tonversand. Platz frei. |

**Beispiele.** „FAHRRAD!“ trifft „Fahrrad“. „Fahrad“ und „Fahrrda“ sind fast richtig. „Maus“ für „Haus“ ist falsch. Eine fehlende Netzwerkverbindung allein belegt keinen Verlust der Aufnahme.

## 6. Speicher und Gerätewechsel

- Die Audioverarbeitung erfolgt auf dem Gerät. Die Rätselaufnahme soll bereits vor dem Hochladen umgedreht werden. Für die spätere Vorwärtswiedergabe kann die lokale Kopie wieder umgedreht werden. Der Ersteller behält sein eigenes Original lokal.
- Die kurzen Audios werden in Firestore zwischengespeichert. Dies gilt für das Rätsel auf dem Hinweg und den letzten Sprechversuch auf dem Rückweg. Der jeweilige Empfänger lädt den Clip vollständig herunter, speichert ihn lokal und prüft die gespeicherte Kopie. Erst danach wird die Serverkopie gelöscht, auch wenn die Runde noch offen ist.
- Bei unvollständigem Download oder gescheitertem lokalem Speichern bleibt die Serverkopie erhalten. Schlägt nur das Löschen fehl, erneut versuchen. Eine Audioübertragung darf nicht doppelt im Verlauf auftauchen.
- Keine automatische Löschfrist für lokale Kopien und kein zeitbedingtes Rundenende. Noch nie abgeholte Dateien können auf dem Server verbleiben. Das gilt auch für zurückgeschickte Sprechversuche. Dafür wurde keine automatische Bereinigung vereinbart.
- **Einstellungen → Speicher aufräumen** zeigt den lokalen Verbrauch und löscht auf Wunsch nur die Audios abgeschlossener Runden auf diesem Gerät. Offene Runden, gespeicherte Texttipps, Ergebnisse, Statistiken und die Kopien auf dem anderen Handy bleiben unberührt.
- Nach einem Gerätewechsel sind Kontodaten und Textverlauf wieder verfügbar. Bereits vom Server gelöschte Audios können fehlen. Bei einer offenen Runde zunächst die lokale Kopie und den Server prüfen. Fehlt der Clip an beiden Orten, den Verlust erklären und die ungewertete Abbruchmöglichkeit anbieten. Kein automatischer Abbruch.

## 7. Gemeinsamer Verlauf und Statistik

Beide sehen für jede Runde alle abgegebenen Texttipps einschließlich Fehlversuchen, Fast-Treffern und richtigem Treffer, den Fehlversuchszähler und das Ergebnis. Der Verlauf bleibt nach dem Entfernen von Audios erhalten. Neue Einträge und Zähler sollen bei beiden in der geöffneten App aktualisiert werden.

Pro Freundespaar gibt es aus der Sicht jedes Spielers zwei getrennte Auswertungen.

| Bereich | Absolute Zahlen | Prozentwerte |
| --- | --- | --- |
| Selbst geraten | Versuchte Rätsel, selbst gelöst, durch Auflösen verloren, noch offen | Anteil gelöst und Anteil verloren unter den gewerteten Abschlüssen |
| Selbst gestellt | Verschickt, vom Freund gelöst, vom Freund aufgegeben, noch offen | Anteil gelöst und Anteil aufgegeben unter den gewerteten Abschlüssen |

Für beide Richtungen zählen nur Treffer und freiwillige Aufgaben in den Nenner. Offene und technisch abgebrochene Runden verändern die Quote nicht. Die Aufgabe des Freundes gibt dem Ersteller keinen zusätzlichen Sieg. Beispiel mit vier gelösten, einem aufgegebenen, zwei offenen und einem abgebrochenen Rätsel ergibt vier von fünf, also 80 Prozent gelöst.

## 8. Administration

- Nur das Betreiberkonto sieht **Einstellungen → Administration**. Der Zugriff auf die Daten ist zusätzlich über Berechtigungen abzusichern.
- Beim Öffnen der App sieht der Betreiber dezent, wie viele neue Spieler seit seinem letzten Besuch hinzugekommen sind und von wem die Einladungen stammten.
- Der Aktivitätsverlauf zeigt den Benutzernamen, den Registrierungszeitpunkt und die einladende Person. Die Übersicht zeigt die Anzahl registrierter und aktiver Nutzer, Spielrunden je Tag und den Speicherverbrauch der auf dem Server verbliebenen Audios.
- Ein Schalter pausiert und reaktiviert neue Spielregistrierungen. Schon registrierte Spieler können weiterspielen. Der lokale Modus bleibt jederzeit frei. Keine Einzelgenehmigungen.
- Für die Speicherübersicht reichen Größenangaben. Ein Zugriff des Betreibers auf den Inhalt privater Sprachaufnahmen wurde nicht vereinbart.

## 9. Geprüfter Entwicklungsstand

Geprüft wurden beide vollständigen Dateibäume, der Vergleich beider Zweige, die vorhandenen Projektdateien und die Issues im Repository. Vor dieser Übergabe enthielt keiner der beiden Zweige eine zusammenhängende Interview-Spezifikation. Der Entwicklungszweig enthielt einen zusätzlichen Commit mit acht neuen Dateien.

| Stand | Befund |
| --- | --- |
| [main · 726aeed](https://github.com/NorthEves/reverse-audio/tree/726aeed7f9c1adb695f38a0fbb958c6b92f0acb4) | Fünf Dateien. Die bisherige Oberfläche trägt die Versionsangabe 2.2. |
| [reverse-audio-v3 · 5a65038](https://github.com/NorthEves/reverse-audio/tree/5a650385975126a02d9485bd46012edfb706591f) | Zusätzlich Audio, Spielregeln, lokaler Audiospeicher, Firebase-Zugriff, Konfigurationsvorlage, Firestore-Regeln und zwei Testdateien. |
| [Vergleich der geprüften Stände](https://github.com/NorthEves/reverse-audio/compare/726aeed7f9c1adb695f38a0fbb958c6b92f0acb4...5a650385975126a02d9485bd46012edfb706591f) | Die bisherige Startseite, das Manifest und der Service Worker sind unverändert. Die neuen Module sind noch nicht in die aktive Oberfläche eingebunden. |

Auf einer lokalen Kopie der geprüften Dateien liefen mit Node.js 24.24.0 und `node --test tests/*.mjs` alle sieben vom Testläufer gemeldeten Tests erfolgreich durch. Das umfasst die vorhandenen Audio- und Spielregeltests. Eine Prüfung mit realen iPhones, Android-Geräten, einer aktiven Firebase-Instanz oder einem Firestore-Regeltest war nicht Teil dieses Laufs.

### Bekannte Unterschiede zwischen Code und Ziel

| Bereich | Was bei der Weiterarbeit zu beachten ist |
| --- | --- |
| Offene Runden | `cloud.js` und `firestore.rules` verwalten derzeit eine gemeinsame Liste mit fünf Plätzen pro Paar. Beide Richtungen separat absichern. Der vorhandene Test prüft nur eine Liste. |
| Tippprüfung | `game.js` berücksichtigt Satzzeichen noch nicht korrekt. „Hallo Welt!“ für „Hallo Welt“ liefert im Prüflauf „near“. Ein Fast-Treffer wie „Fahrad“ wird erkannt, aber nicht an den Verlauf angehängt. Die derzeitige Liste speichert keine getrennten Ergebnisarten je Tipp. |
| Wertung | `cloud.js` enthält eine Korrekturfunktion und die Regeln ermöglichen eine nachträgliche Änderung durch den Ersteller. Dies widerspricht der letzten Entscheidung. Ein technischer Abbruch ist noch nicht ausreichend auf den tatsächlichen Verlust der Aufnahme beschränkt. |
| Audio | Die Audio-Engine unterstützt ein optionales Zeitlimit. Zehn Sekunden sind noch nicht einheitlich erzwungen. Verlangsamte Wiedergabe und die neue Bedienung fehlen. Das Übertragungsformat im Entwurf ist Mono-WAV mit 16 kHz und 16 Bit. Zehn Sekunden entsprechen rund 320 KB einschließlich Header. Die im Gespräch geschätzten 80 KB bezogen sich auf eine andere, komprimierte Variante. |
| Abholung | `vault.js` und `receive()` enthalten bereits lokale Speicherung und Rücklesen vor dem Löschen. Der Abschlussweg in `respond()` kann ein noch ausstehendes Original löschen. Vor dem Einsatz die bestätigte Abholung für jeden Löschpfad prüfen. |
| Lösungsschutz | Das aktuelle Rundendokument enthält die Klartextlösung und ist für beide Teilnehmer lesbar. Die Oberfläche soll die Lösung verbergen. Der jetzige Aufbau schützt sie nicht gegen das gezielte Auslesen der übertragenen Daten. Diese Grenze bei der Umsetzung berücksichtigen. |
| Anmeldung | `firebase-config.js` enthält noch `null`. Der Entwurf für Anmeldung und Datenbankregeln sieht nur Google vor. E-Mail-Link, sichere Zuordnung zum selben Konto und die Anmeldung über eine installierte Kachel sind noch zu integrieren und zu testen. |
| Freundschaften | Es gibt Vorarbeiten für Einladungen und gegenseitige Freundeseinträge. Eindeutige Namensvergabe, exakte Suche, Anfragen, Bestätigung und Teilen-Menü sind noch nicht vollständig umgesetzt. |
| Verlauf und Admin | Die vorhandenen Abfragen und die Funktion `summary()` bilden nur einen Teil ab. Die beiden Statistikrichtungen, Prozentwerte, Live-Aktualisierung, Aktivitätsübersicht, Registrierungspause, Hinweise und lokale Speicherverwaltung benötigen noch Umsetzung oder Integration. |

### Technische Anknüpfungspunkte

- Der bisherige lokale Modus verwendet IndexedDB `reverse-audio-local`, den Speicher `clips` und die Schlüssel `a` und `b`. Die zuletzt verwendete Ansicht steht in `reverse-slot`. Vorhandene Aufnahmen beim Umstieg schützen. Die neuen Online-Kopien sind im Entwurf getrennt unter `reverse-audio-online` vorgesehen.
- Die bestehende Kachel verwendet `start_url` und `scope` jeweils mit dem Wert `./`. Der bisherige Service Worker verwendet den Cache `reverse-audio-v2.2`. Beim Wechsel auf die neue Oberfläche alle benötigten lokalen Ressourcen in einem konsistenten Stand offline bereitstellen.
- Im Interview war die Firebase-Verbindung über den Chat nicht bestätigt. Der Ausweichweg führt über die [Firebase-Konsole](https://console.firebase.google.com/) und die Registrierung einer Web-App im eigenen Spark-Projekt. Die Anmeldung in Safari allein gibt dem Entwicklungsassistenten keinen Kontozugriff. Ob bereits ein Projekt existiert, lässt sich aus dem Repository nicht ableiten.
- Für die Übergabe ausschließlich die öffentliche Firebase-Webkonfiguration verwenden. Keine Passwörter, Magic Links, Anmeldecodes, privaten Schlüssel oder Dienstkontodateien ins Repository oder in den Chat übernehmen. Für das tatsächliche Projekt müssen die Anmeldeverfahren, die Domain, Firestore, die Zugriffsregeln und das Betreiberkonto eingerichtet und getestet werden.

## 10. Abnahme vor dem Wechsel

Diese Prüffälle sind eine Checkliste für die Umsetzung. Sie wurden noch nicht alle ausgeführt.

- [ ] Bestehende Kachel mit einer gespeicherten v2.2-Runde aktualisieren. Den lokalen Modus nach dem ersten Laden ohne Internet und ohne Firebase starten.
- [ ] Auf iPhone und Android die Mikrofonfreigabe, Loslassen, automatischen Stopp nach zehn Sekunden, Lautsprecher und Rückkehr aus dem Hintergrund prüfen. Keine Aufnahme allein durch Loslassen verschicken.
- [ ] Lokal das Handy weitergeben, mehrfach nachsprechen, Tempo ändern und ohne Tabwechsel erneut hören. Das Original bleibt erhalten. Vorwärtswiedergabe erst nach „Auflösen“. „Neue Runde“ lässt sich abbrechen.
- [ ] Mit Google anmelden und anschließend mit einem E-Mail-Link derselben bestätigten Adresse einsteigen. Dasselbe Profil, dieselben Freunde und derselbe Verlauf erscheinen. Auch den Wechsel zwischen Mail-App, Browser und Kachel prüfen.
- [ ] Eine Einladung nur ansehen, den Login abbrechen und dann erfolgreich einlösen. Eine zweite Einlösung muss scheitern. Die Freundschaft muss bewusst bestätigt werden. Namensanfänge dürfen keine Nutzerliste liefern.
- [ ] Mit zwei Konten je fünf Rätsel in beide Richtungen senden. Jeweils nur das sechste blockieren. Einen Platz einseitig freigeben. Ein drittes Konto bleibt unabhängig.
- [ ] Einen falschen, einen fast richtigen und einen richtigen Tipp abgeben. Bei beiden sollen alle drei Texte, genau ein Fehlversuch und ein gewonnener Abschluss erscheinen. Satzzeichen dürfen keinen Fast-Treffer erzeugen.
- [ ] Ohne Mikrofon direkt lösen. Danach in einer weiteren Runde nacheinander drei Aufnahmen machen und auflösen. Beim ersten Rätsel kommt kein Audio zurück, beim zweiten genau die dritte Aufnahme. Vor Abschluss bleibt alles privat.
- [ ] Die lokale Speicherung beim Empfänger absichtlich scheitern lassen. Die Serverkopie bleibt erhalten. Nach erfolgreicher Abholung verschwindet sie, selbst wenn die Runde noch offen ist. Dasselbe für den letzten zurückgesendeten Versuch prüfen.
- [ ] Ein leeres Ersatzgerät anmelden. Bei nicht erreichbarem Server keinen Datenverlust unterstellen. Nur bei bestätigtem Fehlen auf beiden Seiten der Übertragung den ungewerteten Abbruch erlauben und den Platz freigeben.
- [ ] Lokal aufräumen. Nur abgeschlossene Audioaufnahmen auf diesem Gerät verschwinden. Offene Aufgaben, Textverlauf, Statistiken und die Kopien auf dem anderen Gerät bleiben erhalten.
- [ ] Die Quoten mit Treffern, Aufgaben, offenen Runden und technischen Abbrüchen getrennt in beiden Richtungen prüfen. Bei null gewerteten Abschlüssen keine irreführende Prozentzahl anzeigen.
- [ ] Als Betreiber neue Registrierungen pausieren und wieder erlauben. Bestehende Konten und der lokale Modus funktionieren weiter. Normale Nutzer können keine Verwaltungsdaten abrufen oder Schalter betätigen.

## 11. Vorschläge, Grenzen und offene Punkte

Diese Punkte ergänzen die Übergabe und sind nicht abschließend als Produktvorgaben beschlossen.

- **Bedienung.** Halbes, dreiviertel und normales Tempo wurden vorgeschlagen. Dasselbe gilt für eine Wischgeste zum Verwerfen, eine Sicherheitsabfrage vor dem Online-Auflösen und eine Rechtschreibwarnung beim Erstellen. Eine Bestätigung vor „Neue Runde“ im lokalen Modus ist hingegen vereinbart.
- **Darstellung.** Ein dunkler Hintergrund, dezente Verläufe, Audiowellen und ein großer Aufnahmeknopf sind Gestaltungsideen. Maßgeblich bleiben Einheitlichkeit, Übersichtlichkeit und die klare Trennung der beiden Aufnahmen.
- **Statistik.** Festzulegen bleibt, wann jemand als aktiv gilt und ab wann ein offenes Rätsel als versucht zählt. Zusätzliche Kennzahlen wie Serien, Ersttreffer oder Durchschnittswerte waren Ideen. Es gibt keine vereinbarte Pflicht, dafür private Sprechversuche zu zählen.
- **Technische Grenzen.** 80 Zeichen pro Lösung, 2.000 Tipps und längere als zehn Sekunden dauernde Clips aus einzelnen Tests sind keine vereinbarten Spielregeln. Im Interview wurde für den Spark-Tarif mit fünf Anmeldemails täglich für das Gesamtprojekt geplant. Vor der Freigabe den aktuellen Tarif und die Kontingente prüfen. Bei erschöpftem Kontingent eine verständliche Meldung anzeigen und keinen kostenpflichtigen Tarif aktivieren.
- **Spätere Push-Option.** Falls später aktiviert, nur für eingehende Freundschaftsanfragen, neue Rätsel und das Ergebnis eines selbst verschickten Rätsels. Keine Pushs für einzelne Text- oder Sprechversuche.
- **Übergang in den Betrieb.** Die konkrete Firebase-Konfiguration und die Zuordnung des Betreiberkontos fehlen noch. Der Funktionsumfang von v3 ist am geprüften Commit nicht veröffentlichungsreif.

## Einstieg am Mac

> Öffne das Repository NorthEves/reverse-audio und prüfe den aktuellen Stand des Zweigs reverse-audio-v3. Lies diese Übergabe als Produktvorgabe. Berücksichtige Änderungen seit dem geprüften Commit 5a65038. Gleiche die vorhandenen Tests mit den Abnahmekriterien ab und ergänze zuerst die fehlenden Fälle für fünf Plätze je Richtung, Fast-Treffer im Verlauf und das Teilen des letzten Sprechversuchs. Arbeite in überprüfbaren Schritten und sichere die Ergebnisse im Entwicklungszweig. Lass die bisherige App unter ihrer Adresse bis zum getesteten Wechsel erreichbar. Halte den Betrieb im kostenlosen Spark-Tarif ohne Abrechnungskonto.
