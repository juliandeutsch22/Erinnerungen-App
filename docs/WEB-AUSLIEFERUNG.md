# Web-App ausliefern

Jeder Push auf `main` startet den Ablauf **Web-App** (`.github/workflows/web.yml`):
prüfen → Projekt einstellen → bauen → Regeln und Functions → App → nachsehen, ob
sie live ist. Scheitert ein Schritt, geht danach nichts live. Von Hand:
*Actions → Web-App → Run workflow*.

Alles liegt in einem eigenen Firebase-Projekt (Frankfurt, `europe-west3`):
Anmeldung, Daten (Firestore), Dateien (Cloud Storage), Mitteilungen (Functions)
und die Seite selbst (Hosting). World4you liefert nur die Adresse.

## Einmal einrichten

### 1. Projekt anlegen

[Google Cloud Shell](https://shell.cloud.google.com) öffnen, einfügen, Enter:

```bash
curl -fsSLo anlegen.sh https://raw.githubusercontent.com/juliandeutsch22/Erinnerungen-App/main/scripts/firebase-anlegen.sh && bash anlegen.sh
```

Das Skript legt Projekt, Dienstkonto, Rechte und eine Budgetwarnung an und lädt
`stoa-dienstkonto.json` herunter. Es fragt nur, über welches Abrechnungskonto
gerechnet wird — eines muss es geben (mit Kreditkarte), sonst erlaubt Google
weder Dateien noch Functions.

### 2. GitHub

*Settings → Secrets and variables → Actions → New repository secret*:
`FIREBASE_SERVICE_ACCOUNT` mit dem **ganzen Inhalt** der Datei. Danach die Datei
löschen: wer sie hat, kommt an alles.

**Nur der Schlüssel des eigenen Stoa-Projekts.** Der Ablauf überschreibt Seite,
Regeln und Anmeldung des Projekts, zu dem er gehört. Er bricht deshalb ab, bevor
er etwas ändert, wenn die Projekt-ID nicht mit `stoa-` beginnt oder dort schon
eine andere App läuft. Heißt das eigene Projekt anders, gehört seine ID als
**Variable** `STOA_PROJEKT` dazu.

Läuft die App unter einer anderen Adresse als `https://stoa.senklot.at`, gehört
sie als **Variable** (nicht Secret) `STOA_ADRESSE` dazu.

### 3. Ausliefern

*Actions → Web-App → Run workflow* (oder ein Push auf `main`). Der erste Lauf
richtet Datenbank, Speicher und Anmeldung ein. Danach läuft die App unter
`https://<projekt>.web.app`.

### 4. Adresse

[Firebase-Konsole](https://console.firebase.google.com) → *Hosting →
Benutzerdefinierte Domain hinzufügen* → `stoa.senklot.at`. Die angezeigten
Einträge bei World4you unter *DNS* von `senklot.at` für den Namen `stoa`
eintragen; ein schon vorhandener A-, AAAA- oder CNAME-Eintrag für `stoa` muss
weg. Die übrigen Einträge der Domain bleiben unberührt. Das Zertifikat stellt
Firebase aus, das kann einige Stunden dauern.

## Nutzer anlegen

Firebase-Konsole → *Authentication → Users → Nutzer hinzufügen*: E-Mail und ein
Passwort mit mindestens acht Zeichen. Das Passwort ändert die Person danach in
Stoa unter *Einstellungen → Konto* oder über „Passwort vergessen" — die Mail
dazu verschickt Firebase von selbst (sie landet anfangs gern im Spam).

Registrieren kann sich niemand. Der Ablauf schaltet das bei jeder Auslieferung
ab, versucht es dann selbst und bricht ab, wenn es gelingt.

Löschen: denselben Nutzer in der Konsole löschen. Sein Bestand und seine Dateien
gehen in der folgenden Nacht von selbst mit.

## iPhone-Kalender

Jede Person verbindet ihren Kalender selbst: in Stoa unter *Einstellungen →
iPhone-Kalender*, mit der E-Mail ihres Apple-Accounts und einem app-spezifischen
Passwort. Es liegt in Firestore unter `icloud/{uid}`, für die App gesperrt; wer
das Firebase-Projekt verwaltet, könnte es dort lesen. „Trennen“ löscht es sofort,
aus den täglichen Sicherungen ist es nach sieben Tagen weg. Endgültig macht es
der Widerruf bei Apple.

## Google-Kalender

Unter *Einstellungen → Google-Kalender*, zwei Wege:

**Mit Anmeldung (lesen und ändern).** Google lässt Programme nur über einen
eigenen OAuth-Client hinein. Den legt man einmal selbst an, die Schritte stehen in
der App unter „Bei Google anmelden“:

1. [Einrichtung im „Personal mode“](https://console.cloud.google.com/auth/overview/personal)
   mit dem Google-Konto öffnen, dem der Kalender gehört. Er braucht keine Prüfung
   durch Google, gilt aber nur für genau dieses Konto.
2. Anwendungstyp *Web application*, als *Authorized redirect URI* die Adresse aus
   der App: `https://europe-west3-PROJEKT.cloudfunctions.net/googleZurueck`.
3. Im selben Projekt *Google Calendar API* und *CalDAV API* einschalten.
4. Client-ID und Clientschlüssel in Stoa eintragen (oder den Inhalt der JSON-Datei)
   und bei Google zustimmen.

Client-Daten und Anmeldung liegen unter `google/{uid}`, für die App gesperrt. Beim
Trennen zieht Stoa die Zustimmung bei Google zurück.

**Mit der „Privatadresse im iCal-Format“ (nur lesen).** Ohne Einrichtung, je
Kalender eine Adresse; auch für Kalender aus einem anderen Google-Konto. Sie liegt
ebenso gesperrt; endgültig entwertet sie „Zurücksetzen“ bei Google.

## Gut zu wissen

- **Kosten:** Gratis sind unter anderem 1 GB Datenbank, täglich 50.000 Lese- und
  20.000 Schreibvorgänge und 2 Mio. Function-Aufrufe im Monat (die Minutenuhr
  braucht davon rund 45.000). Dateien kosten in der EU ab dem ersten Byte, das
  sind Cent je GB und Monat. Die Budgetwarnung schickt Mails, sie **stoppt
  nichts**.
- **Sicherungen:** Die Datenbank wird täglich gesichert und sieben Tage
  aufgehoben (nicht die Dateien). Stoas eigene Backups liegen im selben Projekt;
  ab und zu eines herunterzuladen bleibt sinnvoll.
- **Etwas ist schiefgegangen:** Firebase → *Hosting* → Versionsverlauf →
  *Rollback* stellt die vorige App sofort wieder her. Functions und Regeln gehen
  dabei nicht zurück; sie dürfen einer älteren App deshalb nie etwas wegnehmen.

## Örtlich

Braucht Java 21.

```bash
npm install && npm install --prefix functions
cp .env.example .env.local
npm run server          # Firebase-Emulator
npm run web             # Nutzer: http://127.0.0.1:9099 kennt jede Registrierung
npm run pruefen:server  # Zugriff, Zusammenführen, Mitteilungen, iPhone-Kalender
```
