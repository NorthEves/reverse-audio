# Reverse Audio v3 am Mac fortsetzen

**Übergabe vom 27. Dezember 2026.** Nächster Schritt ist die Verbindung mit dem vorhandenen Firebase-Projekt [reverse-audio-8336f](https://console.firebase.google.com/project/reverse-audio-8336f/overview). Die App ist im Entwicklungszweig implementiert. Die echte Firebase-Konfiguration und die Freigabe auf der bisherigen Adresse stehen aus.

## Zuerst den Zugriff prüfen

1. Für die Firebase-Konsole ausschließlich den **integrierten Browser der Mac-App** verwenden. Der Nutzer hat den separaten Cloud-Browser abgelehnt. Im bisherigen Chat kamen URL, Markierung und Screenshot an. Der Mac-Tab war über die Browsersteuerung nicht erreichbar. Es gab keine bestätigte Änderung im echten Projekt.
2. Im neuen Chat prüfen, ob der integrierte Browser verfügbar ist. Den offenen Projekt-Tab auswählen oder die Projektübersicht dort öffnen. Projekt-ID prüfen, das Navigationsmenü öffnen und die sichtbaren Einträge prüfen. Ein geöffneter Tab oder ein Screenshot allein belegt keine Steuerung. Ist die Seite bereits im Einrichtungsdialog, diesen erhalten.
3. Falls das klappt, die Einrichtung selbst übernehmen und kurz auf Deutsch über den Fortschritt informieren. Andernfalls die genaue Grenze nennen und den Nutzer nur durch den jeweils nötigen Klick führen. Kein weiterer Anmeldeversuch in einem anderen Browser. Keine Passwörter, Anmeldelinks, Tokens, privaten Schlüssel oder Dienstkontodateien anfordern.

## Aktueller Stand im Repository

- [NorthEves/reverse-audio](https://github.com/NorthEves/reverse-audio/tree/reverse-audio-v3) auf `reverse-audio-v3`. Zuletzt geprüfter Stand vor dieser Übergabe ist [1e31064](https://github.com/NorthEves/reverse-audio/commit/1e3106427811de347af22110470c6977ecc95b94). Neuere Änderungen vor der Arbeit abgleichen und erhalten.
- [Bisherige App](https://northeves.github.io/reverse-audio/) auf `main` bei `726aeed` belassen, bis der Wechsel getestet ist. Ziel bleibt dieselbe Adresse und Kachel. Keine zweite dauerhaft getrennte App.
- [Produktinterview](Reverse-Audio-v3-Interview.md) Kapitel 1–8 enthält die Entscheidungen, Kapitel 10 die Abnahme. Kapitel 9 und der dortige alte Startauftrag beschreiben den Stand **vor** der Umsetzung. Kein erneutes Interview nötig.
- [README.md](README.md) enthält Start und Tests. [FIREBASE.md](FIREBASE.md) enthält die Konsolenlinks und Einrichtungsschritte. [firebase-config.js](firebase-config.js) enthält aktuell `null`. Der Online-Einstieg bleibt deshalb in dieser Fassung abgeschaltet.

## In Firebase fortfahren

1. Den Ist-Zustand von Tarif, Web-App, Authentication, [Firestore](https://console.firebase.google.com/project/reverse-audio-8336f/firestore) und Regeln prüfen. Projekt wiederverwenden. Bei **Spark ohne Abrechnungskonto** bleiben. Keine kostenpflichtigen Dienste, kein zusätzlicher Mailanbieter und keine Push-Nachrichten für v3.
2. Falls die Datenbank fehlt, ist Standard, nativ, `(default)` im Produktionsmodus vorgesehen. Frankfurt (`europe-west3`) war ein Vorschlag. Die dauerhafte Standortwahl vor der Erstellung mit dem Nutzer klären, falls noch offen. Vorhandene Daten und Regeln erhalten. [firestore.rules](firestore.rules) mit dem Bestand abgleichen, für diese App veröffentlichen und die aktive Fassung prüfen. GitHub allein veröffentlicht keine Firebase-Regeln.
3. Vorhandene Web-App verwenden oder registrieren. Die öffentliche SDK-Konfiguration in `firebase-config.js` übernehmen. Für das Update die bisherige Release-Nummer `3.0.0` in [sw.js](sw.js) erhöhen. Google und passwortlosen E-Mail-Link für dieselbe bestätigte Adresse konfigurieren. Die freigegebenen Domains einschließlich `northeves.github.io` prüfen.
4. Die konfigurierte v3 vor dem Wechsel separat auf einer zugelassenen Testadresse prüfen. Die bisherige Pages-Adresse zeigt noch die frühere Version. Für das Betreiberkonto den vom Nutzer gewählten und bestätigten Google-Login in der App verwenden. Erst nach Prüfung der Firebase-Auth-UID den Adminzugang gemäß [FIREBASE.md](FIREBASE.md) anlegen. Die aktuellen Regeln prüfen die Existenz von `admins/{uid}`. Eine E-Mail-Adresse oder ein Benutzername verleiht keine Rechte. Persönliche Kontodaten aus dem Repository heraushalten.
5. Zugang, Einladung, Zuordnung beider Loginwege zur selben UID, eine Runde mit zwei Konten, Löschung nach lokaler Speicherung und Adminrechte im echten Projekt prüfen. Auf iPhone und Android Mikrofon, Wiedergabe, Hintergrundwechsel, Offline-Start und den Übergang von der alten Kachel testen. Erst nach bestandener Abnahme die bisherige App ersetzen.

## Bereits geprüft

- 18 lokale Tests bestanden. Die bei diesem Lauf übersprungene Firestore-Suite lief separat im Emulator mit acht bestandenen Tests. Ein zusätzlicher Chromium-Test mit zwei getrennten Profilen, Test-Anmeldelinks und simuliertem Mikrofon bestand ebenfalls. Die Befehle stehen in der [README](README.md).
- Weitere Emulatorprüfungen deckten fünf offene Rätsel je Richtung, Einladungen, Zugriffsrechte, Fehlversuche, Fast-Treffer, Rückaudio, Auflösen, Gerätewechsel, Aufräumen und die Registrierungspause ab. Der simulierte Wechsel von v2.2 übernahm die vorhandene lokale Aufnahme.
- Diese Ergebnisse belegen den Stand in der Testumgebung. Die produktive Google-Anmeldung, die echte Datenbank und physische Mobilgeräte wurden noch nicht bestätigt.
