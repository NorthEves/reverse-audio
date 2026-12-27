# Reverse Audio mit Firebase Spark einrichten

Öffne im integrierten Browser die [Firebase-Konsole für reverse-audio-8336f](https://console.firebase.google.com/project/reverse-audio-8336f/overview). Prüfe die Projekt-ID und den Tarif **Spark**. Die App verwendet Authentication, Cloud Firestore und das klassische Firebase Hosting. Lass die Abrechnung deaktiviert. GitHub Pages stellt vorläufig noch v2.2 bereit.

## Stand am 27. Dezember 2026

Die Einrichtung im Projekt ist erledigt. Die Web-App „Reverse Audio“ ist registriert, die SDK-Konfiguration liegt in [firebase-config.js](firebase-config.js) und der Tarif ist Spark. Die Standarddatenbank liegt in Frankfurt. Die veröffentlichte Regelfassung wurde nach dem Neuladen mit der Datei verglichen. Alle vier Einzelfeld-Ausnahmen aus [firestore.indexes.json](firestore.indexes.json) sind gesetzt.

Google und E-Mail-Link ergaben beim echten Test dieselbe UID und dasselbe Spielerprofil. Die Adminansicht, die Registrierungspause und das Wiederöffnen wurden geprüft. Neue Registrierungen sind mit Einladung möglich. Das bestehende Betreiberkonto beibehalten. Die folgenden Schritte dienen als Referenz für spätere Prüfungen.

## Hosting

Für die Site `reverse-audio-8336f` ist `reverse.peacefulsooth.com` in [Firebase Hosting](https://console.firebase.google.com/project/reverse-audio-8336f/hosting) und Authentication eingetragen. Firebase verlangt für den Host `reverse` in der DNS-Zone `peacefulsooth.com` einen CNAME auf `reverse-audio-8336f.web.app.`. Die Hauptdomain, andere Subdomains und E-Mail-Einträge bleiben unverändert.

Der [Build](tools/build-hosting.mjs) kopiert ausschließlich die statischen App-Dateien und den Service Worker in das generierte Verzeichnis `.firebase/public`. Der Hosting-Test vergleicht alle ausgelieferten Dateien mit der Offline-Liste. Für die Veröffentlichung im Projektordner mit einer autorisierten Firebase-CLI ausführen.

```sh
node --test tests/shell.test.mjs
npx --yes firebase-tools@16.0.1 deploy --only hosting --project reverse-audio-8336f
```

Der zweite Befehl erzeugt den Build automatisch und aktualisiert nur Hosting. Anschließend den Domainstatus und das HTTPS-Zertifikat in Firebase prüfen. Über die neue Adresse Start, Anmeldung und Einladungslinks kontrollieren. Für Links auf andere Geräte keine localhost-Adresse verwenden.

## Einmalige Einrichtung

1. **[Web-App](https://console.firebase.google.com/project/reverse-audio-8336f/settings/general)** — Unter **Projekteinstellungen → Allgemein → Meine Apps** die passende Web-App wählen. Fehlt sie, über **App hinzufügen → Web** als „Reverse Audio“ registrieren. Unter **SDK-Einrichtung → Konfiguration** nur das öffentliche Konfigurationsobjekt kopieren. In [firebase-config.js](firebase-config.js) die öffentliche Webkonfiguration abgleichen. Projekt-ID, `apiKey`, `authDomain` und `appId` aus derselben App übernehmen. Keine Dienstkontoschlüssel, Anmelde-Links oder Tokens einchecken.
2. **[Authentication → Anmeldemethode](https://console.firebase.google.com/project/reverse-audio-8336f/authentication/providers)** — Google aktivieren, Supportadresse auswählen und speichern. Unter **E-Mail/Passwort** beide Schalter aktivieren, einschließlich **E-Mail-Link (passwortlose Anmeldung)**. [Firebase setzt den ersten Schalter voraus](https://firebase.google.com/docs/auth/web/email-link-auth). Die App fragt kein Passwort ab.
3. **[Authentication → Einstellungen](https://console.firebase.google.com/project/reverse-audio-8336f/authentication/settings)** — Ein Konto pro E-Mail-Adresse wählen. Unter **Autorisierte Domains** `reverse.peacefulsooth.com` und `northeves.github.io` ohne Protokoll und Pfad ergänzen. Die Firebase-Domain `reverse-audio-8336f.firebaseapp.com` beibehalten.
4. **[Firestore Database](https://console.firebase.google.com/project/reverse-audio-8336f/firestore)** — Falls noch keine Datenbank existiert, **Standard**, nativen Modus, ID `(default)`, Frankfurt `europe-west3` und **Produktionsmodus** wählen. Der [Standort](https://firebase.google.com/docs/firestore/locations) lässt sich später nicht ändern. Vorhandene Datenbanken und fremde Regeln erhalten.
5. **[Firestore → Regeln](https://console.firebase.google.com/project/reverse-audio-8336f/firestore/rules)** — In der für Reverse Audio reservierten Datenbank den gesamten Inhalt von [firestore.rules](firestore.rules) einfügen und **Veröffentlichen** wählen. Ein GitHub-Commit aktualisiert diese Regeln nicht. Die automatischen Einzelfeldindizes genügen. Optional unter **Indexe → Einzelfeld** die Indexierung für `audio.data`, `verify.near`, `secret.answer` und `guesses.text` deaktivieren. Die Angabe vor dem Punkt bezeichnet jeweils die Sammlungsgruppe. Siehe [firestore.indexes.json](firestore.indexes.json).

## Erstes Administratorkonto

1. Die konfigurierte v3 über HTTPS öffnen und einmal mit Google anmelden. Eine Aufforderung zur Einladung ist zunächst normal. Bei späteren Änderungen der Konfiguration die Versionsnummer in [sw.js](sw.js) erhöhen und alle alten App-Fenster schließen.
2. Unter **[Authentication → Nutzer](https://console.firebase.google.com/project/reverse-audio-8336f/authentication/users)** das eigene bestätigte Konto prüfen und die **Nutzer-UID** kopieren.
3. Unter **[Firestore → Daten](https://console.firebase.google.com/project/reverse-audio-8336f/firestore/data)** die Sammlung `admins` anlegen. Als Dokument-ID exakt diese UID eintragen und ein Feld `active` vom Typ Boolean mit Wert `true` speichern. **Zum Entziehen der Rechte das Dokument löschen.** Die Regeln prüfen nur seine Existenz.
4. App neu laden, Benutzernamen ohne Einladung wählen und **Administration** öffnen.

## Erster Test mit zwei Konten

- Einen Einladungslink privat teilen. In einem zweiten Browserprofil mit anderer bestätigter Adresse annehmen. Der Link muss danach verbraucht sein. Das zweite Konto darf keine Administration sehen.
- Aufnahme senden und die Runde auf dem zweiten Gerät öffnen. Nach erfolgreicher lokaler Speicherung muss das Dokument `pairs/{Paar}/rounds/{Runde}/audio/original` verschwinden. Vor dem Lösen nur rückwärts abspielen, dann einen Tipp und die Lösung testen. Verlauf und letzten Aufnahmeversuch auf beiden Seiten prüfen.
- Mit derselben bestätigten Adresse einmal per Google und einmal per E-Mail-Link anmelden. UID und Spielverlauf müssen erhalten bleiben. Falls nötig, zuerst per Link einsteigen und Google in den Einstellungen verbinden. Öffnet die Mail einen anderen Browser, den unbenutzten Link direkt in der installierten App unter **Mit E-Mail anmelden → Ich habe schon einen Anmeldelink** einfügen. Vor einem erneuten Versand im Spamordner nachsehen.

## Grenzen im Betrieb

- [Spark](https://firebase.google.com/docs/auth/limits) erlaubt fünf Anmeldemails pro Projekt und Tag. Spieleinladungen verbrauchen keine davon. Einladung und Registrierungspause steuern die Spielprofile. Eine Firebase-Anmeldung ist auch vor der Freischaltung möglich.
- [Firestore-Freikontingent](https://firebase.google.com/docs/firestore/quotas) umfasst 1 GiB Speicher, täglich 50.000 Lese-, 20.000 Schreib- und 20.000 Löschvorgänge sowie 10 GiB ausgehenden Datenverkehr pro Monat. Bei ausgeschöpften Kontingenten können Online-Aktionen scheitern. Die Administration zeigt ausstehende Audiodaten. Die Gesamtnutzung steht in der Firebase-Konsole.
- Nicht abgeholte Aufnahmen bleiben ohne automatischen Ablauf in Firestore. Nach bestätigter Zustellung liegen sie nur noch lokal im jeweiligen Browser. Gerätewechsel oder gelöschte Websitedaten können diese Kopien unwiederbringlich entfernen. Die Rückwärtswiedergabe und „Fast richtig“ sind Spielregeln im Client und bieten keinen Schutz vor Manipulation.
