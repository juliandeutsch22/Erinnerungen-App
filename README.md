# Erinnerungen

Persönliche Erinnerungen-App im Senklot-Design (weißer Plan mit Raster, Petrol) —
am iPhone alles lokal ohne Konto; als Web-App hinter einer Anmeldung, mit
Firebase als Speicher.

Fahrplan: [FAHRPLAN_ERINNERUNGEN_APP.md](./FAHRPLAN_ERINNERUNGEN_APP.md)

## Entwicklung

```bash
npm install
npm run web        # Web-App im Entwicklungsmodus
npm start          # Expo Go (QR-Code)
npm run typecheck  # TypeScript
npm test           # Jest (Parser, Wiederholungs-Logik)
```

## Stack

Expo SDK 56 · TypeScript strict · expo-router · expo-sqlite (Repository-Pattern,
im Web IndexedDB als Arbeitskopie von Firestore) · TanStack Query · zustand ·
expo-notifications (iPhone, lokal) · Web Push (Browser).

## Als Web-App

Ausgeliefert wird über GitHub: jeder Push auf `main` startet den Ablauf
**Web-App**. Einrichten, Nutzer anlegen, örtlich entwickeln:
[docs/WEB-AUSLIEFERUNG.md](./docs/WEB-AUSLIEFERUNG.md).

Der Bestand liegt im Konto; der Browser hält eine Arbeitskopie und trägt damit
auch ohne Internet. Registrieren kann man sich nicht. Die iPhone-App gleicht
nicht mit dem Konto ab — Umzug über Backup → Wiederherstellen. Nicht im Browser:
Outlook-Kalender (der iPhone-Kalender lässt sich über iCloud verbinden, Google zum Lesen),
Diktat, Face ID, Adressbuch.

## Aufs iPhone (ohne Developer-Account, Fahrplan §6)

**Option A — mit Mac:** `npx expo prebuild -p ios`, `ios/Erinnerungen.xcworkspace` in
Xcode öffnen, Team = „(Personal Team)", iPhone per Kabel, ▶︎ Run.
Alle ≤ 7 Tage neu signieren (anstecken, ▶︎ — 30 Sekunden).

**Option B — ohne Mac:** GitHub-Action **iOS IPA** manuell starten
(Actions → „iOS IPA" → Run workflow) → Artifact `erinnerungen-unsigned.ipa`
herunterladen → mit [Sideloadly](https://sideloadly.io) (oder AltStore) und der
kostenlosen Apple-ID signieren & übers Kabel installieren. Erneuern ≤ 7 Tage:
gleiches Spiel, 1 Klick.

Auf dem iPhone einmalig: Einstellungen → Allgemein → VPN & Geräteverwaltung →
Entwickler-App vertrauen. Vor dem Nachsignieren: Backup-Export in den
Einstellungen der App (Daten bleiben bei gleicher Bundle-ID ohnehin erhalten).

⚠️ Benachrichtigungen (M4) final nur auf echtem Gerät testen — Expo Go
verhält sich anders (Fahrplan §8.4).
