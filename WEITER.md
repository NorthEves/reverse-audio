# Reverse Audio v3 am Mac fortsetzen

**Stand 27. Dezember 2026 · v3.0.3.** Die neue Hauptadresse ist `reverse.peacefulsooth.com`. Der Nutzer möchte direkt diese Adresse verwenden. Die Domain ist in Firebase Hosting und Authentication hinterlegt. Den aktuellen Stand der Veröffentlichung, des DNS-Eintrags und des HTTPS-Zertifikats vor der mobilen Abnahme prüfen. [GitHub Pages](https://northeves.github.io/reverse-audio/) bleibt bis dahin auf v2.2. Auf [reverse-audio-v3](https://github.com/NorthEves/reverse-audio/tree/reverse-audio-v3) weiterarbeiten und neuere Änderungen vorab abgleichen.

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
- 36 Tests mit Node.js und lokalen Firebase-Emulatoren bestanden. Dazu gehören die unabhängigen fünf Plätze pro Richtung, Einladungsrennen, Berechtigungen, Anmeldewege, Registrierungspause, Löschen nach lokaler Speicherung, Gerätewechsel und Wertung.
- Der Chromium-Test mit zwei getrennten Profilen, simuliertem Mikrofon und Testlinks bestand. Auch die Migration vom echten v2.2-Commit wurde in Chromium geprüft. Nach unterbrochenem Download erscheint **Erneut laden**. Nach dem Wiederholen startet v3 offline und spielt die gespeicherte Aufnahme geschützt rückwärts sowie nach Auflösung vorwärts ab.

## Weitere Abnahme

1. Die [Hosting-Konfiguration](FIREBASE.md#hosting) und die Erreichbarkeit von `https://reverse.peacefulsooth.com/` prüfen. Die Vorschau unter `localhost` funktioniert nur auf demselben Rechner. Keine lokalen Einladungslinks an andere Handys schicken. Die bisherige Pages-Adresse und Kachel erhalten.
2. Im echten Projekt ein zweites bestätigtes Konto per Einladung einbinden. Bestätigung, einmalige Einlösung und fehlenden Adminzugriff prüfen. Eine Runde samt Rückaudio spielen. Die lokale Speicherung und das Verschwinden der Serverkopien einschließlich der zugehörigen Verbrauchseinträge prüfen.
3. Auf iPhone und Android Mikrofon, Loslassen, Zehn-Sekunden-Stopp, Lautsprecher, Hintergrundwechsel, Mail-App, Start über die installierte Kachel und Offline-Betrieb prüfen. Vorhandene Aufnahmen beim Wechsel erhalten. Eine Simulation ersetzt die Geräteabnahme nicht.
4. Die alte Kachel und lokal gespeicherte Aufnahmen sind an die bisherige Adresse gebunden. Vor Änderungen an GitHub Pages einen Übergang absprechen. Bis dahin bleibt `main` bei `726aeed`. Bei Änderungen an App-Dateien die Release-Nummer in [sw.js](sw.js) erhöhen.
