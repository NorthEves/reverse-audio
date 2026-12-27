# Reverse Audio v3 am Mac fortsetzen

**Stand 27. Dezember 2026 · v3.0.4 im Entwicklungszweig.** [Reverse Audio](https://reverse.peacefulsooth.com/) läuft mit gültigem HTTPS auf Firebase Hosting. Der zuletzt geprüfte Live-Stand ist v3.0.3. [GitHub Pages](https://northeves.github.io/reverse-audio/) bleibt bis zur mobilen Abnahme auf v2.2. Auf [reverse-audio-v3](https://github.com/NorthEves/reverse-audio/tree/reverse-audio-v3) weiterarbeiten und neuere Änderungen vorab abgleichen.

## Änderungen für die iPhone-Kachel

- Gemeldet wurden stumme Wiedergabe vor und nach „Handy weitergeben“, ein springender Richtungswechsel sowie eine verspätete Google-Anmeldung nach einem Fehler. Die Kachel wurde aus Chrome auf dem iPhone angelegt.
- In der getesteten WebKit-Version konnte die App das standardmäßig aufgenommene AAC nicht zuverlässig dekodieren. Sie bevorzugt jetzt WebM mit Opus, wenn der Recorder es unterstützt. Auf dem iPhone gibt sie die Mikrofonverbindung frei und startet den Medienplayer direkt beim Tippen. Neue tonlose Aufnahmen ersetzen keinen vorhandenen Versuch. Die Welle bleibt fest und der Zeiger läuft beim Rückwärtshören nach links.
- Die Anmeldung startet parallel zum Laden von Firestore. Nach der Google-Rückkehr zählt die bestätigte Firebase-Sitzung. Ein zweiter Start während der Prüfung ist gesperrt. Die drei Profilabfragen laufen parallel. Bei simulierten 250 ms pro Antwort sank die Zeit für diese Abfragen von rund 750 auf 250 ms. Die tatsächliche Wartezeit des Google-Fensters auf dem iPhone ist unbekannt.

## Hosting und DNS

- Das klassische Firebase Hosting liefert die 22 App-Dateien aus [58f808e](https://github.com/NorthEves/reverse-audio/commit/58f808ed837a2c37f5589bd18cd34d23cc86d931) aus. Alle Dateien wurden über [die Firebase-Standardadresse](https://reverse-audio-8336f.web.app/) mit dem getesteten Stand verglichen. Der Startbildschirm und die Einstiege in beide Spielmodi wurden dort im Browser geprüft. Die CLI wurde nach diesem einmaligen Upload wieder abgemeldet.
- In der Hetzner-Zone wurde am 27. Dezember gegen 02:17 UTC nur der CNAME für `reverse` auf `reverse-audio-8336f.web.app.` gesetzt. Alle drei autoritativen Nameserver sowie Google und Cloudflare lieferten den richtigen Wert. Hauptdomain und E-Mail-Einträge blieben unverändert.
- Die Hauptadresse lieferte am 27. Dezember über gültiges HTTPS die Startseite und alle 22 Dateien des Builds aus. Die App öffnete sich im integrierten Browser. Die Domain ist auch in Firebase Authentication hinterlegt.

## Bereits im echten Projekt geprüft

- Der integrierte Browser der Mac-App konnte die [Firebase-Konsole](https://console.firebase.google.com/project/reverse-audio-8336f/overview) bedienen. Für die Konsole weiterhin ausschließlich diesen Browser verwenden. Keine Passwörter, Anmeldelinks, Tokens, Dienstkontodateien oder privaten Schlüssel anfordern. Kontodaten und UIDs aus dem Repository heraushalten.
- Das vorhandene Projekt bleibt auf **Spark**. Die Web-App „Reverse Audio“ verwendet die [öffentliche SDK-Konfiguration](firebase-config.js). Kein Abrechnungskonto, kein zusätzlicher Mailanbieter, keine Push-Mitteilungen und kein zweiter dauerhafter App-Standort.
- Firestore Standard, nativ, `(default)`, Frankfurt `europe-west3`, im Produktionsmodus erstellt. Die [Regeln](firestore.rules) sind veröffentlicht und nach dem Neuladen mit der Datei verglichen. Die vier [Index-Ausnahmen](firestore.indexes.json) sind aktiv. Änderungen an Regeln müssen auch künftig separat in Firebase veröffentlicht werden.
- Google und E-Mail-Link sind aktiviert. Firebase benötigt dafür zusätzlich den Schalter E-Mail/Passwort. Die App hat kein Passwortformular. Konten mit derselben bestätigten Adresse werden verknüpft. `northeves.github.io` wurde ergänzt. Die vorhandenen Firebase-Domains und `localhost` blieben erhalten.
- In der lokalen Vorschau mit echtem Projekt funktionierten der Google-Login, das Anlegen des Betreiberprofils ohne Einladung, der E-Mail-Login nach Abmeldung und die Rückkehr zum selben Profil. Die UID stimmte überein. Das Admin-Dokument besteht bereits. Die Administration zeigte ein aktives Konto. Die Registrierungspause und das anschließende Wiederöffnen waren erfolgreich. Neue Spielerkonten brauchen eine Einladung.
- Eine echte Anmeldemail wurde benutzt. Sie lag im Spamordner. Auf Spark stehen laut [Firebase](https://firebase.google.com/docs/auth/limits) fünf Anmeldemails pro Projekt und Tag zur Verfügung. Beim Neustart kann ein noch unbenutzter Link direkt in der Kachel eingefügt werden.

## Entwicklung und automatische Abnahme

[README.md](README.md) enthält Start und Tests. [FIREBASE.md](FIREBASE.md) dokumentiert die Einstellungen. Das [Produktinterview](Reverse-Audio-v3-Interview.md) bleibt maßgeblich in Kapitel 1–8 und 10. Kapitel 9 und der dortige Startauftrag beschreiben einen älteren Entwicklungsstand. Kein erneutes Interview.

- Die Anmeldung bewahrt Einladungen auch beim Einfügen eines Mail-Links nach einem Neustart. Anmeldecodes werden vor dem Verbindungsaufbau aus der Adresse entfernt. Die manuelle Google-Verknüpfung prüft die Identität des bestätigten Kontos.
- Nach geprüfter lokaler Speicherung bleibt ein Clip bei ausstehender Löschbestätigung abspielbar. Eine noch offene Bestätigung wird als solche angezeigt.
- 50 Tests mit Node.js und lokalen Firebase-Emulatoren bestanden. Dazu gehören die simulierte Google-Bestätigung nach 15 Sekunden, Wiederaufnahme aus dem Hintergrund, Wiedergaberichtung, Offline-Start unter `/`, fünf Plätze pro Richtung, Einladungsrennen, Berechtigungen, Registrierungspause, Löschen nach lokaler Speicherung, Gerätewechsel und Wertung.
- Drei Chromium-Tests bestanden. Zwei getrennte Profile spielten mit simuliertem Mikrofon und Testlinks jeweils eine Runde unter `/` und unter `/reverse-audio/`. Der dritte Test prüfte das Update vom echten v2.2-Commit unter derselben Adresse. Nach unterbrochenem Download erscheint **Erneut laden**. Nach dem Wiederholen startet v3 offline und spielt die gespeicherte Aufnahme geschützt rückwärts sowie nach Auflösung vorwärts ab.

- Der [Tontest](tests/local-play.mjs) bestand in Chromium und in WebKit mit den Kennungen für Chrome auf dem iPhone und für die Kachel. Er prüft bei reduzierter Bewegung die Tonfolge vor und nach der Übergabe. Im installierten Mac-Chrome brach die Browserverbindung beim längeren Test ab. Eine kurze Tonfolge durchlief alle vier Prüfungen auch dort.

## Weitere Abnahme

1. v3.0.4 nach Freigabe über [Firebase Hosting](FIREBASE.md#hosting) ausliefern und die Dateien mit dem Build vergleichen. Die bereits installierte Kachel bei aktiver Internetverbindung starten, alle App-Fenster schließen, erneut öffnen und die Version in den Einstellungen prüfen. Die Kachel und ihre Daten behalten. Die erste Google-Anmeldung, den Handylautsprecher und die Wiedergaberichtung vor und nach der Übergabe auf dem iPhone mit Chrome und der Kachel prüfen.
2. Im echten Projekt ein zweites bestätigtes Konto per Einladung einbinden. Bestätigung, einmalige Einlösung und fehlenden Adminzugriff prüfen. Eine Runde samt Rückaudio spielen. Die lokale Speicherung und das Verschwinden der Serverkopien einschließlich der zugehörigen Verbrauchseinträge prüfen.
3. Auf iPhone und Android Mikrofon, Loslassen, Zehn-Sekunden-Stopp, Lautsprecher, Hintergrundwechsel, Mail-App, Start über die installierte Kachel und Offline-Betrieb prüfen. Vorhandene Aufnahmen beim Wechsel erhalten. Eine Simulation ersetzt die Geräteabnahme nicht.
4. Die alte Kachel und lokal gespeicherte Aufnahmen sind an die bisherige Adresse gebunden. Vor Änderungen an GitHub Pages einen Übergang absprechen. Bis dahin bleibt `main` bei `726aeed`. Bei Änderungen an App-Dateien die Release-Nummer in [sw.js](sw.js) erhöhen.
