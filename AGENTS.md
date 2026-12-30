# Stoa — Leitplanken für Agenten

**Neu in diesem Repo? Lies ZUERST `UEBERGABE.md`** — das Übergabe-Protokoll mit
Projektüberblick, Arbeitsweise, Verifikations-Pipeline, Architektur-Landkarte,
Fallstricken und dem Fokus der aktuellen Arbeit. `ROADMAP.md` hält den
Ideen-Backlog. Dieses Dokument hier enthält die bindenden Design-Leitplanken.

## Expo

Expo SDK 56 — vor API-Nutzung die versionierten Docs prüfen:
https://docs.expo.dev/versions/v56.0.0/ (expo-file-system hat die NEUE
klassenbasierte API: `File`/`Directory`/`Paths`, kein `FileSystem.*` mehr).

## Design-Leitplanken (Senklot-Design — bei JEDER Änderung einhalten)

Entscheidung des Nutzers vom 28.12.2026: Stoa trägt dasselbe Design wie
Senklot („Der Plan mit dem Lot“). Der griechische Stil davor (Marmor, Tempel,
Kuppel-Blau und Oliv, Cormorant) ist abgelöst. Das neue Design gilt für iPhone und Web.

- **Farben:** Petrol `teal` für Text, Symbole und Punkte, `fill` für gefüllte
  Flächen, darauf immer `auf`. Weißer Grund, helle Blätter. Rot (`danger`) und
  Ocker (`warning`) stehen nur als Text oder Symbol da, nie als Fläche oder
  Kante. Immer über `useColors()`, nie fest eintragen. Beide Sätze sind in
  `farben.test.ts` auf Lesbarkeit gemessen.
- **Listenfarben** sind gespeicherte Kennungen. Angezeigt wird ihr Ton über
  `useListenTon()`, nie die Kennung selbst.
- **Schrift:** DM Sans für alles, Source Serif 4 nur für Seiten-, Blatt- und
  Fenstertitel. Keine Versalien, keine Sperrung, kein Relief. Immer über
  `<Type variant=…>`; Eingaben über `@/components/TextInput`. Schnitte kommen
  aus `theme/schrift.ts`, nie über `fontWeight` allein (iOS fände sie nicht).
- **Grund:** weißer Plan mit leisem Raster (`Backdrop`), nur hinter Blättern.
  `Screen` bringt ihn mit — nie ein zweites Mal einsetzen.
- **Flächen:** Blätter (`GlassPanel`) mit feiner Kontur, ohne Schatten.
  Schatten nur für Schwebendes: Fenster, Inseln, Meldung. Keine Verläufe, kein
  Glas, kein Blatt im Blatt.
- **Radien nach Rolle:** Zeile 8, Feld und Knopf 12, Blatt 16, Fenster und
  Insel 24. Rund ist nur, was allein ein Plus trägt.
- **Auswahl** = Fläche `auswahl` plus Kontur. Ein/Aus ist ein `Schalter`, eines
  aus wenigen ein `Segment`, Abhaken ein eckiges `Kaestchen`. Höchstens ein
  gefüllter Knopf je Ansicht.
- **Das Lot** heißt „hier stehst du“ und kommt nur in der Navigation und an der
  Anmeldung vor. Die Messlatte (`ProgressLine`) zeigt Menge gegen Ziel. Beides
  ist nie Schmuck.
- **Breiten:** bis 759 px schwebende Fußinsel, ab 760 px dunkle Seitenleiste
  (`useBreit()`). Abstände unten immer über `useFussraum()`.
- **Bewegung:** zurückhaltend (Reveal/PressableScale/PopIn), „Bewegung
  reduzieren“ gilt überall. In der Regel unter 300 ms, nie ease-in, nie aus dem Nichts (kleinste
  Größe 0,9). Was in einer Liste kommt und geht, steht in `Zeile`, was sich auf
  Tippen öffnet, in `Klapp`. Was sich beim Tippen auf der Tastatur ändert (Suche,
  Filter: `Reveal ruhig`) und der Wechsel der Reiter bleiben ohne Bewegung. Wischen an Zeilen immer über
  `Wischzeile`: folgt dem Finger eins zu eins, Fläche `auswahl`, gefüllt (`fill`,
  Schrift `auf`) erst, wenn die Aktion beim Loslassen gilt. Fenster immer über
  `BottomSheet` oder `Vollbild`. Was an eine neue Stelle rückt, über `Gleitet`.
  Federn schwingen nie über. Felder rückt im Browser nur `tastatur.web.ts` ins Bild.
- **Lange Listen** kommen über `useNachschub` und `<Nachschub>`, nie alles auf einmal.
  Rückrufe an `TaskRow` hängen nur an `task`. Eine Fläche zum Schreiben bekommt
  `schreibRoller`: dort bleibt die Tastatur beim Rollen offen.
- **Verknüpfungen** führen beim Antippen ans Ziel, gelöst wird nur über das ✕
  (`Verweise`); Termine immer über `terminWeg()`. Was man löscht, löst oder
  verwirft, bietet „Rückgängig“ an.
- **Haushaltsbuch** bleibt ohne Wertung: kein Rot, keine Mahnung, keine Prozente.
  Beträge in Cent, angezeigt über `euro()`/`mitVorzeichen()`, geschrieben über
  `haushaltQueries`. Wo es auftaucht, hängt es an `settings.haushalt`.
- **Fenster, die von überall aufgehen** (Buchung, Aufgabe als Termin), laufen über
  `lib/fenster.ts`, nie über eigenen Zustand je Bildschirm.
- **Sprache:** UI-Texte deutsch, ruhig, ohne Ausrufezeichen-Duktus;
  Feature-Namen bleiben (Abendbetrachtung, Braindump).
  **Personen heißen „Person", nie „Mensch"** (seit v1.76.0 durchgängig
  umbenannt — in UI, Kommentaren und Bezeichnern; ältere UEBERGABE-Einträge
  tragen noch das alte Wort, weil sie ein Protokoll sind, kein Sollzustand).

## Arbeitsweise

- Jede Stufe verifizieren: `npx tsc --noEmit`, `npx jest --ci`,
  `npx expo export --platform web --clear` + Playwright-Tour gegen `dist`.
- Deutsche Commit-Messages; Branch `claude/erinnerungen-app-roadmap-qzck75`,
  danach Fast-Forward-Merge auf `main` (stellt die Web-App live; der iPhone-Build „iOS IPA“ startet nur von Hand).
- Bei jedem Release `app.json`: `version` und `ios.buildNumber` erhöhen.
- Der Gemini-Schlüssel gehört NUR in die App (Keychain) — nie in Code,
  Commits oder Tests; Assistent bleibt strikt opt-in.
