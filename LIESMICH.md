# Trainingsplanung

Web-App zur Planung und Steuerung von Athletik- und Reha-Training für beliebige Sportler (Jahr → Mesozyklus → Woche → Tag). Reine Dateien, kein Build, keine fremden Bibliotheken.
Stand: Etappe 1 (Sportler, Startvorlagen, Jahresplanung, Reha-Phasen mit Kriterien, Login, Sync, Sicherung).

## Supabase einrichten (einmalig)

Die Bezeichnungen im Supabase-Dashboard können leicht abweichen.

1. Auf supabase.com ein Konto anlegen und ein neues Projekt erstellen. Als Region eine in der EU wählen, z. B. Frankfurt. Die Region lässt sich später nicht ändern.
2. **SQL Editor** öffnen, den ganzen Inhalt von `datenbank/schema.sql` einfügen und ausführen.
3. Unter **Authentication → Users** einen Nutzer mit deiner E-Mail und einem Passwort anlegen und als bestätigt markieren.
4. In den Einstellungen von **Authentication** die Registrierung neuer Nutzer ausschalten.
5. Projekt-URL und **publishable key** in `js/konfig.js` eintragen. Nie den secret key.
6. In der App unter Einstellungen → Konto und Sync anmelden, auf jedem Gerät einmal.

## Aufbau

- `js/modell.js`: Datensätze und Prüfregeln
- `js/kartei.js`: Sportlerliste, ein eigener Speicher je Sportler
- `js/vorlagen.js`: Startausstattung Athletik, Reha, leer und eigene Vorlagen
- `js/phasen.js`: Kriterien und Verschieben des Plans
- `js/rechnen.js`: Vererbung nach unten, Rückfluss nach oben
- `js/periodisierung.js`: Vorlagen linear, Block, wellenförmig
- `js/speicher.js`, `js/sync.js`: Speicher auf dem Gerät, Abgleich mit Supabase
- `js/sportler.js`, `js/jahr.js`, `js/phasenseite.js`, `js/einstellungen.js`, `js/diagramm.js`, `js/app.js`: Oberfläche
- `sw.js`: Offline-Betrieb. **Nach jeder Änderung `VERSION` erhöhen**, sonst bleibt auf dem Handy die alte Fassung.
- `tests.html`: automatische Tests, über einen Webserver öffnen

Alle Datensätze liegen in einer Tabelle `datensatz` (Typ + Inhalt) und hängen an einem Athleten. Spätere Etappen brauchen dadurch meist keine Änderung an der Datenbank. Bei zwei Änderungen am selben Feld gewinnt die neuere.

Trainings- und Gesundheitsdaten gehören nicht in diesen Ordner, weil er veröffentlicht wird.

Lokal starten: `ruby -run -e httpd . -p 8123`, dann `http://localhost:8123` öffnen.
