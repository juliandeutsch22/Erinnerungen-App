# Web-App ausliefern

Jeder Push auf `main` startet den Ablauf **Web-App** (`.github/workflows/web.yml`):
prüfen → Datenbank und Funktionen einspielen → App bauen und auf Firebase
Hosting stellen → nachsehen, ob sie live ist. Scheitert ein Schritt, geht danach
nichts live. Von Hand: *Actions → Web-App → Run workflow*.

| Was | Wo |
|---|---|
| Daten, Anmeldung, Dateien, Mitteilungen | Supabase, ein **eigenes** Projekt für Stoa |
| Die Seite selbst | Firebase Hosting |
| `stoa.senklot.at` | DNS bei World4you, zeigt auf Firebase |

## Einmal einrichten

### 1. Supabase

1. Auf supabase.com ein **neues** Projekt anlegen (nicht das von Senklot — dort
   liegen Kundendaten). Region in der EU, z. B. Frankfurt. Das
   Datenbankpasswort aufheben.
2. Drei Werte notieren:
   - **Project Settings → General → Project ID**
   - **Project Settings → API Keys:** der öffentliche Schlüssel (`anon` oder
     `publishable`). Nie `service_role` oder `secret` — damit bricht der Bau ab.
   - **Account → Access Tokens:** ein neues Token

### 2. Firebase

1. Auf console.firebase.google.com ein Projekt anlegen und **Hosting** einmal
   öffnen („Jetzt starten", die Schritte durchklicken genügt).
2. In der Google-Cloud-Konsole unter *IAM & Verwaltung → Dienstkonten* ein Konto
   mit der Rolle **Firebase Hosting-Administrator** anlegen und einen Schlüssel
   als JSON herunterladen.

### 3. GitHub

*Settings → Secrets and variables → Actions → New repository secret:*

| Secret | Inhalt |
|---|---|
| `SUPABASE_PROJECT_REF` | Project ID |
| `SUPABASE_ANON_KEY` | öffentlicher Schlüssel |
| `SUPABASE_ACCESS_TOKEN` | Access Token |
| `SUPABASE_DB_PASSWORD` | Datenbankpasswort |
| `FIREBASE_SERVICE_ACCOUNT` | ganzer Inhalt der JSON-Datei |

Strenger geht es mit Umgebungen (*Settings → Environments*, beide nur für
`main`): `supabase-produktion` bekommt die vier Supabase-Werte, `production` das
Dienstkonto und dazu noch einmal `SUPABASE_PROJECT_REF` und `SUPABASE_ANON_KEY`.

Läuft die App unter einer anderen Adresse als `https://stoa.senklot.at`, gehört
sie als **Variable** (nicht Secret) `STOA_ADRESSE` dazu.

### 4. Adresse

Firebase → *Hosting → Benutzerdefinierte Domain hinzufügen* → `stoa.senklot.at`.
Die angezeigten Einträge bei World4you unter *DNS* von `senklot.at` für den
Namen `stoa` eintragen; ein schon vorhandener A-, AAAA- oder CNAME-Eintrag für
`stoa` muss weg. Die übrigen Einträge der Domain bleiben unberührt. Das
Zertifikat stellt Firebase aus, das kann einige Stunden dauern. Bis dahin läuft
die App unter `https://<firebase-projekt>.web.app` (Links aus Mails führen aber
schon nach `stoa.senklot.at`).

## Nutzer anlegen

Supabase → *Authentication → Users → Add user → Create new user*: E-Mail und
Passwort eintragen, **Auto Confirm User** anhaken. Das Passwort ändert die
Person danach in Stoa unter *Einstellungen → Konto*.

Registrieren kann sich niemand. Der Ablauf schaltet das bei jeder Auslieferung
ab und bricht ab, wenn es danach noch offen ist.

**Damit „Passwort vergessen" und Einladungen ankommen**, braucht Supabase ein
eigenes Postfach: *Authentication → Emails → SMTP Settings*, zum Beispiel mit
einem Postfach bei World4you. Ohne das verschickt Supabase nur wenige Mails und
nur an Mitglieder des Supabase-Teams. Dort lassen sich auch die (englischen)
Mailtexte ändern.

Löschen: zuerst unter *Storage → dateien* den Ordner mit der Kennung der Person,
dann den Nutzer. Alles Übrige geht mit ihm.

## Gut zu wissen

- **Gratis-Tarif von Supabase:** hält das Projekt nach einer Woche ohne Nutzung
  an (im Dashboard wieder starten), 1 GB Dateien, 50 MB je Datei, und **keine
  Sicherungen der Datenbank**. Stoas eigene Backups liegen im selben Projekt;
  ab und zu ein Backup herunterladen bleibt sinnvoll.
- **Etwas ist schiefgegangen:** Firebase → *Hosting* → Versionsverlauf →
  *Rollback* stellt die vorige App sofort wieder her. Die Datenbank geht nicht
  zurück; Migrationen dürfen einer älteren App deshalb nie etwas wegnehmen.
- **Eine Migration liegt einmal ein, für immer.** Nie eine alte Datei ändern,
  immer eine neue mit späterem Zeitstempel.

## Örtlich

```bash
npx supabase@2.119.0 start          # Docker nötig
cp .env.example .env.local          # Schlüssel aus `npx supabase@2.119.0 status`
npm run web
npm run pruefen:supabase            # Zugriff, Zusammenführen, Mitteilungen
```
