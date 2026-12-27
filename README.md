# Erinnerungen

Persönliche Erinnerungen-App im Cairn-Design (Liquid Glass, Teal/Indigo) —
ein Nutzer, ein Gerät, alles lokal, kein Backend.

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
IndexedDB im Web) · TanStack Query · zustand · expo-notifications (lokal, kein Push).

## Als Web-App

```bash
npm run build:web  # → stoa-web.zip
```

Den **Inhalt** der ZIP-Datei (samt der versteckten `.htaccess`) in den
Hauptordner der Subdomain hochladen, https muss für sie aktiv sein. Bei einer
neuen Version alles überschreiben; die Daten der Nutzer liegen in ihrem Browser
und bleiben dabei unberührt. Der Build erwartet eine eigene (Sub-)Domain, keinen
Unterordner.

Der Bestand liegt in IndexedDB des jeweiligen Browsers — kein Konto, kein
Abgleich zwischen Geräten. Umzug geht über Backup → Wiederherstellen. Nicht im
Browser: Gerätekalender (stattdessen ein eigener), Diktat, Face ID. Mitteilungen
kommen nur, solange Stoa offen ist. „Sichern" am iPhone legt dem Backup eine
Abschrift der Kalendertermine bei; aus dem Browser heraus gehen Termine als
Kalender-Datei (`.ics`).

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
