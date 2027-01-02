# ÜBERGABE-PROTOKOLL — Stoa

Stand: **v1.99.0 (Build 145)**, Jänner 2027 · Branch-Modell siehe §3.

> ⚠️ **Native-Falle (gekostet: mehrere Fehl-Releases):** `Easing` für Reanimated
> **immer** aus `react-native-reanimated` importieren, NIE aus `react-native`.
> RNs `Easing.bezier` ist eine JS-Funktion — in einem Reanimated-`withTiming`/
> `withRepeat`-Worklet läuft sie am Gerät auf dem UI-Thread, wo sie nicht
> existiert → **harter nativer Absturz**, während der Web-Build (Worklet auf dem
> JS-Thread) fröhlich weiterläuft. Das ist genau der Chat-Absturz „beim Senden"
> gewesen (v1.24.0–v1.27.1): `motion.tokens.ts` zog `Easing` aus `react-native`,
> `Appear` schob es in `withTiming`. Web-Tests konnten es NIE zeigen — nur das
> Gerät. Merke: stürzt etwas nur nativ ab, aber nie im Web, zuerst nach
> JS-Funktionen in Worklets suchen (Easing, Callbacks ohne `worklet`-Direktive).

Dieses Dokument macht eine neue Session sofort arbeitsfähig. Lies zusätzlich
`AGENTS.md` (bindende Design-Leitplanken) und `ROADMAP.md` (Ideen-Backlog).

---

## 1. Was ist Stoa — und für wen

Persönliche **Single-User-iOS-App** für Julian: Erinnerungen/Aufgaben, Gerätekalender
(EventKit), Notizen, KI-Assistent (eigener Gemini-Schlüssel), Abendbetrachtung
(Journal), Fotos & Dokumente an Terminen, Backup. **Alles lokal, kein Backend,
keine laufenden Kosten.** Verteilung: unsigniertes IPA über die GitHub Action
(läuft bei Push auf `main`) → Sideload mit 7-Tage-Signatur-Zyklus.

**Ethos (wichtiger als jedes Feature):** ruhig, mediterran-antik, kein Druck.
Kein Alarm-Rot, keine Schuld-Zähler, keine Engagement-Tricks. Überfälliges ist
ruhiges Indigo. Weniger App ist ein Feature. Der Name „Stoa" ist **vorläufig**
— der Nutzer ist damit noch nicht ganz zufrieden; Vorschläge willkommen, aber
nur auf Nachfrage.

**Nie ändern:** `slug`/`scheme` = `stille`, `bundleIdentifier` = `app.julian.stille`
(Sideload-Identität). Nur `name` ist der Anzeigename.

## 2. Wie der Nutzer arbeitet — und was er erwartet

- **Sprache:** Deutsch. Berichte in klarer Prosa, kurz strukturiert; bei
  UI-Arbeit Screenshots mitliefern (Playwright-Shots per SendUserFile).
- **Muster:** Er fragt oft erst nach Meinung/Ideen → Antwort als nummerierte
  Liste mit ehrlicher Empfehlung → er wählt („1, 3, 5 umsetzen", „ja starte
  direkt") → dann **voll umsetzen ohne Rückfragen**, in vollem Umfang.
- **Jede Stufe ist ein Release:** verifizieren (§4) → `app.json` `version`
  **und** `ios.buildNumber` erhöhen → deutscher Commit → Push auf den
  Arbeits-Branch → **Fast-Forward-Merge auf `main`** (löst den IPA-Build aus).
- **Fehlerberichte kommen als Screenshots** vom iPhone. Erst Ursache
  diagnostizieren und benennen, dann fixen, dann als Release ausliefern.

### Sicherheitsregeln (nicht verhandelbar)
- Der **Gemini-Schlüssel wird NIE angefordert oder eingesehen** — er lebt nur
  in der App (Keychain via `lib/secureKey.ts`). Tests laufen mit gemockter API
  (`page.route('**/generativelanguage.googleapis.com/**', …)`).
- Der Assistent ist strikt **opt-in**; ohne Schlüssel bleibt die App vollständig
  offline. Nie ohne Bestätigungs-Tipp in den Datenbestand schreiben
  (Aktions-Karten-Muster).
- Die **Abendbetrachtung verlässt das Gerät nie** unaufgefordert (bewusst nicht
  im App-Schnappschuss).
- Keine KI-Modell-IDs der Entwicklungsumgebung in Commits/Artefakten; den von
  der Umgebung vorgegebenen Commit-Footer exakt übernehmen.

## 3. Git & Release

- Entwicklung auf dem von der Session vorgegebenen `claude/…`-Branch,
  danach `git checkout main && git merge --ff-only <branch> && git push origin main`
  und zurück auf den Branch. Öffentliches Repo — nichts Privates committen.
- Commit-Messages: Deutsch, erste Zeile = was + Versionsnummer.
- `main` = ausgeliefert. Kein Commit auf `main` ohne volle Verifikation.

## 4. Verifikations-Pipeline (Pflicht vor jedem Commit)

```bash
cd /home/user/Erinnerungen-App        # Shell-cwd springt gern auf /home/user zurück!
npx tsc --noEmit
npx jest --ci                          # aktuell 382 Tests
npx expo export --platform web --clear # Web-Build als Smoke-Test
```

**Was Jest seit v1.61.0 mitprüft:** `data/sqliteRepositories.test.ts` führt die
sieben `Sqlite*`-Repositories gegen echtes SQLite aus (`node:sqlite` statt
`expo-sqlite`, siehe `data/testing/expoSqliteNode.ts`). Damit ist der Code, der
auf dem Telefon die Daten hält, kein toter Text mehr — vorher wurde er von
keiner Stufe der Pipeline ausgeführt (§8.39/§8.57). Ein Stellvertreter, kein
Beweis: was dort rot ist, geht auf dem Gerät sicher schief; grün heißt nur
„kein Fehler dieser Klasse".

**Playwright-Tour gegen `dist`** (UI-Änderungen immer so verifizieren):
- Chromium: `/opt/pw-browsers/chromium`, Modul:
  `require('/opt/node22/lib/node_modules/playwright/index.js')`
- Server: `(npx serve /home/user/Erinnerungen-App/dist -l 8899 >/dev/null 2>&1 &) ; sleep 3`
  — **Absolutpfad** (cwd-Reset!), Prozess stirbt zwischen Bash-Aufrufen.
- Kein Deep-Link (`serve` hat keinen SPA-Fallback) → immer in der App navigieren.
- Gemini mocken via `page.route`; Uhrzeit einfrieren via
  `page.clock.setFixedTime(new Date('…'))` (Abendbetrachtung erscheint ab 18 Uhr).
- Mehrdeutige „Zurück"-Buttons im Stack → `.last()`; Web-Artefakte (Klick-
  Durchschlag nach Drags, Cormorant-Render während Transforms) nicht mit
  iOS-Bugs verwechseln. Natives (Tastatur, Picker, QuickLook, EventKit,
  Notifications) ist im Web nicht prüfbar → im Bericht ehrlich als
  „am Gerät gegenprüfen" ausweisen.

## 5. Architektur-Landkarte

```
src/app/            expo-router: (tabs)/{heute,kalender,notizen,listen,suche}
                    + einstellungen, chats, chat/[id], braindump, journal,
                    rueckblick, notiz/[id], aufgabe/, liste/, filter
src/components/     Design-System + Feature-Bausteine (§6)
src/data/           Repository-Muster: Interface + InMemory (Web/Tests) +
                    Sqlite* (lazy require) + Factories/Singletons in index.ts
                    + __set*ForTests-Injektoren; TanStack-Query-Hooks in
                    *Queries.ts; db.ts = CREATE TABLE IF NOT EXISTS +
                    try/catch-ALTER-Migrationen; backup.ts (§7)
src/lib/            Reine Logik (immer testbar halten!): taskLogic, noteLogic,
                    journalLogic, calendarLogic, dayTimeline, quickAddParser,
                    assistant, autoBackup, orphanDocuments, notifications,
                    deviceCalendar, deviceReminders, photos, documents, dates …
src/theme/          Tokens, ThemeProvider, settings.store (zustand persist)
```

**Grundregeln:**
- Termine leben am iPhone **nur** im Gerätekalender (EventKit; Web siehe §8.94) — unsere DB hält bloß
  Verknüpfungen über `eventId` (Tasks, Notizen, Fotos, Dokumente, Chats).
- Neue Features bekommen: Repository (3 Implementierungen) + Query-Hooks +
  reine Logik in `lib/` **mit Jest-Test** + Backup-Integration + ggf. Suche.
- Startlogik in `_layout.tsx` (Reihenfolge beachten): Hydration → Notification-
  Kategorien/Fenster + Journal-Erinnerung neu planen → Keychain-Hydration →
  wöchentliches Auto-Backup → Dokumente-Aufräumer → AppState-Listener
  (Aufwachen = Queries invalidieren, sonst zeigt „Heute" morgens gestern).

## 6. Design — bindend (Langfassung in AGENTS.md)

Senklot-Design seit v1.82.0: weißer Plan mit Raster, Petrol, DM Sans, Serife
nur für Titel, Blätter mit feiner Kontur, Schatten nur für Schwebendes. Handy
mit Fußinsel, ab 760 px dunkle Seitenleiste mit Lot. Ältere Einträge in §8
beschreiben den griechischen Stil davor — Protokoll, kein Sollzustand.
Bewegung ruhig (`Reveal`, `PressableScale`, `PopIn`, `Appear` — kleiner
Mount-Auftritt: Opacity + optional Versatz/Skalierung über die `Ease`/`Dur`-
Tokens, Shared-Value-basiert = web+nativ robust, `skip`/Reduced-Motion → sofort
da). Im Chat: Nutzer-Nachricht tritt von rechts auf, Streaming-Text steigt
sanft an die Stelle der Denk-Punkte, Aktionskarte blendet aus scale 0.96 ein —
aber NUR neue Nachrichten (geladener Verlauf via `skip` sofort da). Wischen immer
über `Wischzeile` (Fläche `auswahl`, gefüllt erst, wenn sie beim Loslassen gilt).
UI-Texte deutsch und gelassen.

**Bausteine zuerst wiederverwenden:** Type, GlassPanel/GlassButton, Seam, Chip,
PressableScale, Reveal, BottomSheet (+SheetParts), Vollbild, Wischzeile,
DisclosureChevron, StateView (Empty/Loading), KeyboardDone, Highlighted,
PhotoStrip/PhotoViewer, DocumentStrip, JournalCard, LinkedNotes/LinkedChats,
ChatLinkSheet, QuickAdd, TaskRow/EventRow, WeekStrip, DayTimeAxis,
MiniCalendar/CalendarMonth, ProgressLine, PulseDot, TaskCheck, Schalter,
Segment, Kaestchen, Lot, Seitenleiste.

## 7. Feature-Inventar (v1.16.0) — Kurzreferenz

- **Sperre (optional):** Face-ID-/Code-Sperre beim Öffnen und beim Aufwachen
  aus dem Hintergrund (`AppLockGate` in `_layout.tsx`, `lib/appLock.ts`,
  `appLockEnabled` im Store; Schalter in den Einstellungen nur, wenn das Gerät
  Biometrie/Code kann). Web/ohne Hardware: greift nie. **Am Gerät gegenprüfen.**
- **Teilen:** Notiz (Body) und Liste (formatierter Text — Überschrift, Ziel/
  Deadline, offene/erledigte Aufgaben, Unteraufgaben) via Share-Sheet
  (`lib/share.ts` + reine `lib/shareText.ts` mit Test); Share-Icon in der
  Kopfzeile von Notiz-Editor und Listen-Detail.
- **Assistent-Feinschliff:** Prompt-Chips im leeren Chat (kontextabhängig,
  `promptChips` in assistant.ts) und stiller Auto-Titel nach dem ersten
  Austausch (`generateChatTitle` über die Lite-Kette, `sanitizeChatTitle`
  rein+getestet; manuelles Umbenennen gewinnt immer via `userRenamedRef`).
- **Erster Start:** einmalige Willkommens-Karte auf Heute (WelcomeCard.tsx:
  Lokal-Versprechen, QuickAdd-Tipp, erklärter Kalender-Zugriff, Assistent-
  Hinweis; `welcomeDismissed` im Settings-Store).
- **Papierkorb überall:** Aufgaben und Listen haben jetzt wie Notizen/Chats
  „Zuletzt gelöscht" (30 Tage, Sektion im Listen-Tab). `deletedAt` optional
  auf Task/List; useTasks/useLists liefern nur Aktive, der Papierkorb hat
  eigene Hooks. Listen-Löschung stempelt ihre aktiven Aufgaben mit DEMSELBEN
  Zeitstempel — Wiederherstellen bringt genau diese zurück. Endgültig =
  useDelete*Forever. Notifications/Duplizieren/Backup-Bericht filtern den
  Papierkorb.
- **Ehrliches Backup:** Export zeigt einen Bericht (summarizeBundle/
  describeSummary in backup.ts) inkl. Dokumenten ohne eingebetteten Inhalt
  (> 10 MB) — der offene Faden von früher ist damit geschlossen.
- **Heute:** Tages-Bilanz, Überfällig (+ „Auf heute"), chronologischer Tagesplan
  (Termine+Aufgaben verschmolzen, Jetzt-Marker), Ohne Uhrzeit, Erledigt
  (einklappbar), Wochenvorschau, QuickAdd (deutscher Parser: „morgen 18 uhr",
  „in 3 tagen", „monatsende", Listen-#, …), Abendbetrachtungs-Karte ab 18 Uhr.
- **Kalender:** Monat + Wochenband + Agenda, Event-Editor (BottomSheet) mit
  Aufgaben am Termin, verknüpften Notizen/Chats, Fotos, Dokumenten (Picker →
  Container-Kopie → QuickLook), mehrtägigen Terminen, Timeboxing.
- **Notizen:** Apple-Notes-Parität (Datumsgruppen, Anheften, 30-Tage-Papierkorb),
  Checklisten-Block, Verknüpfung zu Aufgabe/Termin, Editor-Tastatur gelöst.
- **Listen/Projekte:** Ziel + Deadline + Fortschritt, Vorlagen (duplizieren),
  Tags, Unteraufgaben, Smart-Filter (gespeichert), Drag&Drop. **Tag-Chips auf
  der Aufgabenzeile sind tippbar** → `/filter?tag=…` (Ad-hoc-Ansicht für genau
  diesen Tag).
- **Assistent:** Chats (30-Tage-Papierkorb, umbenennbar über den Titel im
  Chat-Kopf, Löschen zweistufig), Verknüpfung an Termin (Snapshot-
  Kontext) / Notiz / Aufgabe (Live-Kontext), **App-Schnappschuss** in jedem
  Senden (Termine ~5 Wochen, offene Aufgaben, Listen, Notiz-Titel; abschaltbar;
  ohne Journal), `stoa-aktionen`-Block → Aktionskarte (einzeln abwählbar,
  deutsche Datumsanzeige; Aufgaben/Checklisten/Notizen anlegen — **Checkliste
  ohne verknüpfte Notiz wird als NEUE Notiz angelegt statt still verworfen**),
  „Plane meinen Tag", Braindump, „Als Notiz speichern", Datum immer im Prompt.
  **Antworten streamen** (SSE via `streamGenerateContent` + `expo/fetch`;
  reißt der Stream ab, zählt der schon erhaltene Text; ohne Stream-Support
  wird der SSE-Body am Stück geparst) und werden als **Markdown-Licht gesetzt**
  (`lib/markdown.ts` + `MarkdownText`: Listen, Überschriften in der Antiqua,
  fett/kursiv, tappbare Links); Nutzer-Nachrichten sind randlose tonale
  Flächen, Antworten frei gesetzter Text, Warten = drei atmende Punkte.
  Modell-Ketten: `gemini-3.5-flash` → `gemini-flash-latest`
  → 2.5 → 2.0; bei 429 Lite-Kette; bei 404 überall Live-Modellsuche (ListModels);
  5xx wandert durch die Ketten + 1 Retry nach 1,5 s.
  **Diktat (Sprach-Eingabe):** Mikrofon-Knopf in der Chat-Eingabe und im
  Braindump (`MicButton` + `lib/dictation.ts`, expo-speech-recognition).
  On-Device — die Stimme wird lokal zu Text, nur der Text geht in den
  bestehenden Fluss (kein Audio zu Google, keine KI-Änderung). Füllt nur das
  Feld, gesendet/sortiert wird manuell → alle Bestätigungs-Invarianten bleiben.
  Nativ echt, im Web reine visuelle Vorschau. **Am Gerät gegenprüfen.**
- **Abendbetrachtung:** 1 Eintrag/Tag, Autosave, stille Kette, Verlauf mit
  Bearbeiten/Löschen (zweistufig), optionale tägliche Erinnerung (überlebt
  Neuinstallation durch Neu-Planung beim Start), Suche, Backup.
- **Rückblick:** Galerie ALLER Termin-Fotos — auch gelöschter Termine
  (**deshalb Fotos nie automatisch aufräumen!**). Dokumente-Aufräumer dagegen
  entsorgt Anhänge von Terminen, die seit 60 Tagen fehlen (`orphanDocuments.ts`).
- **Backup:** JSON inkl. Fotos + Dokumente (≤ 10 MB/Datei) + Journal + Chats;
  wöchentliches Auto-Backup nach Dateien→Stoa→Backups (Rotation 4); Restore-
  Liste; Schutz-Backup vor jedem Import. Import-/Export-Import immer tolerant
  gegenüber alten Ständen (schemaVersion 1–3).
- **Import:** Apple-Erinnerungen (Dedupe), Notizen-Einfügen.
- **Suche:** Aufgaben (Titel, Notiz, **Tags und Unteraufgaben** — reine
  `taskMatchesQuery` in taskFilters.ts, getestet), Listen, Notizen, Chats,
  Dokumente, Abendbetrachtung — mit Treffer-Highlighting, Bereichs-Chips als
  Filter und „Zuletzt gesucht"
  (max. 6, lokal in den Settings; gemerkt beim Öffnen eines Treffers).
  Leerzustände app-weit über das zentrierte `EmptyState`-Muster (Glyphe in
  runder Stein-Well + Inschrift-Titel); Hinzufügen-Kacheln sind tonale Wells
  statt Strichlinien; Dunkelmodus liegt auf Schiefer-Blau statt reinem Schwarz.

## 8. Teuer erkaufte Fallstricke — nicht neu lernen!

1. **ReanimatedSwipeable:** `onSwipeableWillOpen(direction)` meldet die
   BEWEGUNGSrichtung — `'right'` = nach rechts gewischt = **linke** Aktion.
2. **Tastatur-Muster je Kontext:** Chat = KeyboardAvoidingView + scrollToEnd
   bei `keyboardWillShow`/`DidShow` + onLayout-Shrink-Pin. Heute/Journal =
   `automaticallyAdjustKeyboardInsets` + `scrollHandle` (Screen-Prop) +
   Fokus-Scroll. Notiz-Editor = `keyboardDismissMode="on-drag"` +
   `rejectResponderTermination={false}` (Refokus-Schleife!) + „Fertig" oben.
   Mehrzeilige Felder brauchen `KeyboardDoneBar` (+ `keyboardDoneProps`) —
   eine pro Fenster (Sheets/Modals sind eigene Fenster).
3. **expo-file-system SDK 56 = NEUE API:** `File`/`Directory`/`Paths`,
   `file.write(base64, {encoding:'base64'})`, `await file.base64()`,
   `create({overwrite:true})`. Kein `FileSystem.*` mehr.
4. **LLM-Antworten:** echte Zeilenumbrüche in JSON-Strings → `extractActions`
   parst zweistufig. System-Prompt braucht IMMER das heutige Datum.
5. **EventKit:** IDs können bei Sync flackern (deshalb 60-Tage-Frist im
   Aufräumer); Abfragefenster max. ~4 Jahre.
6. **iOS-Notifications:** max. 64 geplant → Fenster-Strategie in
   `notifications.ts`, nie `cancelAll`; geplante Notifications überleben keine
   Neuinstallation → beim Start neu planen (ohne Permission-Prompt!).
   **Aktionen („Erledigt"/„+1 Std") aus dem BEENDETEN Zustand:** der Live-
   `addNotificationResponseReceivedListener` allein reicht nicht — die
   app-startende Antwort kann vor dem Listener eintreffen. Deshalb beim Mount
   zusätzlich `getLastNotificationResponseAsync()` abfragen, mit Dedupe-Set
   über `identifier:actionIdentifier` (v1.20.1). Nur am Gerät prüfbar.
7. **Patch-Disziplin:** kritische UI-Edits nur mit gezielten Edits pro Datei,
   keine Batch-Regex-Skripte (haben schon stumm Edits verschluckt).
8. **Diktat/Mikrofon:** Beim Verlassen des Screens die native Erkennung mit
   `ExpoSpeechRecognitionModule.stop()` beenden, nicht nur die Listener
   entfernen — sonst bleibt das Mikrofon heiß und die Audio-Session offen
   (v1.22.0). Der Unmount-Effekt in `lib/dictation.ts` erledigt das.
9. **Backdrop bleibt PRO SCREEN** (nicht an die Wurzel ziehen): Ein Versuch mit
   EINEM Wurzel-Backdrop + transparenten Stack-Karten (v1.24.0) hat die Screens
   beim Tab-Wechsel durchscheinen lassen (keine Deckung mehr) und wurde in
   v1.24.1 zurückgenommen. Jeder Screen rendert wieder seinen eigenen opaken
   `<Backdrop>`; die Karten sind opak (`contentStyle.backgroundColor: colors.bg`).
   Das „Säule wandert beim Zurück-Wischen"-Thema ist damit bewusst NICHT über
   Transparenz gelöst — falls erneut angegangen, unbedingt zuerst am Gerät die
   Deckung bei Tab-/Stack-Wechseln prüfen.
10. ~~**Assistent-Generierung läuft IM Chat-Screen**~~ — **DIESER EINTRAG WAR
   FALSCH.** Der entkoppelte Store (v1.24.0) wurde in v1.24.1 zurückgenommen,
   weil er im Verdacht stand, den Chat am Gerät abstürzen zu lassen. Die
   tatsächliche Ursache war das `Easing` aus react-native in einem
   Reanimated-Worklet (gefunden in v1.27.2, siehe Warnkasten oben). Der Store
   war unschuldig. Seit v1.44.0 gibt es ihn wieder (`lib/assistantRun.ts`) —
   diesmal mit der Regel, die ihn sicher macht: **die laufende Funktion
   schreibt ausschließlich in den Store, nie in Komponenten-State.** Ein
   unmontierter Bildschirm ist damit kein Sonderfall, sondern nur ein Leser,
   der gerade nicht da ist. Lehre fürs nächste Mal: Wenn ein Verdacht sich als
   falsch erweist, gehört auch die daraus gezogene Regel widerrufen.
11. **Sprach-Schnellzugriff** (`components/QuickVoiceSheet.tsx`, v1.25.0): Der
   Mic-Knopf auf „Heute" öffnet ein Sheet (im absturzsicheren `BottomSheet`, KEIN
   eigener GestureDetector), das sofort diktiert; eine Sprechpause (Diktat
   `continuous:false` → `end`-Event → `listening=false`) schickt das Gesagte ohne
   Senden-Knopf an den Assistenten (`buildBraindumpContext` erzwingt den Aktions-
   Block, wie beim Braindump). Erkanntes wird bestätigt (Tipp), „Weiter sprechen"
   hängt an. WICHTIG: Diktat beim Schließen stoppen — das Sheet ist dauerhaft in
   „Heute" gemountet, also stoppt der `visible=false`-Effekt die Erkennung (das
   Unmount-Cleanup von `useDictation` greift hier NICHT). `QuickVoiceView` ist rein
   präsentativ (im Web pro Zustand screenshot-bar); das echte Zuhören nur am Gerät.
   Verweigerte Mikrofon-Berechtigung wird abgefangen: `useDictation` liefert
   zusätzlich `denied` (rein additiv), das Sheet zeigt dann einen ruhigen Hinweis
   mit „Einstellungen öffnen" statt endlosem „hört zu" (v1.25.1).
12. **Assistent legt Termine an** (v1.26.0): Aktions-Schema kennt `termine`
   (`assistant.ts`), Anlegen über `createAssistantEvent`/`useCreateAssistantEvents`
   in Chat/Braindump/Sprach-Sheet. `buildEventDraft` ist rein/getestet; das
   Schreiben in den Kalender ist nativ (nur am Gerät prüfbar).
13. **Teilen an Stoa — Stufe 1 (Deep-Link, v1.26.1):** Braindump liest einen
   `text`-Suchparameter (`stille://braindump?text=…`) und füllt das Feld vor.
   Der Nutzer richtet dazu einen iOS-Kurzbefehl „An Stoa senden" ein (Share-Sheet-
   Eingabe → URL-encoden → diesen Deep-Link öffnen). REIN JS, kein nativer
   Eingriff. Stufe 2 (echte native Share-Extension mit App Group) ist bewusst als
   eigener, sorgfältig zu verifizierender Build-Schritt geparkt.
14. **Steintextur (`assets/images/marble-*.jpg`, v1.32.0):** Zwei Fallen, beide
    kosten sonst einen halben Nachmittag.
    · `resizeMode="repeat"` KACHELT IM WEB NICHT — react-native-web legt genau
      EINE Kachel an, der Rest der Fläche bleibt leer. Am Gerät kachelt es
      korrekt, d. h. die Web-Verifikation zeigt etwas anderes als das iPhone.
      Deshalb bleibt es bei `cover`.
    · Weil `cover` das Blatt auf die Panelgröße skaliert, muss die Textur KLEIN
      (400x300) und die Körnung KRÄFTIG (stddev ≈ 4) angelegt sein. Die erste
      Fassung war 800x600 mit stddev 1,1 — beim Herunterskalieren blieb davon
      nichts als Papierweiß übrig, deshalb wirkten die Tafeln jahrelang wie
      Papier statt wie Stein. Erzeugt wird sie mit PIL (Zahn = Gauß-Rauschen,
      Patina = hochskaliertes Grobraster), rein tonal — Farbrauschen sieht nach
      Digital-Dreck aus, nicht nach Stein.
    · Der Steinton darf NICHT beliebig dunkler werden: der Backdrop-Verlauf hat
      einen hellen Ast (`#F6F3EA`), und eine Tafel unterhalb davon verschwindet
      im Grund. Der Backdrop ist tabu (AGENTS.md), also trägt die Kante die
      Plastizität, nicht der Kontrast.

15. **Was in den Einstellungs-Store wandert, gehört ins Backup — und wird dort
    vergessen.** `dayIntentions` (der Morgensatz des Bogens, v1.29.0) lag vier
    Releases lang außerhalb des Backups, weil `exportToJsonString` und
    `runAutoBackup` die Store-Felder EINZELN entgegennahmen und an vier
    Aufrufstellen hätten nachgezogen werden müssen. Seit v1.33.0 gibt es
    `BackupStoreSlice` (data/backup.ts) und `backupSlice()` (settings.store.ts):
    Ein neues Feld dort eintragen genügt, alle Aufrufer nehmen es automatisch
    mit, und tsc meldet jede Stelle, die noch fehlt. Beim nächsten persistierten
    Store-Feld also: erst `BackupStoreSlice` erweitern, dann alles andere.

16. **Aktions-Aufgaben können „schritte" tragen** (v1.34.0) — eine eingefügte
    Einkaufs-/Packliste wird EINE Aufgabe mit Checkliste, nicht N Aufgaben.
    Der eigentliche Fix ist die BÜNDELN-Regel in `SYSTEM_PROMPT` und
    `buildBraindumpContext`; ohne sie zerlegt das Modell die Liste wieder in
    Einzelaufgaben. Wer diese Prompts umschreibt, muss die Regel mitnehmen —
    der Test „Prompt und Braindump-Kontext verlangen das Bündeln" hält das fest.
    `subtasksFromSchritte`/`describeSchritte` (assistant.ts) werden von Chat,
    Braindump und Sprach-Sheet gemeinsam benutzt; `parseSchritte` nimmt auch
    einen einzelnen String mit Zeilenumbrüchen, weil Modelle das liefern.

17. **Aktions-Sprache = Werkzeugkasten des Assistenten** (v1.35.0). Sie war
    lange schmaler als das Datenmodell, in das sie schreibt — daher Fehler wie
    „Einkaufsliste → sechs Aufgaben". Eine Aktions-Aufgabe kann jetzt
    `schritte`, `wiederholung` (Rrule), `tags`, `notiz` und über `listen` sogar
    ein Projekt anlegen (Projekte werden VOR den Aufgaben erzeugt, damit `liste`
    darauf zeigen kann). **Regel für die Zukunft: Wenn Task/List ein Feld
    bekommt, gehört es hier mit hinein** — sonst drückt das Modell es falsch aus.
    Ungültige Wiederholungen werden verworfen (lieber einmalig als kaputt).
18. **Merkzettel** (`assistantMemory`, v1.35.0) — vom NUTZER geschriebene
    Vorgaben, die in jede System-Instruction wandern (vor dem Datenkontext,
    gedeckelt auf `MEMORY_LIMIT`). Bewusst KEIN Lernen der App über den Nutzer;
    das war die verworfene „Spiegel"-Idee. `askAssistant` nimmt den Merkzettel
    als PFLICHT-Parameter — so kann ihn keine Aufrufstelle stillschweigend
    vergessen, tsc meldet es.

19. **Der Assistent darf ÄNDERN** (`aenderungen`, v1.36.0) — verschieben,
    abhaken, umbenennen, Liste wechseln, in den Papierkorb. Vier Leitplanken,
    alle bewusst:
    · **Kein endgültiges Löschen**, auch nicht auf Bitte — nur der (wiederher-
      stellbare) Papierkorb. Steht so im SYSTEM_PROMPT und ist getestet.
    · Adressiert über `taskHandle` = die LETZTEN 6 Zeichen der ID. Der Anfang
      von `newId()` ist ein Zeitstempel und bei am selben Tag angelegten
      Aufgaben nahezu gleich — vorne abschneiden hätte Kollisionen erzeugt.
      `resolveTaskHandle` liefert bei unbekannt ODER mehrdeutig `null`; die
      Änderung fällt dann weg, statt die falsche Aufgabe anzufassen.
    · Ausgeführt über DIESELBEN Mutationen wie die Handbedienung
      (`useCompleteTask`/`useUpdateTask`/`useDeleteTask`) — sonst umgeht der
      Assistent die Wiederholungs-Logik und die Notification-Neuplanung.
    · Nur im CHAT, nicht im Braindump/Sprach-Sheet: dort gibt es keinen
      App-Überblick, also keine Handles.
    Die Aktionskarte zeigt jede Änderung im Klartext („umbenennen in … · auf
    Mo 3.8.") und ein unbekanntes Handle als „Nicht mehr gefunden".

20. **Werkzeuge / Function Calling** (v1.37.0) — der Assistent kann NACHSEHEN
    statt nur einen Datenabzug zu bekommen: `aufgaben_suchen` (auch Erledigtes,
    auch außerhalb der 40er-Kappung), `liste_inhalt`, `notiz_lesen` (der
    Überblick zeigt nur Notiz-TITEL). Regeln:
    · **Streng lesend.** Alles Schreibende bleibt im Aktions-Block mit
      Bestätigungskarte. Ein Werkzeug, das still etwas verändert, gibt es nicht
      und soll es nicht geben — ein Test hält die Werkzeugliste fest.
    · **Die Abendbetrachtung ist strukturell unerreichbar**: kein Werkzeug dafür
      und kein Journal-Feld in `ToolData`. Auch das ist getestet.
    · **Am selben Schalter wie der Überblick**: `assistantContextEnabled` aus →
      `toolData` null → gar keine Werkzeug-Deklaration. Sonst wäre die
      Einstellung eine Lüge.
    · Höchstens `MAX_TOOL_ROUNDS` (3) Runden, dann MUSS eine Antwort kommen —
      deckelt Kosten, Wartezeit und Endlosschleifen.
    · Nur der Chat übergibt `toolData`; Braindump/Sprach-Sheet bleiben ohne
      (`toolData` weglassen = exakt das Verhalten vor v1.37.0).
    · `requestWithFallbacks` ist aus `askAssistant` herausgelöst — die
      Werkzeug-Schleife bekommt so pro Runde dieselben Netze (Modell-Kette,
      Discovery, Lite-Kette, Überlast-Wiederholung).
    · Im Stream stecken functionCall-Teile neben dem Text: `createSseParser`
      reicht deshalb optional die ROHEN Ereignisse durch (`onEvent`).

21. **Stille Lücken der Aktions-Sprache** (Fehlersuche v1.38.0) — vier Fälle,
    die alle NICHT abgestürzt sind, sondern leise das Falsche getan hätten:
    · **Wiederholung ohne Datum lief nie an.** `resolveCompletion` verlangt
      rrule UND dueDate; sonst wird die Aufgabe einmalig abgehakt, obwohl sie
      sichtbar „Wöchentlich" trägt. Der Editor verankert deshalb längst auf
      heute — `actionDueDate` tut jetzt dasselbe für den Assistenten.
    · **Doppelte Projekte.** `listen` legte auch dann an, wenn es die Liste
      schon gab. Jetzt wird eine vorhandene wiederverwendet.
    · **Toter Vorschlag im Braindump.** Ein Block aus NUR `aenderungen` ist
      dort nicht anwendbar (kein Überblick → keine Handles) und ergab eine
      Karte ohne Zeilen mit deaktiviertem Knopf. `hasCapturableActions` wertet
      ihn als leer.
    · **Ungedeckelte Checkliste** — `SCHRITTE_LIMIT` (50).

22. **Bildkanal** (`assistantImage.ts`, v1.39.0) — ein Foto (Zettel, Aushang,
    Brief, Whiteboard) wird im Braindump zu Aufgaben/Terminen. Punkte, die man
    nicht wieder auflösen sollte:
    · **Das Bild wird NICHT gespeichert.** Der Picker liefert die Base64-Daten
      direkt (`base64: true`), sie leben genau eine Anfrage lang. Kein
      Dateisystem, kein Backup, keine Spur zum Aufräumen. Termin-Fotos
      (`PhotoRepository`) sind etwas ANDERES und bleiben davon unberührt.
    · `IMAGE_LIMIT` (3) und `quality: 0.5` — Bilder kosten auf dem eigenen
      Schlüssel ein Vielfaches von Text.
    · Bilder hängen an der LETZTEN Nutzer-Nachricht, nicht am ganzen Verlauf.
    · `assistantImagesAvailable` ist bewusst AUCH im Web true (Datei-Dialog):
      nur so ist der Bildweg überhaupt per Playwright prüfbar. Die Kamera
      (`assistantCameraAvailable`) bleibt nativ.
    · Nur im Braindump. Der Chat müsste Bilder am Nachrichtenverlauf
      speichern — das ist ein eigener Schritt, kein Nebenbei.

23. **Der Verwalter** (`app/verwalter.tsx` + `lib/verwalter.ts`, v1.40.0) — die
    erste Funktion, bei der die App VORARBEITET statt Eingaben entgegenzunehmen:
    ein Tipp, und der Assistent legt einen Entwurf für die kommende Woche vor.
    · **Die Leitplanke steckt im Prompt**, nicht in der UI: „Zähle nichts aus
      und bewerte nicht", keine Prozente, kein Lob/Tadel, höchstens fünf Zeilen,
      und jede vorgeschlagene Änderung muss zu einer Zeile gehören. Ein
      Wochenrückblick kippt sonst in Bewertung, und „kein Druck" ist hin. Tests
      halten diese Sätze fest — wer den Prompt umschreibt, muss sie mitnehmen.
    · `weekReviewDue` zeigt den Einstieg auf „Heute" NUR sonntags (und montags
      früh). Täglich sichtbar wäre er eine Mahnung statt eines Angebots.
      Dauerhaft erreichbar bleibt er über den Assistenten-Bildschirm.
    · Er schlägt **kein „erledigt"** vor — Abhaken ist Sache des Nutzers.
24. **`lib/applyActions.ts` — EINE Stelle fürs Anwenden.** Vorher lag dieselbe
    Schleife dreimal, und ALLE drei Fehler der Fehlersuche (doppelte Liste, nie
    anlaufende Wiederholung, nicht verankerte Fälligkeit) steckten genau in
    dieser Verdreifachung. Die Mutationen werden hereingereicht → rein und
    testbar; die Reihenfolge (Projekte → Änderungen → Neues) ist durch Tests
    festgenagelt. **Neue Bildschirme mit Aktions-Karte benutzen das hier.**
    Seit v1.49.0 sind ALLE vier migriert (Verwalter, Braindump, Sprach-Sheet,
    Chat). Im Chat blieb nur die `checkliste` außerhalb: sie braucht die
    verknüpfte Notiz und existiert nirgends sonst — der `'erfassen'`-Prompt
    kennt sie gar nicht. Der Chat ist auch der EINZIGE, der `tasks` hereinreicht:
    nur dort gibt es den App-Überblick und damit Handles.

25. **Projekte lassen sich ABSCHLIESSEN** (`List.completedAt`, v1.41.0) — und
    damit ist der gemeldete Fehler weg: Im Kalender stand „x Tage überfällig"
    unter einem Projekt, in dem längst alles erledigt war. Ursache war, dass der
    Zustand an drei Stellen unterschiedlich entschieden wurde — Listen-Übersicht
    und Projekt-Seite prüften den Fortschritt, der Kalender GAR NICHT.
    Jetzt zentral in `taskLogic`: `projectState` (abgeschlossen › alles-erledigt
    › läuft), `projectDeadlineLabel`, `projectShowsDeadline`. **Wer eine neue
    Ansicht mit Projekt-Deadlines baut, benutzt diese drei** — sonst driftet es
    wieder auseinander.
    Abschließen ist bewusst eine HANDLUNG des Nutzers, nicht automatisch bei
    100 %: man fügt oft noch etwas hinzu. Ein abgeschlossenes Projekt taucht auch
    im Assistenten-Überblick nicht mehr auf, sonst schlüge der Verwalter
    Verschiebungen für etwas Beendetes vor.

26. **Lebensspanne einer Aufgabe** (`startDate`/`expiresOn`, v1.42.0) — eine
    Aufgabe kannte bis dahin genau EINEN Zeitpunkt: fällig. Daraus entstanden
    zwei Sorten Rauschen, beide jetzt behoben:
    · **Startdatum** — was noch nicht dran ist, liegt nicht im Weg. Es ist nicht
      gelöscht, sondern schlummert (`isDormant`).
    · **Verfallsdatum** — was seinen Anlass verloren hat, ist NICHT überfällig,
      sondern gegenstandslos (`isExpired`). Auch die Notification unterbleibt.
    `isCurrent` ist die ZUSÄTZLICHE Bedingung neben `isOpen` — nicht deren
    Ersatz. Verwendet in: Zählungen der Listen-Übersicht, Smart-Filtern und der
    offenen Liste. **Bewusst NICHT in der Suche**: wer sucht, will alles finden.
    Auf der Projektseite bekommen beide eine eigene, eingeklappte Gruppe
    („Später", „Anlass vorbei") — verschwinden heißt hier nie verlieren.

27. **Der Abend ist die zweite Hälfte des Tages** (`Task.evening`, v1.43.0) —
    „Heute" trennt jetzt „Tagsüber" und „Abends". Zwei Feinheiten:
    · Die Markierung wirkt NUR bei Aufgaben ohne Uhrzeit. Mit Uhrzeit hat eine
      Aufgabe ihren Platz auf der Zeitachse; sie dort herauszunehmen wäre falsch.
    · Die Überschrift heißt nur dann „Tagsüber", wenn es auch einen Abend gibt —
      sonst „Ohne Uhrzeit". Eine Unterscheidung ohne Gegenstück ist eine
      Behauptung.

28. **Läufe überleben den Bildschirm** (`lib/assistantRun.ts`, v1.44.0) —
    Braindump, Verwalter und Chat brechen nicht mehr ab, wenn man während der
    Wartezeit woanders hingeht. Punkte, die nicht aufweichen dürfen:
    · Die laufende Funktion schreibt NUR in den Store (siehe auch §8.10).
    · Bewusst NICHT persistiert — ein Lauf überlebt keinen App-Neustart. Eine
      halb fertige Anfrage nach einem Kaltstart fortzusetzen wäre eine Lüge.
    · Späte Deltas nach `clear()` beleben keinen Geister-Lauf wieder.
    · Auf „Heute" zeigt ein PulseDot am Assistenten-Symbol, dass noch etwas
      läuft — sonst weiß man nicht, dass Zurückkommen sich lohnt.
29. **Vorschläge sind änderbar** (`components/ActionEditSheet.tsx`, v1.44.0) —
    im Braindump wählt das KÄSTCHEN ab, der TEXT öffnet den Editor (Titel,
    Datum, Uhrzeit, Liste). Bewusst kein vollständiger Aufgaben-Editor: Tags,
    Wiederholung und Schritte macht man danach in der echten Aufgabe.
    Der geänderte Block wird über `finishRun` zurückgeschrieben — der Store ist
    die einzige Quelle, auch beim Bearbeiten.

30. **Kopf von „Heute" — drei Ebenen statt einer Reihe** (v1.45.0):
    Zeile 1 = RAHMEN (Datum · Einstellungen), Zeile 2 = HANDLUNGEN des Tages
    (Begrüßung · Mikrofon/Assistent/Plus), Zeile 3 = der BOGEN über die volle
    Breite. Das Zahnrad stand vorher in einer Reihe mit den drei Tagesaktionen
    und las sich wie eine vierte — es gehört aber zur App, nicht zum Tag.
    **Wer hier etwas hinzufügt, muss sich entscheiden, auf welche der drei
    Ebenen es gehört** — sonst wird es wieder eine Reihe aus allem.

31. *(Transport, Modellwahl und JSON-Modus überholt durch §8.91.)*
    **Tempo statt Warten** (v1.46.0) — der Assistent kam nicht deshalb spät,
    weil er langsam denkt, sondern weil er an jedem Einstiegspunkt dasselbe
    schwere Gepäck trug. Vier Hebel, alle rein lokal (kein Server, keine Kosten):
    · **Prompt nach Einstiegspunkt** (`systemPrompt(mode)`): `'erfassen'`
      (Braindump, Sprach-Sheet) lässt Reise-Links, Werkzeug- und Änderungs-
      Regeln WEG — dort gibt es weder App-Überblick noch Handles, die Regeln
      wären also nur Ballast, den jede Anfrage mitbezahlt. Auch die JSON-Vorlage
      selbst ist kürzer (`AKTIONEN_JSON_ERFASSEN`, ohne `aenderungen`/
      `checkliste`): ein gezeigtes Feld lädt zum Füllen ein. `SYSTEM_PROMPT`
      bleibt als voller Prompt bestehen, Tests halten beide Fassungen fest.
    · **JSON-Zwang** (`responseMimeType` + `ACTION_SCHEMA`): wo die Antwort
      ohnehin eine Vorschlagskarte ist, kommt der Aktions-Block garantiert —
      der strikte Zweitversuch („du hast den Block vergessen") entfällt damit
      fast immer, und es entstehen weniger Ausgabe-Token. Preis: keine Prosa,
      also kein anzeigbarer Streaming-Text. **Nur dort einschalten, wo niemand
      auf Sätze wartet** — im Chat wäre es falsch.
    · ~~**Kleines Modell zuerst** (`preferLite`)~~ — **in v1.51.1 wieder
      ENTFERNT, samt Verkabelung.** Die Begründung („Sortieren ist keine
      Denkaufgabe") war falsch: Das Bündeln („Milch, Brot, Butter" → EINE
      Aufgabe mit Schritten), deutsche Relativdaten („Donnerstag in zwei
      Wochen") und vor allem das LESEN VON FOTOS sind genau die Stellen, an
      denen die kleine Klasse abrutscht — und der Fotokanal liegt im Braindump.
      Entscheidend ist die Ungleichheit der Fehler: Lite scheitert **still und
      dauerhaft** (die Karte sieht richtig aus, der Termin steht falsch im
      Kalender, man merkt es Wochen später), Flash scheitert **sichtbar und
      selbstheilend** (etwas langsamer; bei erschöpftem Kontingent fällt
      `requestWithFallbacks` bei 429 ohnehin automatisch auf die Lite-Kette
      zurück). Die Lite-Kette bleibt also — aber NUR als Rückfall, nie
      vorgezogen. Wer sie je wieder vorziehen will, braucht dafür ein Argument,
      das diese Ungleichheit aushebelt.
    · **Gemerktes Modell** (`assistantModel`/`assistantLiteModel` im Settings-
      Store, `primeWorkingModel`/`setModelPersister` in `_layout.tsx`): ohne das
      klappert die erste Anfrage nach JEDEM Kaltstart die Kandidatenkette ab,
      und jede tote ID ist eine volle Rundreise. Bewusst NICHT im Backup — das
      ist ein Tempo-Merkzettel des Geräts, kein Inhalt.

32. **Der Sprach-Schnellzugriff kann jetzt dasselbe wie Braindump/Chat**
    (v1.46.0) — Lauf im Store (`RUN_QUICKVOICE`, überlebt das Schließen des
    Sheets), änderbare Vorschläge, Anwenden über `applyAssistantActions`.
    Zwei bewusste Unterschiede und eine Naht:
    · **Keine Bilder.** Man fotografiert nicht, während man spricht.
    · Der Editor öffnet **nicht als zweites Sheet über dem ersten** — das
      Sprach-Sheet tritt zurück (`visible={visible && !edit}`). Zwei
      gleichzeitige RN-Modals sind auf dem Gerät heikel; hier gibt es nichts zu
      gewinnen, was das Risiko wert wäre.
    · **`__stoaDictationDemo`** (dictation.ts): Der Browser kann Apples
      Spracherkennung nicht nachstellen, deshalb endete die Playwright-Tour des
      Sprach-Wegs bisher beim „ich höre zu". Ist die Variable ein Text, liefert
      die WEB-Vorschau ihn als Transkript — damit ist der ganze Weg (sortieren,
      ändern, abwählen, übernehmen) prüfbar statt behauptet. Ohne die Variable
      bleibt die Vorschau exakt wie vorher; nativ hat sie keinerlei Wirkung.

33. *(Überholt durch §8.91: `zuschneiden` in `gemini.ts`.)*
    **Zwei API-Dialekte in EINEM Anfrage-Körper** (v1.46.1) — ab der
    3.5er-Generation sind `temperature`/`topP`/`topK` abgekündigt; gesteuert wird
    über `thinkingConfig.thinkingLevel`. Beides zusammen zu schicken ist ein
    Formfehler, und ein Formfehler kommt als **HTTP 400** zurück — das gilt in
    `callChain` als SCHLÜSSEL-Fehler und stoppt die Kette sofort. Ein falsch
    geratener Dialekt wäre also kein langsamerer, sondern ein TOTER Assistent.
    Deshalb:
    · Der Körper trägt **beide** Fassungen; erst `callModel()` streicht die
      falsche (`tuneForModel`) — dort steht das Modell fest, beim Bauen nicht.
    · `usesNewConfigDialect()` liest die Version aus der ID (≥ 3.5 = neu).
      Aliasse ohne Version (`gemini-flash-latest`) gelten als neu, weil sie
      nach vorn zeigen.
    · **Netz:** Kommt trotzdem 400, geht EIN nackter Versuch ohne jede
      Feinsteuerung raus; klappt er, bleibt es für den Rest des App-Laufs dabei
      (`konservativeConfig`). Google dreht diese Felder mit jeder Generation —
      die App darf daran nicht sterben. Playwright prüft beide Fälle.
    · `thinkingLevel: 'minimal'` nur im `'erfassen'`-Modus. Sortieren ist kein
      Nachdenken; Chat und Verwalter behalten die volle Denkzeit.
    **Wenn der Assistent nach einem Google-Update spürbar langsamer wird**, ist
    die erste Frage, ob das Netz gegriffen hat — die Feinsteuerung fällt dann
    still weg. Die Modell-Zeile in den Einstellungen ist der schnellste Blick.

34. **Die Modell-Zeile in den Einstellungen** (v1.46.1) — „Antworten über …
    · Sortieren über …". Klingt nach Kosmetik, hat aber beim ersten Anschalten
    sofort eine Lücke gezeigt: `assistantModel` blieb leer, weil `preferLite`
    die Hauptkette gar nicht anfasst. Beide IDs werden deshalb GETRENNT gemerkt
    und getrennt angezeigt; dass zuerst nur eine dasteht, ist normal.
    Bewusst nur Anzeige, keine Auswahl: eine Modell-Wahl wäre eine Einstellung,
    die man pflegen muss, und die Kette macht es ohnehin besser.

35. **Eingabefelder liegen IN der Platte, nicht darauf**
    (`components/InsetField.tsx`, v1.47.0) — gemeldet an der Abendbetrachtung
    („wirkt draufgeklebt"), und der Befund stimmte: Das Feld war ein gefülltes
    Rechteck mit Radius, das mit Luft an allen vier Seiten mittig auf der
    behauenen Steinplatte schwebte. Auf einer Platte, die Grate und Fasen trägt,
    liest sich so etwas zwangsläufig als aufgelegtes Plättchen.
    · Die Lösung ist die Meißel-Physik von `Glass.tsx`/`Type.tsx`, **umgekehrt**:
      Die PLATTE hat den Lichtgrat oben und den Schattengrat unten (sie steht
      hervor). Eine MULDE spiegelt das — Schattengrat OBEN (die Kante wirft
      hinein), Lichtgrat UNTEN (die innere Wand fängt das Licht). Wer die beiden
      vertauscht, macht daraus wieder ein Plättchen. Und wie die Platte trägt
      die Mulde KEINE Umrandung.
    · Neuer Token `sunk` — im Hellen eine Spur tiefer als `chip`, im Dunkeln
      DUNKLER als die Platte (`chip` ist dort Alpha-Weiß und läge wieder oben
      drauf).
    · **Die Mulde fluchtet mit dem Text, sie läuft NICHT bis an die Kante**
      (v1.49.0). Bündig war der erste Versuch und sah falsch aus — der Inhalt
      wird über den seitlichen Fasen gezeichnet (`Glass.tsx`, children stehen
      NACH den Fasen), die Platte verliert dort also sichtbar ihre Dicke. Der
      Fehler war nie die Breite, sondern dass das Feld oben AUF lag.
    · Zeilenhöhe 26 statt 22: hier entsteht eine Seite, kein Formularfeld.
    Seit v1.49.0 benutzen es AUCH Braindump, Merkzettel und das Schlüsselfeld —
    vorher stand dasselbe Feld dort in drei Fassungen (mal `chip`+`chipBorder`,
    mal `bg2`+`border`, mal ganz ohne). **Neue Eingabefelder nehmen `InsetField`.**

36. **Fehlersuche v1.48.0 — was die letzten drei Releases still hinterlassen
    haben.** Gezielt an den neu gebauten Stellen gesucht; drei echte Funde, alle
    ohne Absturz, alle mit Test belegt, bevor etwas geändert wurde:
    · **Die Lebensspanne galt ausgerechnet auf „Heute" nicht.** `isCurrent`
      steckte in den Listen-Zählungen und den Smart-Filtern, aber `groupToday`
      benutzte nur `isOverdue`/`isDueToday`. Eine verfallene Aufgabe stand also
      weiter unter ÜBERFÄLLIG — auf dem Bildschirm, wo das Wort am lautesten
      ist —, sie zählte in `open` mit (also wurde „alles erledigt" nie erreicht),
      und **„Überfällige auf heute holen" hat sie mit EINEM Tipp reihenweise
      wiederbelebt**. Die Bedingung sitzt jetzt IN `isOverdue`/`isDueToday`,
      nicht bei den Aufrufern: „verfallen ist nicht überfällig" ist eine
      Eigenschaft der Aufgabe, keine Meinung des Bildschirms.
    · **Der Lauf überlebte das Verlassen, die EINGABE nicht.** Genau der Fall,
      für den v1.44 geworben hat: Braindump abtippen, weggehen, wiederkommen —
      der Lauf lief weiter, aber `text` lag im Bildschirm-State, und der wird
      beim Zurückgehen abgebaut. Scheiterte der Lauf, stand man vor einem leeren
      Feld und der ganze Wurf war weg. Die Eingabe liegt jetzt IM Lauf
      (`AssistantRun.input`) und wird beim Betreten zurückgeholt — einmalig,
      damit sie niemandem ins Tippen fährt.
    · **Eine stumme Sackgasse im JSON-Modus.** Ließ sich die rohe Antwort nicht
      lesen, gab `extractActions` `clean: ''` zurück; der Braindump kündigte
      „Seine Antwort:" an und schwieg dann. Unlesbares JSON ist kein
      Aktions-Block, sondern eben Text — es bleibt jetzt erhalten.
    Dazu eine **Härtung ohne bekannten Auslöser**: `readJson()` statt
    `res.json()`. Ein HTTP 200 mit einer HTML-Anmeldeseite (Hotel-WLAN) hätte
    eine rohe englische Parser-Ausnahme auf den Bildschirm gebracht. Erreichbar
    ist das nur über den strikten ZWEITversuch (die Erstanfragen streamen alle,
    und `readSse` schluckt kaputte Zeilen bereits) — also eng, aber eine
    englische `SyntaxError`-Meldung hat in dieser App nichts verloren.
    **Geprüft und NICHT verändert:** Handles greifen nie in den Papierkorb
    (`useTasks` filtert `deletedAt`), und der Überblick zeigt nur offene
    Aufgaben — ein Handle auf etwas Erledigtes bräuchte eine 6-Zeichen-
    Halluzinations-Kollision.

37. **Ein Schritt zurück** (`lib/undo.ts` + `components/UndoBar.tsx`, v1.50.0) —
    Abhaken, Papierkorb und „Überfällige auf heute holen" passieren mit EINEM
    Tipp, und zwei davon fassen mehrere Aufgaben gleichzeitig an. Vier bewusste
    Festlegungen:
    · **Nur EIN Schritt, kein Stapel.** Ein Verlauf lädt zum Herumprobieren
      ein; das hier ist ein Netz für den Fehlgriff, keine Zeitmaschine.
    · **Abhaken stellt `completedAt` UND `dueDate` wieder her.** Bei einer
      Wiederholung ist das Abhaken ein Datums-Sprung — nur `completedAt`
      zurückzusetzen ließe die Aufgabe an einem falschen Tag stehen.
    · **Die Rücknahme MUSS `invalidate()` rufen.** Beim ersten Anlauf tat sie
      das nicht: der Bestand änderte sich, die Oberfläche zeigte weiter den
      alten Stand. Die Playwright-Tour hat es gefangen — wer hier eine weitere
      Rücknahme einbaut, muss invalidieren (das stößt auch die Neuplanung der
      Erinnerungen an).
    · **Das Übernehmen von Assistenten-Vorschlägen ist NICHT rückgängig zu
      machen** — es ist keine Rutschhand, sondern eine bestätigte Handlung mit
      eigener Bremse in der Vorschlagskarte.
    Die Leiste sitzt ÜBER der Eingabezeile von „Heute", nicht darüber — eine
    Meldung, die das Feld verdeckt, während man tippt, wäre schlimmer als
    keine. Der Abstand (`BOTTOM_CLEARANCE`) ist eine Annahme über die Höhe von
    Tab-Leiste und Eingabezeile; wer an einer der beiden schraubt, sieht hier
    nach.

38. **Wiederholungen an festen Wochentagen** (`wd:1,4`, v1.50.0) — „jeden
    Montag und Donnerstag" ließ sich als „alle n Wochen" nicht ausdrücken, und
    das war die letzte echte Lücke gegenüber den bekannten Aufgaben-Apps.
    · Format: JS-Nummern (0=So … 6=Sa), aufsteigend, kommagetrennt.
      `parseWeekdays` gibt bei Unbrauchbarem `null` — eine kaputte Regel wirkt
      damit wie „keine", nicht wie eine, die nie wieder fällig wird.
    · **Mo–Fr ergibt das bestehende Preset `'weekdays'`** (`buildWeekdayRrule`),
      genau wie `buildRrule` bei n = 1 die Presets erzeugt: gespeicherte Werte
      bleiben kanonisch, alte Aufgaben unverändert lesbar. Deshalb brauchte der
      Editor auch keinen eigenen „Werktags"-Knopf mehr.
    · Beschriftet wird in der Reihenfolge der WOCHE (Mo zuerst), nicht in der
      von JS — sonst stünde der Sonntag vorn.
    · Der Assistent kennt die Form (`wd:1,4` steht im Prompt) und `isRrule`
      wirft Unsinn weg wie bisher.
    · Erinnerungen brauchten keine Änderung: geplant wird immer nur die
      AKTUELLE Fälligkeit, die nächste entsteht beim Abhaken.
    · **`anchorWeekdayRrule`** (v1.50.1, direkt nachgereicht): Eine
      Wiederholung ohne Datum wird auf „heute" verankert, sonst liefe sie nie
      an — bei festen Wochentagen ist „heute" aber oft ein Tag, den man gerade
      NICHT gewählt hat („jeden Mo und Do", am Dienstag angelegt, wäre sofort
      heute fällig). Betraf auch das ältere `'weekdays'` (samstags angelegt).
      Verankert wird NUR ein abgeleitetes Datum; ein selbst ausgesuchtes ist
      eine Entscheidung und wird nicht stillschweigend verschoben. Gilt im
      Editor UND im Aktions-Block (`actionDueDate`).

39. **Das schwerste Versäumnis dieser Sessions: SQLite wird NIE ausgeführt**
    (gefunden v1.51.0, kaputt seit v1.42.0). Im `INSERT` der Aufgaben stand ab
    v1.42.0 EIN Fragezeichen zu viel — 20 Spalten, 21 Platzhalter. Auf dem
    Gerät hat SQLite damit **jedes Anlegen einer Aufgabe abgelehnt**, acht
    Releases lang. tsc: grün. 300 Tests: grün. Playwright: grün. Denn:
    · **Die gesamte Verifikations-Pipeline läuft im Web, und dort sind alle
      Repositories InMemory.** Kein einziger SQL-String wird je ausgeführt.
      Das ist die größte blinde Stelle des Projekts — größer als „nativ ist im
      Web nicht prüfbar" (§8.5), weil es sich wie geprüfter Code ANFÜHLT.
    · Gegenmittel: `data/sqliteSchema.test.ts` liest alle `Sqlite*.ts` als TEXT
      und vergleicht Spalten mit Platzhaltern; außerdem, dass jede beschriebene
      Tabelle im Schema steht. Grob, aber es fängt genau diese Klasse. Der Test
      wurde gegengeprüft: Fehler wieder einbauen → rot.
    · **Wer eine SQL-Zeichenkette anfasst, verlässt sich auf nichts anderes.**
      → **Seit v1.61.0 nicht mehr allein:** `sqliteRepositories.test.ts` führt
      alle sieben Repositories gegen echtes SQLite aus (§8.57). Der
      Text-Wächter bleibt daneben stehen, weil er ALLE INSERTs sieht — auch
      die, die der Laufzeit-Test nicht anfasst.
    · Zweiter Teil des Befunds: Das Scheitern war **stumm**. `apply()` hatte
      kein try/catch, die abgewiesene Zusage lief ins Leere — der Knopf tat
      scheinbar nichts, die Vorschlagskarte blieb stehen, keine Meldung. Alle
      vier Anwenden-Stellen (Braindump, Sprach-Sheet, Chat, Verwalter) zeigen
      den Fehler jetzt an; ein Test hält fest, dass `applyAssistantActions`
      Fehler NICHT verschluckt. Ohne diesen zweiten Teil hätte der erste noch
      länger überlebt.

40. **Der Fortschrittsbalken war der lauteste Fleck der App** (v1.51.0, vom
    Nutzer gemeldet). Bei 100 % ein satter Farbblock über die volle Kartenbreite,
    bei 0 % eine leere graue Rinne — beides auf einer Marmortafel Fremdkörper.
    · Die Rinne ist jetzt eine Kerbe im Stein (`colors.sunk`, derselbe Token wie
      `InsetField`), die Füllung liegt darin und ist tonal (Farbe bei 70 %).
    · Auf der Listen-Übersicht wird sie NUR bei 0 < Fortschritt < 1 gezeigt:
      bei 0 ist nichts geschehen, bei 100 % steht „Alles erledigt" ohnehin
      darunter. Ein Balken, der nichts sagt, ist nur Farbe.

41. **Neues App-Icon: Σ als Inschrift** (v1.51.0). Das alte war ein Häkchen im
    Mäander-Ring — bei 40 px (der Größe, in der man es täglich sieht) blieb davon
    ein unscharfer blauer Ring, und ein Häkchen sagt „Aufgaben-App", nicht
    „Stoa". Zudem widersprach der geschlossene Mäander-Ring der eigenen
    Leitplanke („Schmuck, kein Raster", AGENTS.md).
    · **Cormorant Garamond enthält KEIN Griechisch** — ein Σ käme dort als
      leerer Kasten. Das Icon nutzt deshalb FreeSerif (gleiche Haltung: hoher
      Strichkontrast, echte Serifen). Wer das je ändert: erst prüfen, ob die
      Schrift das Zeichen hat, sonst rendert PIL still „NO GLYPH".
    · Untergrund ist die ECHTE Marmor-Kachel der App; das Relief kippt zwischen
      den Fassungen wie in `Type.tsx` (hell = eingeschnitten, dunkel = erhaben).
    · Der Android-Vordergrund trägt eine HELLE Letter — er liegt auf `#1F4467`.
    · Erzeugt von `scratchpad/sigma.py`; bei einer Überarbeitung dort ansetzen.

42. **Eine Zeile für alles — Stufe 1** (`lib/inputRoute.ts` + `QuickAdd.tsx` +
    `components/OmniResult.tsx`, v1.52.0). Stoa hatte VIER Türen für Text, und
    man musste sich VOR dem Tippen für eine entscheiden — diese Entscheidung
    kam vor dem Denken und war die eigentliche Reibung. Jetzt tippt man in die
    Zeile, und `routeInput` entscheidet.
    · **Die Eskalationsleiter ist die Kernregel und darf nicht verdreht
      werden:** Der lokale Parser sieht ZUERST hin. Saubere Aufgabe → anlegen,
      ohne Netz, ohne Schlüssel, ohne Wartezeit. Ist `assistentVerfuegbar`
      false, bleibt ALLES lokal — eine Zeile, die ohne Netz nichts mehr täte,
      wäre ein Rückschritt gegenüber dem Zustand davor. Ein Test hält das fest.
    · **Fragewörter und Befehle zählen NUR am Satzanfang.** Der deutsche
      Imperativ steht vorn: „Verschieb den Zahnarzt" ist ein Auftrag,
      „Zahnarzt verschieben" eine Aufgabe, die man sich notiert. An dieser
      einen Unterscheidung hängt die ganze Weiche — wer die Regexe anfasst,
      muss sie mitnehmen (Tests dazu sind da).
    · Der teuerste Fehler wäre NICHT, eine Frage für eine Aufgabe zu halten
      (eine seltsame Aufgabe, ein Tipp auf Rückgängig), sondern jede harmlose
      Notiz an den Assistenten zu schicken — das kostet Wartezeit und
      Kontingent für etwas, das der Parser in Mikrosekunden kann. Deshalb prüft
      die Mehrzahl der Tests, dass etwas LOKAL bleibt.
    · Der Knopf verrät die Entscheidung VOR dem Tippen: Plus = wird angelegt,
      Funke = geht an den Assistenten.
    · Der Lauf liegt im Store (`RUN_ZEILE`), überlebt also Bildschirmwechsel.
      Angewendet wird über `applyAssistantActions` — nichts wird ohne Tipp
      geschrieben, auch hier nicht.
    · `QuickAdd` bekommt die Termine von „Heute" HEREINGEREICHT statt sie neu
      zu holen (der Bildschirm hat sie ohnehin). Wird die Zeile je auf einem
      zweiten Bildschirm gezeigt, muss der das auch tun — sonst beantwortet sie
      dort Kalenderfragen schlechter.
    **Stufe 2 (v1.53.0)** macht die Zeile vollständig:
    · **Sprechen.** Bei leerem Feld steht ein Mikrofon in der Zeile. Das Diktat
      FÜLLT das Feld, statt sofort loszuschicken — man sieht das Gesagte, kann
      es korrigieren, und der Knopf verrät weiterhin, wohin es geht. Damit ist
      der Sprach-Schnellzugriff als eigener Bildschirm im Grunde überflüssig;
      er bleibt vorerst bestehen, könnte aber der nächste Rückbau sein.
    · **Abwählen und zurechtrücken.** Kästchen wählt ab, Text öffnet denselben
      `ActionEditSheet` wie im Braindump. Vorher musste man alles verwerfen und
      neu tippen, wenn einer von drei Vorschlägen nicht stimmte.
    · **Die Weiche überstimmen** — über einen SICHTBAREN, antippbaren Chip
      („wird angelegt" / „geht an den Assistenten") in derselben Zeile wie die
      Parser-Chips. Er gilt für genau diese eine Eingabe und ist beim nächsten
      Tastendruck wieder gelöst; **bewusst kein dauerhafter Schalter**, das
      wäre ein versteckter Modus, und Modi loszuwerden war der ganze Punkt.
      Ohne Schlüssel erscheint er nicht (es gäbe kein Ziel).
      Der lange Druck auf den Knopf tut dasselbe — als ABKÜRZUNG neben dem
      Chip, nicht als einziger Weg.
      ⚠️ Historie, damit sie niemand falsch liest: In v1.53.0 war der Langdruck
      die EINZIGE Möglichkeit. Das war falsch (unauffindbar), und in v1.53.1
      wurde er ersatzlos entfernt — was **zu streng** war und vom Nutzer sofort
      bemerkt wurde. Seit v1.53.2 gibt es beides. Die Regel lautet also nicht
      „keine Gesten", sondern: **eine Geste darf nie der einzige Weg zu einer
      Funktion sein.** Sichtbar ist Pflicht, die Abkürzung ist Kür — sie kostet
      keine Fläche und ist genau das, was iOS überall so macht.
      (Nicht zu verwechseln mit dem Fall „Werktags-Knopf" aus v1.50.0: dort
      wurden zwei gleich SICHTBARE Bedienelemente für dieselbe Sache zu einem
      zusammengefasst — das bleibt richtig.)

43. **UX-Nachprüfung der Zeile** (v1.53.1) — auf die Frage „macht das
    bedienungstechnisch überhaupt Sinn?" hin gefunden, alles vom selben Muster:
    beim Bauen auf die Mechanik geschaut, zu wenig auf die Bedienung.
    · **Das Mikrofon verschwand, sobald Text im Feld stand.** Man konnte also
      anfangen zu sprechen, aber nichts nachlegen und nichts nachsprechen, wenn
      die Erkennung daneben lag — der häufigste Fall beim Diktieren. Es steht
      jetzt IMMER in der Zeile und hängt Gesagtes an den vorhandenen Stand an.
      (Die Logik dafür gab es schon, sie konnte nur nie greifen.)
    · **Nach „Übernehmen" kam keine Rückmeldung.** Die Karte verschwand, fertig
      — und die Rückgängig-Leiste greift hier bewusst nicht. Jetzt steht dort
      drei Sekunden lang eine Quittung („1 Projekt, 6 Aufgaben, 1 Notiz
      übernommen."), wie im Braindump.
    · **Die Karte wuchs ungebremst.** Bei acht Vorschlägen schob sie sich über
      die Eingabe. Jetzt Scrollbereich (210 px) statt Deckelung: abschneiden
      wäre schlechter, man soll ALLES sehen können, bevor man bestätigt.
      (Nur halb erledigt — die PROSA lag weiter außerhalb; nachgezogen in §8.44.)
    Weiterhin OHNE: Bilder und eine Rückfrage-Runde (jede Anfrage ist ein
    Einzelschuss ohne Gedächtnis). Braindump, Chat und Sprach-Sheet bestehen
    unverändert weiter — sie sind optional statt notwendig, und das war das Ziel.

44. **Rohes JSON in der Antwortkarte + nicht scrollbare Prosa** (v1.53.3) — vom
    Gerät gemeldet („was ist hier los und das scrollen funktioniert auch
    nicht"). Zwei getrennte Defekte, beide aus derselben Blindheit: getestet
    wurde immer mit VOLLSTÄNDIGEN, KURZEN Antworten.
    · **`ACTION_RE` verlangt eine schließende Zaunreihe.** Lief eine Antwort ins
      Token-Limit, brach sie mitten im JSON ab; die Regex fand nichts, und der
      gesamte Rohtext samt ```` ```stoa-aktionen ```` landete als Fließtext in
      der Karte. `extractActions` schneidet jetzt an einer OFFENEN Zaunreihe ab
      (`ACTION_OPEN`) und gibt nur die Prosa davor zurück — ein halber
      Aktions-Block ist nicht reparierbar, aber er darf auch nicht als Text
      erscheinen. Merksatz: **was nach einer offenen Zaunreihe kommt, ist nie
      für Augen bestimmt.**
    · **`maxOutputTokens` stand auf 1200.** Das reichte für Prosa, aber nicht
      für Prosa PLUS einen Aktions-Block mit mehreren Aufgaben — genau die
      Kombination, die die Zeile erzeugt. Jetzt 3000. Wer den Wert je senkt:
      der Aktions-Block ist der teure Teil, nicht die Antwort.
    · **Nur die Vorschlagsliste hatte einen Scrollbereich.** Eine lange Antwort
      ohne Aktionen (eine Frage!) hatte gar keinen und lief unter die
      Eingabezeile. Die Karte folgt jetzt dem BottomSheet-Muster: Kopf FEST,
      Inhalt (Prosa UND Liste in EINEM `ScrollView`, 260 px) scrollt, Knopf
      FEST. Prosa und Vorschläge gehören in dieselbe Rolle — sonst scrollt der
      eine Teil und der andere schiebt.
    · Abgesichert durch `assistant.test.ts` (Abschnitt „Abgeschnittene
      Antworten") und `scratchpad/abschnitt.mjs` (Rohtext-Fall, langer
      Prosa-Fall mit Rad-Geste, zwölf Vorschläge mit festem Kopf und Knopf).

45. **Die Zeile bekommt Gewicht** (v1.53.4) — auf die Rückmeldung „sie liegt
    einfach flach über dem Bildschirm". Sie hatte recht, und die Ursache war
    nicht die Form, sondern der TON: die wichtigste Fläche der App trug
    durchgehend die Töne für Nebeninformation.
    · Führendes `+` in `colors.teal` statt `text3`, Platzhalter in `text2` statt
      `text3`. `text3` ist der Ton für Randnotizen — die Zeile sah damit aus
      wie ein abgeschaltetes Suchfeld. Das ist der größte Teil der Wirkung und
      kostet keine einzige neue Farbe.
    · Etwas höher (`paddingVertical` +3) und ein eigener, tieferer Schatten
      (`SCHATTEN_ZEILE`, lokal in `QuickAdd.tsx`). `Shadow.lg` (9 %, Radius 12)
      verschwindet auf dem cremefarbenen Grund. Bewusst KEIN neues Token: sonst
      wandert der Wert durch die App und alles fängt an zu schweben.
    **Zwei Versuche, die wieder rausgeflogen sind — nicht erneut probieren:**
    · *Sockel (Farbverlauf unter der Zeile).* Sollte ein Stylobat sein. In Dunkel
      unauffällig, in Hell aber legt er einen Nebel über den Tempel-Backdrop,
      weil `colors.bg` heller ist als die beschattete Backdrop-Fläche. Der
      Backdrop bleibt unangetastet — auch durch einen Verlauf.
    · *Meißel auf der Pille.* Klang richtig (die Zeile ist die einzige große
      Fläche ohne Relief) und ist es nicht: der 3-px-Schattengrat braucht eine
      hohe Platte, um als Dicke gelesen zu werden. Auf 58 px sitzt er direkt
      unter der Grundlinie und liest sich als Unterstrich. Die Leitplanke
      schließt Pills zu Recht aus; der Grund steht jetzt als Kommentar in
      `Glass.tsx`.

46. **Die Büroklammer — Bilder an der Zeile** (v1.54.0). Auf die Frage „hat das
    `+` in der Zeile auch einen Nutzen?" — hatte es nicht. Es war ein nacktes
    Icon ohne `PressableScale`, reine Dekoration. In v1.53.4 hatte ich ihm den
    Akzent gegeben, und damit stand links in der Eingabezeile ein farbiges Plus,
    das in iOS seit Messages/WhatsApp/Slack unmissverständlich „hier kommt etwas
    dran" heißt. Ein gemaltes Versprechen ohne Einlösung — schlimmer als das
    graue Plus davor.
    · Jetzt: **Büroklammer** (Akzent, weil es nun wirklich ein Knopf ist), Tipp
      klappt zwei SICHTBARE Wege auf — „Abfotografieren" (nur nativ) und „Aus
      der Mediathek", Kamera zuerst wie im Braindump („der Zettel liegt vor
      mir" ist der häufigere Fall). Keine Geste, kein Modal.
    · **Kein neuer Kanal, nur eine fehlende Leitung.** `assistantImage.ts`,
      `IMAGE_LIMIT` und `askAssistant(..., images)` gab es seit dem Braindump;
      `P_BILDER` steht auch im vollen Prompt. Die Zeile war die einzige Tür ohne
      Anschluss.
    · **Drei Leitplanken, die zusammengehören:** Ohne Schlüssel gibt es die
      Klammer NICHT (niemand könnte das Bild lesen) — dort steht weiter das
      Plus, wo es ehrlich ist, weil die Zeile dann wirklich nur anlegt. Mit Bild
      verschwindet der Weg-Chip und das Überstimmen ist gesperrt: der lokale
      Parser kann kein Foto lesen, eine Wahl gäbe es also nicht, und ein Chip,
      der aussieht wie eine und keine ist, wäre schlimmer als keiner. Und ein
      Foto ALLEIN genügt — ohne Text; der Platzhalter sagt das („Noch etwas
      dazu? (nicht nötig)"), sonst sucht man nach dem Satz, den man noch
      schreiben zu müssen glaubt.
    · Bilder werden wie überall NICHT gespeichert: Base64 direkt aus dem Picker,
      eine Anfrage, dann vergessen. Die Ansage steht neben der Miniatur.
    · **Dokumente bewusst NICHT.** `documents.ts` ist Ablage (ein PDF gehört zu
      einer Aufgabe und bleibt dort), der Bildkanal ist Eingabe (dieses Bild IST
      der Gedanke und wird vergessen). Am selben Knopf wären das zwei
      unverwandte Bedeutungen, unterschieden allein durch den Dateityp — ein
      versteckter Modus, und Modi loszuwerden war der ganze Punkt der Zeile.
      PDFs an Aufgaben gibt es weiterhin im Aufgaben-Editor, wo sie hingehören.
    · Abgesichert durch `scratchpad/klammer.mjs`: Klammer da, Wege sichtbar,
      Kamera im Web ausgeblendet, Miniatur abnehmbar, Weg-Chip weg, Foto ohne
      Text abschickbar, `inlineData` geht wirklich raus, `BILDER:` steht im
      Prompt, Vorschlag landet in der Ablage — und ohne Schlüssel KEINE Klammer.

47. **Stufe 3: die Zeile auf allen Tabs** (`lib/sheetPresence.ts` +
    `lib/zeileDraft.ts` + `theme/layout.ts`, v1.55.0). Bedingung des Nutzers:
    harmonisch und natürlich, nicht in Overlays, nichts Wichtiges verdecken.
    · **Wo sie steht:** Heute, Kalender, Notizen, Listen. **NICHT auf Suche** —
      dieser Bildschirm IST bereits ein Textfeld, ein zweites am unteren Rand
      wären zwei Eingaben mit verschiedenen Bedeutungen auf einem Bild. Auch
      nicht in geschobenen Routen (Aufgabe, Notiz, Chat, Einstellungen …): das
      sind Arbeitsplätze, keine Ablageorte.
    · **Ihre BEDEUTUNG bleibt überall dieselbe** — anlegen oder fragen. Auf
      „Notizen" eine Notiz statt einer Aufgabe anzulegen wäre bequem und falsch:
      ein Modus, der sich am Bildschirm versteckt. Wer auf „Notizen" fragt
      („Wo war der Beleg vom Baumarkt?"), bekommt dieselbe Antwort wie überall.
    · **`sheetPresence.ts` — ein ZÄHLER, kein Boolean.** Sheets sind RN-Modals
      in einer eigenen View-Hierarchie; die Zeile läge dahinter und würde bei
      offener Tastatur daneben hervorschauen. `BottomSheet`, `PhotoViewer` und
      `ReorderSheet` melden sich zentral an, `QuickAdd` tritt zurück. Ein
      Boolean wäre falsch, weil Sheets sich überlagern können — beim Schließen
      des oberen meldete es „alles zu", obwohl das untere noch steht. Zentral
      statt Prop je Bildschirm, weil man es beim dreizehnten Sheet vergisst.
      ⚠️ `QuickAdd` rendert seinen EIGENEN `ActionEditSheet` weiter, auch wenn
      es zurücktritt — sonst baut der sich beim Öffnen sofort wieder ab.
    · **`zeileDraft.ts`:** Text, Chips und Bilder liegen im Store. Mit lokalem
      State hätte jeder Tab seinen eigenen Entwurf — vier Zeilen, die gleich
      aussehen, also das Gegenteil der Idee. Nicht persistiert: ein halber Satz
      von vorgestern beim App-Start wäre Müll, kein Entwurf.
    · **`QUICK_ADD_CLEARANCE = 84`** in `layout.ts`: jeder Bildschirm mit Zeile
      addiert ihn zu `TAB_BAR_SAFE_BOTTOM`. Vorher stand die 84 als nackte Zahl
      in `heute.tsx` — beim zweiten Bildschirm wäre sie geraten worden.
    · **Die Zeile holt die Termine SELBST.** §8.42 mahnte an, jeder weitere
      Bildschirm müsse sie hereinreichen — genau so vergisst man es. Gleicher
      Query-Schlüssel wie „Heute", also aus dem Cache: keine zweite Abfrage,
      aber überall dieselbe Auskunft auf „Was steht morgen an?".
    · **Der gewählte Kalendertag ist der Kontext** (`basisDatum`): findet der
      Parser kein Datum, landet die Aufgabe auf dem angesehenen Tag. Der Chip
      zeigt es und lässt sich abnehmen — nichts passiert hinter dem Rücken.
      Greift nur bei Text im Feld, sonst stünde an der leeren Zeile dauerhaft
      ein Datums-Chip.
    ⚠️ **Fallstrick für jede künftige Prüfung — teuer gelernt:** expo-router
    hält ALLE Tabs montiert, es liegen also VIER Zeilen im DOM. Inaktive Tabs
    sind dabei nicht `display:none`, sondern nur verdeckt: `offsetParent`,
    Größe und sogar die Lage im Fenster stimmen weiter. Weder
    `locator.count()` noch Playwrights `:visible` noch Geometrie taugen
    deshalb — es braucht den Treffertest (`document.elementFromPoint`). Drei
    meiner Prüfungen meldeten nacheinander Fehlalarm, bevor das klar war;
    `scratchpad/stufe3.mjs` macht es jetzt richtig, auch für die Chips.

48. **Abendbetrachtung: einklappbar und gegliedert** (v1.56.0). Zwei
    Rückmeldungen, beide berechtigt — die Karte wirkte „roh".
    · **Einklappbar auf „Heute"** (`journalCardOpen` im Settings-Store). Das
      Geschriebene ist der persönlichste Inhalt der App und stand offen auf dem
      Startbildschirm — jedem sichtbar, der einem über die Schulter sieht. Die
      Kopfzeile klappt jetzt auf und zu, die Wahl wird gemerkt. Zugeklappt wird
      der Text **nicht gerendert** (nicht nur ausgeblendet), er steht also auch
      in keinem Vorlesemodus. Ein leises „geschrieben" bleibt als Lebenszeichen
      — sonst wüsste man nicht, ob der Abend schon geschrieben ist, und es
      verrät nichts.
      ⚠️ `partialize` in `settings.store.ts` MIT ändern — genau davor warnt der
      Kommentar dort, und genau das habe ich zuerst vergessen; die Playwright-
      Tour hat es gefunden („nach Neustart immer noch zu: false").
    · **Verlauf als Jahre → Monate** (`groupJournal` in `journalLogic.ts`).
      **Warum Monate und nicht Wochen** (danach war gefragt): ein Tagebuch hat
      höchstens einen Eintrag pro Tag; Wochen ergäben Grüppchen von vier bis
      fünf Zeilen und mehr Überschriften als Inhalt — die Gliederung würde
      lauter als das Geschriebene. Der Monat ist die Einheit, in der man sich
      erinnert („im Juli war das"), das Jahr die Einheit darüber.
    · Beim Aufschlagen steht genau EINES offen: der neueste Monat. Die
      Jahreszeile erscheint nur, wenn es mehr als ein Jahr gibt — im ersten
      Jahr wäre sie eine Überschrift ohne Gegenstück.
    ⚠️ **Fallstricke für Tests der Abendbetrachtung** (`scratchpad/abend2.mjs`):
    Der Web-Bestand ist In-Memory — über `localStorage` lässt sich NICHTS
    seeden, und ein Reload leert ihn (Reload-Prüfungen also VOR dem Aufbau des
    Bestands). Und `heute.tsx` berechnet `todayStr()` beim Rendern, während ein
    Tab-Wechsel einen bereits montierten Bildschirm nicht neu rendert: ein
    Uhr-Sprung kommt erst eine Runde später an, Einträge landen um einen Abend
    versetzt. Deshalb prüft die Tour die STRUKTUR (Jahre, Monate, Zähler, was
    auf- und zuklappt); dass der richtige Text am richtigen Datum hängt, deckt
    `journalLogic.test.ts` ab.

49. **Die Zeile wird mächtiger — drei Stücke** (v1.57.0).
    · **Rückgängig für „Übernehmen".** Bis v1.56 stand in `undo.ts`, das sei
      bewusst ausgenommen, weil die Vorschlagskarte ja schon eine Bremse sei.
      Zu kurz gedacht: die Karte verhindert das VERSEHENTLICHE Übernehmen,
      gegen ein bereutes half sie nie — und ein Durchgang schreibt bis zu einem
      Dutzend Einträge, deren Aufräumen über vier Bildschirme führt.
      `applyAssistantActions` liefert jetzt einen `ApplyUndo`-Block,
      `undoAppliedActions` nimmt ihn in UMGEKEHRTER Reihenfolge zurück (zuletzt
      die Projekte — sonst läge eine Aufgabe in einem Projekt, das es schon
      nicht mehr gibt). Nichts wird endgültig gelöscht, alles geht in den
      Papierkorb.
      ⚠️ Drei Fallen, alle beim Bauen aufgelaufen und durch Tests gefunden:
      **(a)** `frisch` enthält auch WIEDERVERWENDETE Listen — ein Rückgängig
      darf nur die wirklich neu angelegten wegräumen (`neueListen`).
      **(b)** Als „vorher" nur die TATSÄCHLICH angefassten Felder merken; ein
      ganzer Task würde beim Zurücknehmen auch überschreiben, was inzwischen
      woanders geändert wurde. **(c)** Das Zurücknehmen benutzt `deleteTask` &
      Co., und die merken sich ihrerseits ein Rückgängig — ohne
      `useUndo.getState().clear()` stünde danach „In den Papierkorb gelegt ·
      Rückgängig" da: ein irreführendes Rückgängig für das Rückgängig.
      Das Angebot sitzt IN der Quittung, nicht in der globalen Undo-Leiste —
      die läge an derselben Stelle, und zwei Meldungen übereinander sind
      schlimmer als eine. **Termine bleiben ausgenommen**, Grund steht bei
      `ApplyUndo`: der Löschweg braucht das native Event-Objekt, das die
      Web-Verifikation nie zu sehen bekommt.
      Braindump, Chat und Sprach-Sheet übernehmen weiterhin OHNE Rückgängig —
      `undoAppliedActions` liegt bereit, sie sind die nächsten Kandidaten.
    · **Drei Vorschläge an der leeren Zeile** (`zeileVorschlaege`). Rein lokal
      abgeleitet, also immer wahr: „Was ist überfällig?" steht nur da, wenn
      etwas überfällig ist, „Sortier meinen Tag" erst ab vier Aufgaben heute.
      Ein Vorschlag, der ins Leere führt, wäre schlimmer als keiner. Ein Tipp
      schickt ihn DIREKT ab — es sind fertige Fragen, keine Vorlagen.
      ⚠️ Der `onBlur`-Timer muss beim `onFocus` abgeräumt werden: nach dem
      Anlegen holt sich das Feld den Fokus sofort zurück, und der alte Timer
      schloss sonst die gerade wieder geöffnete Reihe.
    · **Die Zeile auf dem Listen-Detail** (`listId` + `ueberTabBar={false}`).
      Dort landet die Aufgabe in DIESER Liste, sichtbar über einen Chip
      „→ Name" (bewusst ohne X: das ist kein Parser-Fund, den man abwählt,
      sondern der Ort, an dem man steht). **Nur in echten Listen** — die
      Smart-Views („Geplant", „Alle", Filter) teilen sich den Bildschirm, haben
      aber keine Liste, in die etwas gehörte.
    ⚠️ **Für jede künftige Tour:** seit dem Listen-Detail liegt fast jedes
    Bedienelement der Zeile FÜNFMAL im DOM. `.first()` trifft regelmäßig eine
    unsichtbare Kopie — `scratchpad/maechtig.mjs` klickt deshalb grundsätzlich
    über `document.elementFromPoint`.

50. **Die Quittung geht jetzt auch wieder** (v1.57.1) — auf „der Rückgängig-Knopf
    ist zu lange auf und könnte eine Animation vertragen". Beides stimmte, aber
    der eigentliche Fehler war ein dritter: sie hatte **gar keinen Abgang**.
    · **`PopIn` kann jetzt gehen** (`sichtbar` + `onWeg`). Vorher federte alles
      herein und verschwand dann hart — ein harter Schnitt nach einem weichen
      Auftritt liest sich als Fehler, nicht als Ruhe. Der Abgang läuft bewusst
      mit `withTiming` (Ease.out, `Dur.pressOut`), NICHT mit einer Feder: eine
      Feder schwingt am Ende nach, und etwas, das im Verschwinden noch zappelt,
      wirkt unentschlossen.
    · **`von` (Anfangsgröße) ist jetzt einstellbar.** 0.6 ist für einen kleinen
      Knopf richtig, für eine MELDUNG zu viel Persönlichkeit — sie soll
      erscheinen, nicht auftreten. Quittung: `von={0.94}`, `feder="gentle"`.
      Der Default bleibt 0.6, alle anderen Aufrufer sind unverändert.
    · **Standzeit 6000 → 4500 ms** (mit Rückgängig) bzw. 3000 → 2400 ms (ohne).
      Die globale Undo-Leiste bleibt bei `UNDO_MS`: sie schwebt am Bildschirm-
      rand, die Quittung sitzt IM Fluss über der Eingabezeile — jede Sekunde
      kostet dort mehr, und zwar ausgerechnet über dem Feld, in das man als
      Nächstes tippt.
    · **Verworfen: ein ablaufender Fortschrittsstrich** als „Zeit läuft"-Anzeige.
      Er wäre informativ, aber er ist ein Countdown — fünf Sekunden Dauerbewegung
      und ein Druckmittel. Beides widerspricht §1.
    ⚠️ **Zwei Fallen, beide beim Messen aufgeflogen:**
    **(a)** `onWeg` läuft aus einem Animations-Callback und hätte eine INZWISCHEN
    neu gezeigte Quittung abgeräumt („Zurückgenommen." erscheint, während die
    alte noch ausblendet). Deshalb der `gehtRef`-Wächter.
    **(b)** Die erste Messung stieg beim ersten Element mit `transform != none`
    aus und maß damit den KNOPF statt des animierten Wrappers — `PressableScale`
    trägt selbst ein `scale(1)`, also immer 1/1. Ergebnis: grüne Haken ohne
    Aussage. `scratchpad/quittung.mjs` multipliziert jetzt Deckkraft und
    Skalierung über ALLE Vorfahren und zeichnet pro Bild auf (`requestAnimation
    Frame`) statt über CDP zu pollen — bei 160 ms Abgang ergäbe Pollen sonst
    zwei, drei Stichproben und damit Zufall.
    Gemessen: Auftritt bei 0.94, Standzeit 4665 ms, 21 Zwischenbilder beim
    Ausblenden; mit Reduced-Motion sofort da und sofort weg.

51. **Fehlersuche v1.58.0 — was v1.49–v1.57 still hinterlassen haben.** Sieben
    Funde, alle in Code aus dieser Strecke. Auffällig: **drei davon sind
    Wiederholungstäter** — dieselbe Regel ein zweites Mal aufgeschrieben.
    · **Ein Abhaken war nicht zurückzunehmen** (`ApplyUndo.abgehakt`). Ich hatte
      nur die id gemerkt und mit `reopenTask` (`completedAt: null`)
      zurückgenommen. Bei einer WIEDERHOLUNG ist Abhaken aber ein
      Datums-Sprung, kein `completedAt` — die Aufgabe wäre eine Woche in der
      Zukunft stehen geblieben. Ausgerechnet `useCompleteTask` warnt genau davor
      im eigenen Kommentar. Jetzt werden `completedAt` UND `dueDate` gemerkt und
      per `updateTask` zurückgeschrieben; `reopenTask` fliegt aus `UndoDeps`.
    · **`zeileVorschlaege` hatte „überfällig" neu erfunden** (`dueDate < today`)
      statt `isOverdue` zu benutzen. Damit hätte der Chip eine VERFALLENE oder
      noch SCHLAFENDE Aufgabe mitgezählt — dieselbe Doppelung, die in §8.36
      schon einmal dafür sorgte, dass „Heute" etwas als überfällig zeigte, was
      nirgends sonst so galt. Jetzt aus `taskLogic`, mit Tests für beide Fälle.
    · **Der „→ Liste"-Chip log.** Auf einem Listen-Detail zeigte er „→ Umzug",
      aber eine vom ASSISTENTEN angelegte Aufgabe landete im Eingang:
      `applyAssistantActions` fiel auf `'default'` zurück. Neu:
      `ApplyDeps.defaultListId`, von der Zeile mit ihrer `listId` gefüttert.
    · **Zu wenig Fußraum auf dem Listen-Detail.** `Screen` mischt ein
      übergebenes `contentContainerStyle` NACH seinem eigenen — ein
      `paddingBottom` ERSETZT also `bottomPad` samt Safe-Area. Bei
      `withTabBar={false}` fiel damit `insets.bottom` weg, und auf einem Gerät
      mit Home-Anzeige rutschte die letzte Aufgabe unter die Zeile. Im Web
      unsichtbar, weil `insets.bottom` dort 0 ist.
    · **Die Abwahl hing am Bildschirm.** Der Lauf ist global, die Karte steht
      also auf jedem Tab — die Abwahl lag aber im Bildschirm. Dieselbe Karte
      zeigte auf „Heute" zwei Häkchen weniger als auf „Kalender". Jetzt in
      `zeileDraft`, wie der Text seit §8.47.
    · **Doppeltipp auf „Rückgängig".** Während des 160-ms-Abgangs war der Knopf
      noch anklickbar und nahm den Durchgang ein zweites Mal zurück (folgenlos,
      aber falsch). Jetzt während des Abgangs tot.
    · **Timer liefen nach dem Abbau weiter** (`quittungTimer`, `blurTimer`).
      Auf den Tabs egal — die bleiben montiert —, auf dem Listen-Detail nicht.
    **Ohne Befund geprüft:** `sheetPresence` (Zähler balanciert auch bei
    gestapelten Sheets und StrictMode), `useDeleteList` gegen das Rückgängig
    (bereits entsorgte Aufgaben werden nicht neu gestempelt), `groupJournal`,
    die Hook-Reihenfolge vor `if (sheetOffen) return`, und die
    Mehrfach-Montage der Zeile (fünf Instanzen, ein Store).
    **Bekannt und NICHT angefasst:** `npx expo lint` meldet 49 Fehler in der
    ganzen App (Refs im Render, `setState` im Effekt, unescapte Anführungs-
    zeichen). Drei liegen in Dateien dieser Strecke, sind dort aber Altbestand.
    Das ist eine eigene Aufräumrunde, keine Fehlersuche.
    ⚠️ **Zwei Fallen für Touren**, beide hier wieder aufgelaufen: `routeInput`
    schickt „Leg …" NICHT an den Assistenten (kein Befehlswort) — für
    Assistenten-Wege „Plane …" nehmen. Und der Suchbildschirm zeigt die letzten
    SUCHBEGRIFFE als Chips: ein `innerText`-Treffer beweist dort nichts, es
    braucht die Zeile der Aufgabe (`aria-label="<Titel> — erledigen"`).

52. **Lint-Runde** (v1.58.1) — von **110 Problemen / 49 Fehlern auf 25 / NULL**.
    Nicht durch Wegdrücken: die Regeln sind einzeln geprüft und die
    Abschaltungen in `eslint.config.js` ausführlich begründet.
    · **`react/no-unescaped-entities` AUS** — sie verlangt in React Native
      FALSCHES. Aus `<Type>&quot;</Type>` wird auf dem Gerät sichtbar der Text
      `&quot;`; die App ist voller deutscher Anführungszeichen. Die Regel hätte
      dazu verleitet, sie reihenweise kaputtzumachen (13 Fälle).
    · **`react-hooks/immutability` AUS** — der React-Compiler hält
      `SharedValue.value` für unveränderlich und meldet jedes
      `scale.value = withTiming(…)`, auch im `onPressIn`. „Reparieren" hieße,
      die Animationen abzuschalten.
    · **`@typescript-eslint/no-require-imports` AUS** — `require()` ist hier
      die ABSICHT: native Module werden träge geladen, sonst zöge ein
      statischer Import sie in den Web-Build. 28 Warnungen, die alles übertönt
      haben, was wirklich einen Blick verdient.
    · **Vier Compiler-Regeln auf WARNUNG statt aus** (`refs`, `purity`,
      `set-state-in-effect`, `preserve-manual-memoization`): sie treffen
      Stellen, an denen asynchron eintreffende Daten gespiegelt werden. Sauber
      aufzulösen ist Arbeit am Datenfluss, kein Aufräumen — sichtbar bleiben
      sie, damit NEUE Fälle auffallen.
    · **Echt repariert:** zehn Komponenten, die IM Rendern entstanden
      (`TaskQuickSheet.Row`, `RescheduleSheet.Row`, das Listen-Symbol) — sie
      wurden bei jedem Rendern neu aufgebaut statt aktualisiert. Dazu eine
      fehlende Abhängigkeit in `listen.tsx` (`openByList` hing an `today`,
      listete es aber nicht: über Mitternacht wären die Zahlen stehen
      geblieben) und ein instabiles `criteria`-Objekt in `filter.tsx`. Plus
      rund 20 tote Importe.

53. **„Neu planen" war nur eine Geste** (v1.58.1) — beim Testen der beiden
    umgebauten Sheets aufgefallen: `RescheduleSheet` war AUSSCHLIESSLICH über
    den Wisch nach links erreichbar. Das verstößt gegen die eigene Leitplanke
    aus §8.42 („eine Geste darf nie der einzige Weg zu einer Funktion sein") —
    und ausgerechnet beim häufigsten Handgriff überhaupt. Der Long-Press-Bogen
    hatte Flagge, Erledigt und Papierkorb, aber nicht das Umplanen.
    Jetzt steht „Neu planen" dort an erster Stelle; der Wisch bleibt als
    Abkürzung. Nebenwirkung: der Weg ist damit überhaupt erst PRÜFBAR — die
    Wisch-Geste ist im Web-Harnisch nicht zuverlässig auszulösen, weshalb ein
    ganzes Sheet mit sieben Aktionen nie von einer Tour berührt wurde
    (`scratchpad/sheets.mjs` schließt das).

54. **Modal-über-Modal: die Übergabe braucht eine Pause** (v1.58.2). Die
    „Neu planen"-Zeile aus §8.53 schloss ihr Sheet und öffnete das nächste im
    SELBEN React-Commit. RN-Modals sind auf iOS echte View-Controller — wer
    einen präsentiert, während der vorherige noch entlassen wird, bekommt im
    besten Fall ein hängendes Sheet, im schlechteren einen Absturz beim
    Aufziehen. Jetzt geht der zweite erst nach `MODAL_UEBERGABE_MS` (340 ms)
    auf, also nach der Schließ-Animation.
    ⚠️ **Am Web-Harnisch NICHT sichtbar** — dort sind Modals gewöhnliche
    Overlays ohne View-Controller-Lebenszyklus. Die Tour lief die ganze Zeit
    grün. Wer künftig ein Sheet aus einem Sheet öffnet, muss dieselbe Pause
    einlegen; ein Test dafür kann es hier nicht geben.
    **Noch offen, gleiche Familie:** `PhotoStrip` rendert den `PhotoViewer`
    (Modal) INNERHALB von `EventEditorSheet` (Modal) — also Modal auf Modal
    statt Modal gegen Modal. Das ist alt und war nie gemeldet, gehört aber auf
    dieselbe Liste, falls Abstürze bleiben.

55. **Die Rückfrage-Runde** (`lib/zeileVerlauf.ts`, v1.59.0) — der letzte offene
    Punkt von „Eine Zeile für alles". Bis hierher war jede Anfrage ein
    Einzelschuss: „Verschieb den Zahnarzt" → „welchen, du hast zwei?" konnte
    der Assistent gar nicht fragen, weil die Antwort darauf ihn ohne
    Zusammenhang erreicht hätte.
    · **Es ist bewusst KEIN Chat.** Eine RUNDE: nachfragen, Antwort, und wenn
      die Karte zugeht, ist sie vorbei. Der Verlauf hängt deshalb am LAUF
      (`AssistantRun.verlauf`) — `clearRun` räumt ihn mit weg, also sowohl
      beim Schließen als auch nach „Übernehmen". Gedeckelt auf `VERLAUF_MAX`
      (3) Runden; was älter ist, fällt hinten raus.
    · **Zurück geht Prosa, nie der Aktions-Block.** `verlaufAntwort` baut aus
      `clean` plus einer Zeile „Vorgeschlagen: Aufgabe „…" (Morgen); Notiz …"
      — in der Sprache der App, inklusive der Änderungen, die der Nutzer an den
      Vorschlägen vorgenommen hat. Das rohe JSON zurückzuschicken hieße, das
      Modell einzuladen, es wortgleich zu wiederholen.
    · **Bilder gehen NIE in den Verlauf.** Sie gelten für die eine Anfrage, an
      der sie hängen; der Text-Verlauf bleibt davon unberührt. Eine Tour prüft
      genau das (`inlineData` taucht in der Folgerunde nicht mehr auf).
    ⚠️ **Die Weiche kehrt sich um, und das ist die eine Ausnahme von
    „lokal zuerst".** Solange eine FERTIGE Antwort dasteht (und ein Schlüssel
    da ist), geht die nächste Eingabe an den Assistenten — auch ohne
    Fragezeichen und ohne Befehlswort. Grund: Antworten auf eine Rückfrage
    sehen wie Bruchstücke aus. „lieber Freitag" hat keins von beidem und ist
    kurz — der Parser hielt es für eine Aufgabe und legte bis v1.58.2
    tatsächlich „lieber" für Freitag an. Die Umkehrung ist eng begrenzt (nur
    `status === 'done'`, nur mit Schlüssel, nie mit angehängtem Bild) und
    sichtbar: Platzhalter „Nachfragen …", Weg-Chip „Rückfrage", Knopf
    „Nachfragen". Ein Tipp auf den Chip legt doch eine Aufgabe an — und lässt
    die Runde dabei stehen, denn man wollte etwas nebenbei notieren, nicht das
    Gespräch abbrechen.
    · Nebenbei begradigt: die **Parser-Chips erscheinen nur noch, wenn wirklich
      etwas angelegt wird** (`zeigtLokal`). Vorher stand bei „Was steht morgen
      an?" ein „Morgen"-Chip an einer Eingabe, aus der nie eine Aufgabe wurde.
    · Abgesichert durch `zeileVerlauf.test.ts` (10 Fälle) und
      `scratchpad/rueckfrage.mjs` (27 Prüfungen, u. a. was WIRKLICH im Request
      landet, der Deckel, das Notieren nebenbei und das Ende der Runde).

56. **Wege statt Verweise** (`lib/schluessel.ts`, `components/SchluesselWeg.tsx`,
    v1.60.0). Die App stellte dem Nutzer eine Hausaufgabe: Die Adresse des
    Google-Portals stand an drei Stellen als nackter Text im Fließtext, und
    die Fehlermeldungen verwiesen auf „die Einstellungen", ohne dorthin zu
    führen. Eine URL auf dem Telefon abzutippen kann niemand, und wer im Chat
    einen abgelehnten Schlüssel gemeldet bekommt, sucht den Weg danach selbst.
    Jetzt trägt ein Knopf-Paar den Weg — „Schlüssel erstellen" (öffnet das
    Portal) und „Einstellungen" — an fünf Stellen in derselben Reihenfolge:
    Verwalter-Leerzustand, Einstellungen (dort ohne den zweiten Knopf, das
    wäre eine Sackgasse), die Fehlerkarte der EINEN Zeile, der Braindump und
    der Chat. Aus dem Sprach-Sheet heraus schließt der Weg vorher das Sheet —
    ein offenes RN-Modal bliebe sonst über dem neuen Bildschirm stehen.
    · Die Entscheidung „lohnt hier ein Weg?" liegt bewusst in `lib/`, nicht in
      der Komponente: sie wird an fünf Stellen getroffen und hängt am TEXT der
      Meldung (der Status ist an den Anzeigestellen längst weg). In der
      Komponente wäre sie nur über einen Renderer prüfbar — und genau solche
      Prädikate gehen still kaputt, wenn jemand einen Satz umformuliert.
    · **Der Kontingent-Fehler (429) fällt heraus.** Er nennt zwar
      „Gratis-Schlüssel", aber dort hilft kein neuer Schlüssel, sondern Warten;
      ein Knopf „Schlüssel erstellen" wäre ein falscher Rat.
    · Ein Test durchsucht `src/` danach, ob die Adresse irgendwo ZURÜCK in den
      Fließtext wandert — sonst wäre der Knopf wieder nur Zierde.
    · `scratchpad/wege.mjs` (16 Prüfungen) belegt, dass der Knopf wirklich das
      Portal öffnet, dass er in den Einstellungen nicht doppelt steht und dass
      die Fehlerkarte beim Weggehen zugeht.

57. **SQLite läuft endlich wirklich** (`data/testing/expoSqliteNode.ts`,
    `data/sqliteRepositories.test.ts`, v1.61.0) — der größte blinde Fleck aus
    §8.39 ist geschlossen. Bis hierher lief die ganze Pipeline im Web, wo alle
    Repositories InMemory sind: die sieben `Sqlite*`-Klassen, also der Code,
    der auf dem Telefon WIRKLICH die Daten hält, wurden nie ausgeführt.
    Jetzt ersetzt `jest.mock('expo-sqlite')` das native Modul durch
    `node:sqlite` (in Node 22 eingebaut — keine neue Abhängigkeit, kein
    Kompilat) gegen `:memory:`. Derselbe Repository-Code, dasselbe Schema aus
    `db.ts`, dieselben Migrationen, derselbe Seed. 22 Prüfungen decken alle
    sieben Repositories ab, dazu Transaktionen (Rollback!) und `kvStorage`,
    dessen nativer Pfad ebenfalls nie gelaufen war.
    · **Es ist ein Stellvertreter, kein Beweis.** Beide sprechen SQLite, aber
      Bindungsregeln und Fehlertexte können abweichen. Was hier grün ist, kann
      auf dem Gerät noch schiefgehen; was hier rot ist, geht dort sicher schief.
    · Zwei Stellen ahmen bewusst NACH, statt durchzureichen — sonst meldete der
      Prüfstand Fehler, die es auf dem Telefon nicht gibt:
      **(a)** `expo-sqlite` nimmt `boolean` als Bindungswert und macht 0/1
      daraus, `node:sqlite` wirft. Die App verlässt sich darauf (`evening`).
      **(b)** Fremdschlüssel. `node:sqlite` schaltet sie ein, SQLite selbst hat
      sie aus, und expo-sqlite setzt das Pragma nirgends — auf dem Telefon sind
      sie also AUS. Das `REFERENCES lists(id)` in `db.ts` ist dort
      Dokumentation, keine Bedingung; eine Aufgabe darf in einer Liste liegen,
      die es nicht gibt. Ein eigener Test hält das ausdrücklich fest, damit
      niemand es später für einen Fehler des Prüfstands hält.
    · `sqliteSchema.test.ts` bleibt: es liest ALLE INSERTs als Text, auch die,
      die der Laufzeit-Test nicht anfasst. Die beiden ergänzen sich.
    · Was weiterhin NICHT geprüft wird: das echte expo-sqlite auf echtem iOS,
      Dateisystem-Verhalten, WAL, Migration einer bestehenden Installation mit
      Altdaten. Dafür gibt es nur das Gerät.

58. **Die Abendbetrachtung bekommt einen Papierkorb** (v1.62.0). Sie war der
    EINZIGE Inhalt der App, der beim Löschen sofort und endgültig verschwand:
    Aufgaben, Listen, Notizen und Chats haben alle ihre 30 Tage. Ausgerechnet
    das Persönlichste hatte keine — und ein Abend, den man aus einer Laune
    löscht, war unwiederbringlich.
    · `JournalEntry.deletedAt` (Migration `ALTER TABLE journal ADD COLUMN
      deleted_at TEXT`), `setDeletedAt(id, wert)` legt hinein und holt zurück,
      `remove` bleibt das Endgültige.
    · **Getrennt wird in den Hooks, nicht in den Bildschirmen:** `useJournal()`
      liefert nur Lebendes, `useJournalTrash()` nur den Papierkorb. Damit
      bleiben Abendkarte, stille Kette, Gruppierung und „Heute" richtig, ohne
      dass jeder Aufrufer an `deletedAt` denken muss — genau die Buchhaltung,
      die man beim dritten vergisst.
    · **Schreiben holt zurück.** Schreibt man an einem Tag erneut, dessen
      Eintrag im Papierkorb liegt, lebt er wieder. Sonst stünde der neue Text
      da und der Eintrag bliebe gelöscht — eine Falle, kein Verhalten.
    · Im Verlauf erscheint der Papierkorb NUR, wenn etwas drin liegt (eine
      Zeile „Papierkorb (0)" wäre eine Erinnerung an nichts). Tipp stellt
      wieder her, Endgültig ist zweistufig, nach 30 Tagen räumt der Bildschirm
      beim Aufschlagen selbst ab — dieselbe Grammatik wie im Verwalter.
    · **Ein Fund beim Bauen, den die Tour gefangen hat:** die erste Fassung von
      `InMemoryJournalRepository.setDeletedAt` änderte den Eintrag AN ORT UND
      STELLE (`e.deletedAt = …`). Die Änderung wanderte damit rückwirkend in
      den bereits ausgelieferten Cache von TanStack Query; dessen
      Struktur-Vergleich fand keinen Unterschied und rendert nicht neu — der
      Eintrag war gelöscht und stand trotzdem noch da. Alle anderen InMemory-
      Repositories machten es von Anfang an richtig (`{ ...existing, ...patch }`).
      Ein Test hält es jetzt fest.

59. **Termine bekommen einen Ort** (v1.63.0, vom Nutzer gewünscht). EventKit
    kennt `location` seit jeher, Stoa hat es nur nie gelesen und nie
    geschrieben — ein Termin hatte Titel, Notiz und Zeit, aber kein Wo.
    · `DeviceEvent.location` und `EventDraft.location`; gelesen in
      `listDeviceEvents`, geschrieben in `createDeviceEvent`/`updateDeviceEvent`.
    · **Die Feinheit steckt im Löschen:** beim Aktualisieren geht `''` an
      EventKit, nicht `undefined`. `undefined` hieße „nicht anfassen" — ein Ort
      ließe sich dann setzen, aber nie wieder entfernen. Zwei Tests halten das
      fest (`deviceCalendar.test.ts`); das ist der einzige Teil der
      Kalender-Anbindung, der sich ohne natives Modul prüfen lässt, weil
      `update` direkt auf dem Shared Object des Termins sitzt.
    · Im Editor steht das Feld direkt UNTER dem Titel, nicht unten bei den
      Details: „was" und „wo" gehören zusammen, die Notiz ist der Anhang.
      Freier Text, keine Adress-Suche — „Küche", „Zoom", „bei Oma" sind genauso
      gute Orte, und ein Feld, das eine gefundene Adresse verlangt, lehnt die
      Hälfte davon ab. Ist etwas eingetragen, führt „Karte" nach
      `maps.apple.com/?q=…`; ob die Karten-App damit etwas anfangen kann,
      entscheidet sie selbst.
    · In der Termin-Zeile bekommt der Ort eine EIGENE Zeile mit Nadel-Glyphe —
      er ist Inhalt, kein Abzeichen, und zwischen Uhrzeit und Kalendername
      gequetscht liest ihn niemand. Die Zeile entsteht nur, wenn ein Ort da
      ist; Termine ohne bleiben so hoch wie bisher.
    · `buildEventContext` reicht den Ort an den Assistenten weiter (vor den
      Notizen: „wo bin ich da?" ist die häufigere Frage an einen Termin-Chat).
    · ⚠️ **Im Web-Harnisch NICHT prüfbar.** Ohne Gerätekalender gibt es weder
      „Neuer Termin" noch Termin-Zeilen — der Editor ist auf der Web-Seite
      unerreichbar (§8.5). Geprüft sind nur `buildEventDraft` und
      `updateDeviceEvent`; Feld, Karten-Knopf und Zeile gehören am Gerät
      gegengeprüft.
    · Der Assistent konnte zunächst keinen Ort setzen — **mit v1.64.0
      nachgezogen (§8.60)**.

60. **Der Assistent trägt den Ort mit** (v1.64.0) — der offene Faden aus
    §8.59. „Zahnarzt Dienstag 10 Uhr Bahnhofstraße 4" landete bis hierher
    ohne Ort im Kalender, obwohl das Feld seit v1.63.0 existierte.
    · Kette: JSON-Vorlage (beide Fassungen) → `responseSchema.termine.ort` →
      `AssistantAction['termine']` → Parser in `extractActions` → über
      `AssistantEventInput.ort` und `buildEventDraft` in den Kalender. Die
      Weitergabe an `createEvents` brauchte gar keine Änderung: die Typen sind
      strukturell dieselben.
    · **Die Prompt-Regel verbietet das Erfinden.** „ort" nur, wenn im Text
      wirklich einer steht — niemals raten oder ausschmücken. Ein ausgedachter
      Ort ist schlimmer als keiner: man sieht ihm nicht an, dass er geraten
      war, und er steht dann im Gerätekalender.
    · `ortZusatz()` liefert den Zusatz für die Unterzeile. Klein, aber an VIER
      Stellen gebraucht (EINE Zeile, Braindump, Chat, Sprach-Sheet), die ihre
      Unterzeile bis heute jede für sich zusammenbauen — mit drei
      verschiedenen Zeitformaten. Der gemeinsame Zusatz sorgt wenigstens
      dafür, dass der Ort überall gleich aussieht und ein Test alle vier auf
      einmal absichert. **Die vier Unterzeilen zu vereinheitlichen steht noch
      aus** und gehört zum Punkt „vier ‚Neu anlegen'-Muster".
    · `ActionEditSheet` bekommt ein Ort-Feld — aber NUR beim Termin. Leer
      geräumt wird `undefined`, nicht `''`: der Kalender-Weg soll gar keinen
      Ort sehen, nicht einen leeren.
    · Diese Kette IST im Web prüfbar, anders als der Termin-Editor selbst: die
      Antwort kommt aus dem Mock, die Vorschlagskarte rendert normal.
      `scratchpad/ort.mjs` (12 Prüfungen) geht Parser → Unterzeile →
      Schnell-Editor → geänderter Stand → Ort wieder entfernen und prüft, dass
      eine AUFGABE kein Ort-Feld bekommt.
    · Harnisch-Notiz: Eingaben müssen über `BEFEHL`/`FRAGEWORT` an den
      Assistenten geroutet werden („Plane meine Woche: …"), sonst legt die
      Zeile lokal an und der Knopf heißt „Aufgabe anlegen". Und beim Klicken in
      der Vorschlagskarte trifft ein zu weites Label das KÄSTCHEN (Abwahl)
      statt den Text — „Termin X ändern" ist die Zeile, „Termin X abwählen"
      das Kästchen.

61. **Die Bereichs-Chips der Suche liefen mittendrin ins Leere** (v1.65.0,
    vom Nutzer gemeldet). Die Reihe ist mit sieben Bereichen breiter als der
    Bildschirm (726 px auf 430) — das ist richtig so. Falsch war, WO sie
    endete: der Scroll-Behälter saß INNERHALB des lg-Paddings vom `Screen`,
    also von 24 bis 406. Der letzte sichtbare Chip wurde dadurch mittendrin
    abgeschnitten, und daneben stand ein 24 px breiter leerer Streifen. Das
    liest sich wie ein Darstellungsfehler, nicht wie „hier geht es weiter".
    · Behoben mit dem Standard-Griff für scrollende Reihen in einem
      gepolsterten Bildschirm: `marginHorizontal: -Spacing.lg` am Scroller
      hebt das Padding auf, `paddingHorizontal: Spacing.lg` im
      `contentContainerStyle` bringt es im Inhalt zurück. Der erste Chip
      fluchtet weiter mit der Überschrift (24 px), aber der Schnitt liegt jetzt
      an der ECHTEN Kante — ein Chip, der unter den Bildschirmrand rutscht,
      sagt genau das Richtige.
    · `scratchpad/chips.mjs` (8 Prüfungen) misst GEOMETRIE, nicht Text: dass
      der Behälter von 0 bis zur Bildschirmbreite reicht, dass der erste Chip
      trotzdem bei 24 steht, dass der letzte nach dem Scrollen vollständig und
      nicht randbündig dasteht, und dass der Body nicht seitwärts scrollt.
    · Beim Testen aufgefallen: RN Web schreibt `accessibilityState={{selected}}`
      für `role="button"` NICHT ins DOM — `aria-selected` fehlt an den Chips.
      Auf iOS greift es. Für Touren heißt das: den Zustand an der Füllung
      messen (Kuppel-Blau `rgb(43, 95, 166)`), nicht am Attribut.
    · **Dieselbe Stelle steckt noch in `PhotoStrip`** (horizontale Foto-Reihe im
      Termin-Editor). Dort ist der Griff aber NICHT derselbe: die Reihe sitzt in
      einem Sheet mit 32 px Eckradius — Inhalt, der unter eine gerundete Ecke
      rutscht, sieht falsch aus. Braucht eine eigene Überlegung.

62. **„Neu anlegen" spricht endlich eine Sprache** (`components/NeuKnopf.tsx`,
    v1.66.0). Es gab SIEBEN Formen für dieselbe Handlung, und keine war eine
    Entscheidung — sie waren nacheinander entstanden: nacktes Plus auf Heute
    und Notizen; dasselbe Plus im Assistenten, aber eine Zeile HÖHER in der
    Kopfleiste; `CalendarPlus` statt `Plus` im Kalender; Geister-Karte am
    Rasterende auf Listen; teal Textlink „Neuer Filter"; satter blauer
    Primär-Knopf im Listen-Detail; Plus 18 inline in der Notiz-Checkliste.
    · **Das Problem war nie die Zahl der Formen** — ein Raster braucht eine
      andere Geste als eine Kopfzeile. Es war, dass es keine REGEL gab, die
      man aussprechen kann. Jetzt hat sie vier Sätze: `NeuKnopf` = Nebenweg
      des BILDSCHIRMS (Kopfzeile, ganz rechts, auf Titelhöhe) · `NeuLink` =
      Nebenweg eines ABSCHNITTS (neben der Eyebrow) · Geister-Karte = Nebenweg
      in einem RASTER · Primär-Knopf = HAUPTHANDLUNG eines Detail-Bildschirms.
    · **Der letzte Fall ist fast leer.** Solange die EINE Zeile unten steht und
      dasselbe tut, ist Anlegen fast nie die Haupthandlung — deshalb ist der
      Knopf im Listen-Detail jetzt sekundär. Vorher war er das Lauteste auf dem
      Bildschirm, für einen Nebenweg, während der Hauptweg darunter flüsterte.
    · Die Glyphe ist IMMER `Plus`. `CalendarPlus` erklärte nichts, was der
      Bildschirm nicht schon sagt, und machte aus einem wiedererkennbaren
      Symbol vier.
    · **`ScreenKopf` legt die Aktionen in die TITELZEILE**, nicht neben die
      ganze Kopf-Spalte. Mit `alignItems: 'flex-end'` über Titel UND Zähl-Zeile
      rutschte das Plus auf die Höhe der Zähl-Zeile — auf „Notizen" saß es
      dadurch 21 px unter dem Titel, im „Assistenten" (ohne Zähl-Zeile in
      derselben Zeile) genau richtig. Dasselbe Bauteil, zwei Höhen.
    · **Das negative Margin gehört in die Komponente.** Die Trefferfläche ist
      rundum 8 px größer als die Glyphe; ohne Ausgleich steht das Plus optisch
      8 px vor dem Inhaltsrand. Als Aufruf-Argument hatten es zwei von drei
      Bildschirmen — die Tour hat den Unterschied gemessen (406 vs 414).

    **Und der eigentliche Punkt: der ausführliche Weg ERBT jetzt.**
    Steht „Winterreifen einlagern" in der EINEN Zeile und man tippt auf das
    Plus, öffnet der Editor mit genau diesem Titel. Vorher war der halbe Satz
    weg, und die beiden Wege standen als Konkurrenten nebeneinander — zwei
    Pluse auf einem Bildschirm, beide legen an, und der Nutzer muss raten.
    Jetzt ist es eine Steigerung: **unten anfangen, oben weitermachen.**
    · **Geleert wird die Zeile erst beim Anlegen**, nicht beim Öffnen. Dafür
      tragen `TaskEditorSheet` und `EventEditorSheet` ein `onSaved` neben
      `onClose`. Wer den Editor abbricht, findet seinen Entwurf unten wieder —
      hätte die Zeile beim Öffnen geleert, wäre das eine neue Falle gewesen.
    · Bei der NOTIZ gibt es kein Abbrechen (sie entsteht sofort), dort wandert
      der Entwurf in den Rumpf und die Zeile wird direkt geleert.
    · `defaultTitle` wirkt nur beim ANLEGEN — beim Bearbeiten gehört der Titel
      der Sache. Und nur der ausdrückliche „Neu"-Knopf erbt: andere Aufrufer
      von `setEditorTask(null)` setzen `neuTitel` nicht.
    · Nebenbei: der Notizen-Leerzustand nennt nicht mehr NUR das Plus.
    · `scratchpad/anlegen.mjs` (16 Prüfungen) misst die Höhen gegen die
      Titel-Grundlinie, die rechte Kante über drei Bildschirme, die Füllung des
      Listen-Detail-Knopfs und die ganze Erb-Kette inklusive „abbrechen".

63. **Der Absturz: ein echter Crash-Report — und was er sagt** (v1.67.0).
    Julian hat den Bericht aus den iOS-Analysedaten geschickt. Was drinsteht:
    · `EXC_CRASH (SIGABRT)`, `abort() called`, Thread 0 = `com.apple.main-thread`.
    · Der Stapel ist der Lehrbuch-Abdruck einer **unbehandelten
      Objective-C-Ausnahme, die bis in die Run-Loop durchschlägt**:
      `CFRunLoopRunSpecific` → `objc_exception_rethrow` → `__cxa_rethrow` →
      `std::__terminate` → `_objc_terminate()` → `abort`. Kein Speicherfehler
      (kein `EXC_BAD_ACCESS`), kein Watchdog (kein `0x8badf00d`), kein
      JS-Fehler (der JS-Thread wartet ruhig in seiner eigenen Run-Loop).
    · **Es fehlt der „Last Exception Backtrace".** Ohne ihn ist aus dem
      Bericht allein NICHT ablesbar, welche Ausnahme es war. Wer hier eine
      Zeile Code benennt, rät.
    · **Entscheidend ist die Kopfzeile:** `CFBundleShortVersionString 1.58.1`,
      `CFBundleVersion 96` — bei einem Absturz von HEUTE. Das Gerät läuft also
      noch auf dem letzten Build VOR dem Modal-Übergabe-Fix (v1.58.2 = Build
      97). Alles seit dem 29. Juli ist auf diesem Telefon nie gelaufen. Die
      IPA-Builds selbst sind in Ordnung (Run 92–99 haben Artefakte).
    · Passt zum Bild: `procLaunch` 14:11:33, `captureTime` 14:11:51 — der
      Absturz kam **18 Sekunden nach dem Start**. Und `lowPowerMode: 1` auf
      einem iPhone XS (`iPhone11,2`): Stromsparmodus und A12 verlangsamen die
      Übergänge, was ein überlappendes Präsentieren/Entlassen WAHRSCHEINLICHER
      macht — eine Erklärung dafür, warum er es sieht und die Pipeline nie.

64. **Das Tor: die Modal-Pause ist keine gemerkte Regel mehr** (v1.67.0,
    `lib/sheetPresence.ts`). §8.54 hatte die Gegenmaßnahme als Merksatz
    formuliert — „an dieser Stelle 340 ms warten" — und genau EINE Stelle hielt
    ihn ein. Eine Regel, die man an jeder neuen Aufrufstelle wieder einhalten
    muss, ist keine Lösung, sondern eine Wette.
    · Jetzt stempelt JEDES Sheet beim Verschwinden eine Sperre (`sperren()` in
      der Aufräumfunktion) und fragt beim Erscheinen, ob sie abgelaufen ist
      (`useSheetTor`). `BottomSheet`, `PhotoViewer` und `ReorderSheet` hängen
      alle daran; wer künftig ein Sheet aus einem Sheet öffnet, muss nichts
      mehr wissen. Der `setTimeout` in `TaskQuickSheet` ist entfallen.
    · **Die Reihenfolge stimmt von selbst:** React führt in einem Commit erst
      alle Aufräumfunktionen aus und dann alle neuen Effekte. Schließt ein
      Sheet und öffnet im selben Zug das nächste, ist die Sperre gesetzt,
      bevor das nächste fragt.
    · `restSperre` deckelt die Wartezeit bei einer Übergabe — sonst bliebe bei
      zurückgestellter Systemuhr das nächste Sheet minutenlang unsichtbar, und
      niemand käme auf die Idee, die Uhr zu verdächtigen (7 Unit-Tests).
    · `scratchpad/tor.mjs` (7 Prüfungen) misst die WIRKUNG statt der Ursache:
      ein einzelnes Sheet steht nach ~110 ms, bei der Übergabe entsteht eine
      Lücke, in der KEINES von beiden steht, und das zweite kommt erst danach.
      Harnisch-Falle dabei: „Neu planen" taugt nicht als Marker — die
      Wisch-Aktion der Aufgaben-Zeile trägt denselben Text und steht schon im
      DOM. Der Umplan-Bogen ist an „Heute Abend" eindeutig.
    · ⚠️ Was das NICHT beweist: dass der Absturz damit weg ist. Der Bericht
      nennt die Ausnahme nicht, und der Grund für die Pause ist im Web gar
      nicht nachstellbar. Es schließt die Klasse, die am besten passt — mehr
      sagt es nicht.

65. **HTTP 400 ist KEIN Anmelde-Fehler** (v1.68.0, vom Nutzer gemeldet: „in
    der EINEN Zeile kommt oft, der Schlüssel sei abgelehnt — im Chat und im
    Braindump nie"). Das war kein Zufall und kein Schlüssel-Problem, sondern
    ein Fehler in der Übersetzung:
    · `describeError` warf **400 mit 401/403 in einen Topf**. Google antwortet
      aber mit 400 sowohl auf einen ungültigen Schlüssel (`API_KEY_INVALID`)
      als auch auf jede Anfrage, die ihm FORMAL nicht passt — ein Feld, das
      das Modell nicht kennt, ein `responseSchema`, das es nicht kann, ein
      leerer Text-Part. Jeder Formfehler wurde damit als „dein Schlüssel wurde
      abgelehnt" gemeldet, und der Nutzer prüfte einen völlig intakten Schlüssel.
    · **Warum ausgerechnet die EINE Zeile:** sie verschickt die aufwendigste
      Anfrage der App — Werkzeuge + Verlauf (§8.55) + App-Schnappschuss +
      Streaming. Der Braindump fährt schmal (`mode: 'erfassen'`, ohne
      Werkzeuge, kleine Kette). Wo mehr im Körper steht, kann mehr nicht
      passen. Der Code WUSSTE das übrigens: der Kommentar an
      `requestWithFallbacks` sagt seit jeher „400 heißt ‚so nicht' — meist der
      Schlüssel, es kann aber auch unsere Feinsteuerung sein". Die Meldung sagte
      es nur nicht.
    · Zweiter Teil des Befunds: **die App hat Googles Antwort weggeworfen.** Im
      Fehler-Körper steht `{"error":{"message":…,"status":…,"details":[{"reason":
      "API_KEY_INVALID"}]}}` — die einzige Stelle, an der steht, was wirklich
      los war. `describeError(status)` sah nur die Zahl. Jetzt liest
      `beschreibeAntwort(res)` den Körper (bei `!res.ok` hat den Stream noch
      niemand angefasst), `parseGeminiFehler` zieht Status/Meldung/Grund heraus,
      und `istSchluesselFehler` entscheidet.
    · ⚠️ **Die 400-Meldung darf das Wort „Schlüssel" NICHT enthalten** —
      `betrifftSchluessel` (lib/schluessel.ts) entscheidet daran, ob der Weg
      zum Portal angeboten wird, und der wäre hier ein falscher Rat. Ein Test
      hält das fest.
    · Nebeneffekt für die Fehlersuche: die Meldung zitiert jetzt Googles Grund
      (gekappt auf 160 Zeichen). Wenn es in der Zeile wieder auftritt, steht
      dort im Klartext, welches Feld nicht passt.

66. **Mehrtägige Termine** (v1.68.0, vom Nutzer gemeldet: „er nimmt den ersten
    Tag und schreibt das Enddatum in die Beschreibung"). Genau so musste es
    kommen: das Aktions-Schema hatte `datum`, `start` und `ende` — `ende` ist
    eine UHRZEIT. Für den letzten TAG gab es kein Feld, also hat das Modell das
    einzig Verbliebene getan und es in die Notiz geschrieben.
    · `enddatum` (letzter Tag EINSCHLIESSLICH) in beiden JSON-Vorlagen, im
      `responseSchema`, im Typ, im Parser und in `AssistantEventInput`.
    · `buildEventDraft` spannt jetzt: ganztägig endet exklusiv am Tag NACH dem
      letzten; mit Uhrzeit liegt das Ende am letzten Tag. Ohne genannte Endzeit
      bei mehreren Tagen gilt dieselbe Uhrzeit am letzten Tag — eine Stunde
      wäre bei einer Reise offensichtlich falsch.
    · Der Parser wirft ein `enddatum` weg, das VOR dem Beginn liegt oder kein
      ISO-Datum ist; `ActionEditSheet` löst die Spanne, wenn man den Beginn
      hinter das Ende schiebt.
    · `terminDatum()` zeigt die Spanne in der Unterzeile (alle vier
      Anzeigestellen) — sonst stünde bei einem Urlaub nur der Anreisetag da,
      und man sähe dem Vorschlag nicht an, dass die Woche richtig erfasst ist.
    · Der manuelle Termin-Editor konnte das immer schon (startDay/endDay); es
      fehlte NUR der Assistenten-Weg.

67. **Feinschliff-Runde** (v1.69.0) — sechs Kanten, die beim Arbeiten
    aufgefallen sind. Jede für sich klein, zusammen der Unterschied zwischen
    „fast fertig" und „fertig".
    · **Der Verwalter ohne Schlüssel** war die letzte Stelle, die §8.56
      übersehen hatte: ein Verweis auf die Einstellungen ohne Weg dorthin.
      Jetzt trägt er den `SchluesselWeg` wie alle anderen.
    · **Der Filter-Leerzustand sagte „Passe die Kriterien an."** Das schiebt
      dem Nutzer die Arbeit zu und verrät nicht, WELCHES der vier Kriterien
      alles wegräumt. `filterGrund()` lockert jedes einzeln: hilft genau EINES,
      wird es benannt („Keine der Aufgaben ist geflaggt. Ohne die Flagge gäbe
      es Treffer."); helfen mehrere oder keines, war es die Kombination — auch
      das ist eine Auskunft, nur eine andere. Ein unbenutztes Kriterium kann nie
      schuld sein. Die SÄTZE liegen im Bildschirm, die ABLEITUNG in `lib/` (7
      Tests).
    · **„An" und „09:00" waren beide teal-gefüllte Pillen** in der
      Sammel-Erinnerung und in der Abendbetrachtung — ein SCHALTER und eine
      AUSWAHL in identischer Form; man las die Reihe als eine Gruppe. Die Farbe
      kann das nicht trennen (Iron Rule, zwei Akzente), also trennt es die
      Form: der Schalter trägt eine Glocke (`Bell`/`BellOff`), und ein kleines
      „um" dazwischen macht aus der Reihe einen Satz.
    · **Der `PhotoStrip` hatte den Chip-Fehler aus §8.61** — der Scroll-Behälter
      endete im Padding, die letzte Kachel brach vor der Kante ab. Der
      Ausgleich kommt hier als PROP (`randAusgleich`), nicht als Konstante:
      nur der Aufrufer kennt sein Padding. Die gerundeten Sheet-Ecken stören
      nicht, weil die Reihe in der Mitte sitzt.
    · **Die vier Termin-Unterzeilen sind eine geworden** (`terminUnter`). Sie
      hatten drei verschiedene Zeitformate für dieselbe Sache (`10:00` in der
      EINEN Zeile, `10:00–11:00` im Braindump und im Sprach-Sheet,
      `10:00–11:00 Uhr` im Chat) — derselbe Vorschlag sah je nach Weg anders
      aus, ohne dass das etwas bedeutet hätte. Was VOR der Zeile steht
      („Termin · "), bleibt Sache des Aufrufers.
    · **Zwei verschiedene Ziele hießen beide „Schließen"**: das X im
      Sheet-Kopf und der dimmende Hintergrund darunter. VoiceOver kündigte
      zwei identische Knöpfe an, von denen einer der ganze Bildschirm ist —
      und jede Prüfung, die „Schließen" sucht, traf per Zufall den einen oder
      den anderen. Der Hintergrund heißt jetzt „Außerhalb tippen, um zu
      schließen".
    · Harnisch-Notiz: `tor.mjs` rannte gegen die Slide-Animation. Der Text
      steht sofort im DOM, das Sheet gleitet aber noch — `waitForFunction` auf
      Text allein reicht bei Sheets nicht, wenn danach GETIPPT wird.

68. **Der 400er hatte einen Namen: `thought_signature`** (v1.70.0). Die
    Meldung aus §8.65 hat beim ersten Auftreten genau geliefert, wofür sie
    gebaut wurde — Julians Bildschirmfoto zeigte im Klartext:
    „Function call is missing a thought_signature in functionCall parts. This
    is required for tools to work correctly."
    · Gemini 3 hängt an jeden `functionCall`-TEIL eine `thoughtSignature` und
      verlangt sie UNVERÄNDERT zurück, wenn die Werkzeug-Runde weitergeht. Die
      App baute den Zug des Modells aus `{name, args}` neu zusammen (`extra
      .push({role:'model', parts: calls.map(...)})`) — und verlor sie dabei.
    · **Damit ist auch das Muster erklärt**, das ohne diese Meldung nicht
      erklärbar war: es traf ausschließlich Wege MIT Werkzeugen (die EINE
      Zeile, den Chat) und nie den Braindump, der ohne fährt. Und es kam
      „oft", nicht immer — nur wenn das Modell überhaupt ein Werkzeug zog.
    · `ToolCall.thoughtSignature`; `extractCalls` liest sie vom TEIL (nicht aus
      dem Aufruf); der Rückweg schickt sie mit. Ohne Signatur (ältere Modelle)
      geht keine zurück, und eine LEERE wird nicht aufgenommen.
    · `scratchpad/signatur.mjs` (8 Prüfungen) spielt beide Runden durch und
      liest den KÖRPER der zweiten Anfrage — genau die Stelle, an der es
      kaputt war. Vier Unit-Tests decken das Auslesen ab.
    · **Lehre:** die Fehlermeldung aus §8.65 hat sich beim ersten echten Fall
      bezahlt gemacht. Ohne sie hätte hier weiter „Schlüssel abgelehnt"
      gestanden, und die Suche wäre wieder im Nichts gelandet.

69. **Der Assistent konnte anlegen, was er nicht lesen konnte** (v1.70.0).
    `buildAppContext` schrieb pro Termin nur Anfangstag und Anfangszeit — kein
    Ende, keine Spanne, keinen Ort. Seit v1.63/68 kann der Assistent beides
    ANLEGEN; im Überblick sah ein mehrtägiger Termin trotzdem aus wie ein
    Ein-Tages-Termin und ein Ort existierte gar nicht.
    · Jetzt: `Di 21.7. 14:30–15:30: Zahnarzt (Ort: …)`, mehrtägig als Spanne,
      ganztägig mit Rückrechnung des exklusiven Endes — sonst dauerte jeder
      Tagestermin zwei Tage.
    · Fünf Tests, darunter der Fall aus Julians Bildschirmfoto (zwei Termine
      an EINEM Tag, einer ganztägig, einer mit Ort).
    · ⚠️ Ob „der Assistent sieht nur einen von zwei Terminen" damit erledigt
      ist, steht NICHT fest: die Daten waren schon vorher vollständig
      (`bucketEventsByDay` zeigt beide auf dem Kalender-Bildschirm). Es kann
      auch am abgebrochenen 400er gelegen haben. Am Gerät gegenprüfen.

70. **Der Platzhalter der EINEN Zeile war beschnitten** (v1.70.0, vom Nutzer
    gemeldet). Gemessen: das Eingabefeld war **21 px hoch bei 15 px Schrift** —
    der Textkasten (17 px) kleiner als das Glyphenfeld (~18 px). Ein
    Eingabefeld hat `overflow: clip`, also wurden Unterlängen (g, j) und der
    Punkt am Satzende angeschnitten. `minHeight: 24` gibt dem Kasten 20 px und
    damit Luft. Kein Schönheitsmaß, eine Reparatur.

71. **Der Absturz: die Reproduktion ist da** (v1.71.0). Julian, nach dem Test
    von Build 108: „passiert, wenn sich ein Modal öffnet und man dieses danach
    NACH OBEN ziehen will." Damit ist es NICHT die Modal-Übergabe (§8.54/§8.64
    — die Sperre war richtig, aber sie war es nicht), sondern die Zieh-Geste
    des `BottomSheet` selbst, und zwar genau in der Richtung, die NICHTS tut.
    · Bis v1.70 durfte man nach oben ziehen: Gummiband (`next * 0.25`), Klemme
      bei −40 px im Transform. Das war reine Zierde — ein Sheet, das sich nicht
      aufziehen lässt, verspricht mit dieser Bewegung etwas, das es nicht
      einlöst. Und es war die Bewegung, die abstürzte.
    · Drei Riegel, jeder für sich sinnvoll:
      `activeOffsetY(8)` — die Geste STARTET erst nach 8 px nach unten, ein Zug
      nach oben bringt die Gesten-Maschinerie gar nicht in Gang.
      `failOffsetY(-8)` — und sie scheitert sauber, statt in der Schwebe zu
      bleiben und die Berührung festzuhalten.
      `maxPointers(1)` — zwei Finger auf der Kopfzeile sind kein Ziehen (der
      `PhotoViewer` macht das aus demselben Grund seit jeher).
      Dazu die Klemme im Wert selbst: `Math.max(0, …)`; `translateY` kann nicht
      mehr negativ werden, und der −40-Deckel im Transform ist entfallen.
    · ⚠️ **Das ist eine begründete Entfernung, kein bewiesener Fix.** Der
      Absturz ist am Web-Harnisch nicht nachstellbar (dort sind Modals
      gewöhnliche Overlays ohne View-Controller-Lebenszyklus), und der
      Crash-Report aus §8.63 nennt die Ausnahme nicht. Was hier bewiesen ist:
      die gemeldete Bewegung löst nichts mehr aus. Bleibt der Absturz, braucht
      es den Exception-Namen aus Xcode (Devices and Simulators → View Device
      Logs) — dann ist es keine Entfernung mehr, sondern eine Zeile.
    · `scratchpad/hochziehen.mjs` (7 Prüfungen): nach oben bewegt sich nichts,
      das Sheet bleibt offen; nach unten folgt es dem Finger und federt zurück;
      weit genug nach unten schließt weiterhin.

72. **Notizen und Chats gehören zu einem Projekt** (v1.72.0). Julians Frage:
    „was ist deine Meinung zu Ordnern in den Notizen?" — und nach der Antwort:
    „sonst machen wir es statt Ordnern über Projekte/Listen. Aber dann wäre es
    gut, wenn man in einem erstellten Projekt direkt über einen Knopf Notizen/
    Chats daran heften kann."
    · **Warum keine Ordner.** Ein Ordner verlangt die Entscheidung VOR dem
      Gedanken — genau die Reibung, die „Eine Zeile für alles" abgeräumt hat.
      Heute legt das Plus sofort eine leere Notiz an und springt hinein; mit
      Ordnern müsste es fragen (dann ist der schnellste Weg zum Aufschreiben
      kaputt) oder still in einen Standard fallen (dann ist „Unsortiert" nach
      vier Wochen die eigentliche Notizliste, mit schlechtem Gewissen obendrauf
      — ein Verstoß gegen „kein Druck" auf die leiseste denkbare Art). Und ein
      Ordner ist genau EINE Zugehörigkeit; die Notiz zum Umzug, in der die
      Kosten stehen, gehört zu beidem.
    · **Was stattdessen.** Stoa hat den Ordner schon — er heißt Liste bzw.
      Projekt. `Note.listId` und `Chat.listId`, beide optional, beide ohne
      `REFERENCES lists(id)`: die Zuordnung ist lose, wird die Liste gelöscht,
      bleibt die Notiz (sie ist Inhalt, nicht Zubehör). Symbol, Farbe,
      Detail-Screen, Papierkorb und Backup gab es bereits.
    · **Zwei Wege hinein**, weil einer nicht reicht: `LinkedNotes`/`LinkedChats`
      (die es für Aufgaben und Termine längst gab) bekommen `listId` — dort
      entsteht etwas NEUES, das schon zugeordnet ist. Daneben
      `ProjektAnheftenSheet`: Vorhandenes anheften, Tippen heftet an/löst,
      das Sheet bleibt offen. Ohne den zweiten Weg müsste man eine alte Notiz
      abschreiben, nur damit sie am richtigen Ort liegt.
    · **Beide Zuweisen-Sheets** (`NoteLinkSheet`, `ChatLinkSheet`) führen die
      Liste ZUOBERST: sie ist der ORT, die anderen Einträge sind Bezüge auf
      einzelne Dinge.
    · **Sichtbar bleibt es auch am eigenen Ort:** im Notizen-Tab trägt eine
      zugeordnete Notiz einen kleinen Punkt in der Listenfarbe (kein Name, kein
      zweites Symbol), im Notiz-Detail einen Chip zum Lösen. Der Datumsstapel
      bleibt die Startansicht — eine Notiz OHNE Projekt ist völlig normal.
    · **Migration:** `list_id` per ALTER TABLE in `notes` und `chats`; alte
      Zeilen liefern `undefined`, die Repositories lesen sie als `null`. Der
      Backup-Import wirft eine Zuordnung weg, deren Liste im Backup fehlt —
      sonst hinge sie an einem Projekt, das nie aufgeht.
    · Geprüft: 5 neue Jest-Tests (SQLite wird dabei wirklich ausgeführt, §8.39)
      und `scratchpad/projekt.mjs` (14 Prüfungen) über die ganze Kette —
      anlegen, anheften, im Tab sehen, wieder lösen.
    · Harnisch-Fallstrick, erneut bestätigt: im Web sind alle Repositories
      InMemory, ein `goto` wischt ALLES. Und Stoas Labels enthalten deutsche
      Anführungszeichen — ein `[aria-label="…"]`-Selektor bricht darin ab; die
      Tour vergleicht deshalb das Attribut selbst statt einen Selektor zu bauen.

73. **„Warten auf" und Menschen als eigene Dimension** (v1.73.0). Zwei Features
    in einem Zug, weil sie dieselbe Frage von zwei Seiten beantworten: „worauf
    warte ich?" und „bei wem liegt es?".
    · **Warten auf.** `Task.waiting` (Zustand) + `Task.waitingFor` (Text,
      rein beschreibend). Zwei Felder statt einem, damit es nie zwei Wahrheiten
      gibt: ein leerer String als „wartet ohne Angabe" wäre durch jede Schicht
      (SQLite, Backup, Parser) anders gerutscht.
      Der ganze Trick steckt in EINER Zeile: `isWaiting` geht in `isCurrent`.
      Das ist das eine Tor, durch das Heute, Überfällig, die Wochenvorschau,
      „Geplant" und die Smart-Filter gehen — eine wartende Aufgabe kann damit
      nirgends als Versäumnis auftauchen, ohne dass ein einziger Bildschirm es
      einzeln buchführen müsste. Dazu: keine Mitteilung mehr
      (`selectNotificationWindow`, `countUntimedDue`) — eine Erinnerung an
      etwas, das man gar nicht tun kann, ist reine Unruhe.
      **Kein Zähler, keine Dauer.** „Du wartest seit zwölf Tagen" wäre ein
      Schuld-Zähler für etwas, das man nicht in der Hand hat.
    · **Menschen.** Neue Entität `Person` (Name, freie Notiz) in eigener
      Tabelle, plus `personId` an Aufgabe, Notiz und Chat. Bewusst FREI getippt
      und nicht aus den Systemkontakten: `expo-contacts` wäre ein natives Modul
      mit eigener Berechtigung — im Web nicht prüfbar, also eigene Risikoklasse
      (AGENTS.md §5). Ein Name genügt.
      `person/[id].tsx` ist der Ort, an dem alles zusammenläuft: Wartendes,
      Offenes, Notizen, Chats, Erledigtes. Der Moment, in dem er trägt, ist
      der, in dem man jemanden zufällig trifft.
    · **Löschen einer Person** löst JEDE Zuordnung und löscht dann erst — in
      einer Transaktion (SQLite) bzw. in derselben Reihenfolge im Hook
      (`personQueries`), damit Gerät und Prüfstand sich gleich verhalten. Was
      bleibt, ist die Aufgabe; verloren geht nur die Zuordnung. Deshalb auch
      kein Papierkorb für Menschen: eine Person trägt keinen Inhalt.
    · **Wege hinein, immer mehr als einer:** Schnellmenü (Long-Press) für den
      schnellen Zustand, Editor für Zustand + Grund + Mensch, Assistent für
      beides. Die Zuordnung eines Menschen zusätzlich in `NoteLinkSheet` und
      `ChatLinkSheet`. `PersonWahl` ist dabei ein INLINE-Block, kein Sheet —
      ein Modal aus einem Modal ist genau der Weg, der die App reproduzierbar
      zerlegt hat (§8.54/§8.71).
    · **Assistent, vollständig:** `wartet_auf` und `person` im Antwort-Schema,
      im Prompt, im Parser (null in „aenderungen" beendet das Warten bzw. löst
      den Menschen) und in `applyActions`. Ein Personen-NAME wird dort auf eine
      vorhandene Person aufgelöst (Groß/Klein egal) oder angelegt — erst nach
      dem Bestätigungs-Tipp, und nur EINMAL pro Durchgang. Bewusst NICHT im
      Rückgängig-Block: ein Mensch ist kein Vorschlag, sondern jemand, den es
      ab jetzt gibt; ihn zurückzunehmen risse Zuordnungen mit, die inzwischen
      von Hand gesetzt wurden. Beides steht VOR dem Übernehmen auf der Karte
      (`describeExtras`, `describeAenderung`) — nichts geschieht unsichtbar.
    · Im App-Überblick steht Wartendes in einem EIGENEN Block und trägt dort
      nie „(überfällig)" — sonst schlüge der Assistent vor, etwas zu erledigen,
      das bei jemand anderem liegt.
    · Geprüft: 33 neue Jest-Tests (Logik, SQLite ausgeführt, Backup, Parser,
      applyActions) und zwei Playwright-Touren — `warten.mjs` (17 Prüfungen:
      markieren, verschwinden, wiederfinden, Mensch anlegen, Personen-Screen,
      Suche, Warten beenden) und `wartetauf.mjs` (8: der Assistenten-Weg,
      inklusive der Leitplanke „ohne Tipp wird nichts geschrieben, auch kein
      Mensch").
    · Harnisch: die Touren brauchten einen zweiten Griff. Kommt man über einen
      SPÄTEREN Tab zurück, liegt dessen Fläche über dem sichtbaren Bildschirm —
      `elementFromPoint` trifft sie statt des Knopfes, obwohl er zu sehen ist.
      Fällt der Treffertest aus, wird das Element direkt geklickt.

74. **Menschen an Terminen** (v1.74.0). In §8.73 stand noch, das ginge nicht,
    weil EventKit keine schreibbaren Teilnehmer hat. **Das war die falsche
    Frage.** EventKit gibt Teilnehmer tatsächlich nur lesend heraus (und sie zu
    setzen hieße, die Einladungs-Verwaltung des Systems anzufassen, die Mails
    verschickt) — aber Stoa hängt seit jeher EIGENE Daten an Gerätetermine:
    Fotos und Dokumente liegen in eigenen Tabellen, adressiert über die
    EventKit-ID. Menschen gehen genauso.
    · Neue Tabelle `event_people` + `EventPersonRepository`. Anders als bei
      Aufgabe/Notiz/Chat sind es MEHRERE Menschen pro Termin — ein Abendessen
      hat selten genau einen Teilnehmer. Deshalb Kästchen statt eines Hakens.
    · `EventMenschen` im Termin-Editor („Wer ist dabei"), VOR den Aufgaben: wer
      dabei ist, gehört zum Termin selbst, die Aufgaben sind schon die
      Vorbereitung darauf. Ein neuer Name ist sofort dabei — man tippt ihn ja,
      weil er dazugehört.
    · Der Personen-Screen bekommt einen Termin-Abschnitt (Fenster −14/+35 Tage,
      dasselbe, das die App ohnehin lädt).
    · **`createDeviceEvent` gibt jetzt die Event-ID zurück** (`createEvent`
      liefert das Event — typisiert, also von tsc geprüft), und
      `useCreateAssistantEvents` liefert je Termin eine ID statt einer Anzahl,
      IN DERSELBEN REIHENFOLGE. Diese Reihenfolge IST die Zuordnung: ohne sie
      wären „Abendessen" und „Anna" ein Termin und eine Person, die einander
      nicht kennen.
    · Assistent: `personen` (Namen-Array) am Termin — Schema, Prompt, Parser
      (Dubletten und Leeres fliegen raus, ein einzelner String wird angenommen)
      und `applyActions`. Die Namen stehen über `terminUnter` VOR dem
      Übernehmen auf der Karte. Wird ein Termin nicht angelegt (kein
      Kalenderzugriff), entsteht auch kein Mensch auf Vorrat.
    · Löschen einer Person räumt die Termin-Verknüpfungen ausdrücklich mit weg
      — sie liegen in einer eigenen Tabelle und wären sonst Waisen.
    · ⚠️ **Grenze der Verifikation, ehrlich:** der Termin-Editor braucht einen
      ECHTEN Gerätetermin, den es im Web nicht gibt
      (`deviceCalendarAvailable === false`). „Wer ist dabei" und der
      Termin-Abschnitt auf dem Personen-Screen sind deshalb NUR am Gerät zu
      sehen. Geprüft ist, was prüfbar ist: 8 neue Jest-Tests (SQLite
      ausgeführt, Backup, applyActions, Parser) und `terminmenschen.mjs`
      (5 Prüfungen) für den Assistenten-Weg samt Leitplanke.

75. **Der Zusammenhangs-Durchgang** (v1.74.1). Julian: „der ‚Neue Liste'-Knopf
    passt gar nicht zum sonstigen Design" — und danach die Bitte, einmal zu
    prüfen, ob nach drei Releases alles noch logisch zusammenhängt. Vier Funde,
    alle behoben.
    · **Die Geister-Karte.** „Neue Liste" war eine flache, mittig gesetzte Well:
      kein Marmor, kein Schatten, keine Fase — und als einzige Kachel des
      Gitters zentriert. Sie unterschied sich in DREI Dingen gleichzeitig vom
      Nachbarn (Material, Ausrichtung, Rhythmus) und las sich deshalb wie ein
      Fremdkörper statt wie ein freier Platz. Jetzt dieselbe Glas-Platte,
      dieselbe Geometrie, dasselbe Symbolquadrat oben links — nur ohne Zahl,
      mit `Shadow.sm` statt `md` und in Text3. Ein leerer Sockel derselben
      Reihe.
    · **Eine Aufgabe stand doppelt.** Der Listen-Bildschirm rechnete seine vier
      Gruppen einzeln aus, und die Bedingungen überlappten: eine Aufgabe, die
      WARTET und deren Startdatum noch in der Zukunft liegt, stand unter
      „Später" UND unter „Warten auf" — dieselbe Zeile zweimal, mit zwei Haken,
      die dasselbe meinen. Dasselbe galt für verfallen + wartend.
      Neu: `listenGruppe(t, today)` in taskLogic mit EINER begründeten
      Rangfolge — verfallen > wartend > später > offen. Der Bildschirm
      gruppiert in einem Durchgang; ein Test prüft alle acht Kombinationen aus
      wartend/Startdatum/Verfall auf Eindeutigkeit.
    · **Der Backup-Bericht verschwieg die Menschen.** Er ist ausdrücklich der
      „ehrliche Bericht" — und zählte Aufgaben, Listen, Notizen, Chats,
      Betrachtungen, Fotos und Dokumente auf, während die Menschen seit v1.73
      mitgesichert wurden, ohne genannt zu werden. Jetzt stehen sie drin.
    · **Ein Chat am Projekt war außerhalb unsichtbar.** Die Chat-Liste zeigte
      Glyphen für Termin, Notiz und Aufgabe, aber nichts für Liste und Mensch —
      die Zuordnung hatte an ihrem EIGENEN Ort keine Folge. Jetzt derselbe
      Punkt in der Listenfarbe wie im Notizen-Tab, plus ein Personen-Glyph in
      der bestehenden Glyphen-Reihe.
    · `scratchpad/zusammenhang.mjs` (26 Prüfungen) geht die Kette einmal ganz
      durch: Projekt → Aufgabe → Mensch → Warten auf → Notiz → Notizen-Tab →
      Personen-Screen → Warten beenden → zurück ins Projekt. Es zählt dabei
      ausdrücklich VORKOMMEN, nicht nur Vorhandensein — genau daran ist die
      Doppelung aufgefallen.
    · Harnisch-Nachtrag: der Griff hat jetzt DREI Stufen (obenauf → im Bild →
      überhaupt vorhanden). Kopfzeilen rutschen je nach Scroll-Stand über den
      oberen Rand; sie sind für den Nutzer per Wisch erreichbar, für einen
      Koordinaten-Klick aber nicht. Die dritte Stufe holt sie ins Bild und
      klickt direkt. Dreimal hintereinander stabil grün.

76. **Das graue Plus** (v1.74.2). Julian: „warum ist das Plus bei den Listen
    grau und sonst überall blau — hat das einen Grund?" Nein, hatte es nicht.
    Es war ein Erbstück der alten Geister-Karte, das ich beim Umbau in v1.74.1
    mitgenommen habe, ohne es zu hinterfragen.
    · Die Zählung über alle 15 Plus-Glyphen der App macht die Regel sichtbar:
      **elf tragen Teal — und zwar genau die, die etwas ANLEGEN** (Kopfzeilen-
      Plus, Neue Notiz, Assistent fragen, Neuer Mensch, Termin-Menschen,
      Unteraufgabe, Willkommens-Karte, Neue Aufgabe im Projekt).
      Drei sind grau, und alle drei aus demselben Grund: sie sind KEINE Knöpfe.
      Der Glyph vor dem Platzhalter der EINEN Zeile zeigt an, was die Zeile tut
      (der echte Knopf daneben ist teal/weiß); der Glyph im Weg-Chip zeigt den
      Zustand „wird lokal angelegt" an; das Plus am Zähler-Stepper der
      Wiederholung ist ein „+1", kein Anlegen.
      Grau heißt in Stoa also **Zustand, nicht Knopf** — und „Neue Liste" war
      der einzige Ausreißer. Erschwerend: es ist der EINZIGE Weg, eine Liste
      anzulegen (die EINE Zeile legt Aufgaben an, keine Listen), also nicht
      einmal ein Nebenweg, den man leiser stellen dürfte.
    · Die Beschriftung bleibt Text3: sie sitzt im NAMENS-Feld der Karte, und
      dort steht noch kein Name. Das Plus trägt das Handlungs-Signal, wie
      überall sonst.
    · **Nachtrag (v1.74.3), zweite Rückfrage zur selben Karte:** damit stand
      ein blaues Zeichen in einem GRAUEN Kasten. Die 38er-Symbolfläche trägt
      bei jeder echten Liste deren eigene Farbe (`${farbe}1F`); ich hatte sie
      hier im neutralen Steinton gelassen — gedacht als „die Farbe kommt erst
      mit der Liste", gelesen als toter Rahmen.
      Die Regel dahinter ist die eigentliche Lehre: **nirgends sonst in dieser
      App hält eine getönte Fläche ein Glyph in einer anderen Farbe.** Fläche
      und Zeichen sind überall EIN Ton. Also folgt die Fläche dem Plus:
      `${colors.teal}1F`. Zwei Rückfragen für eine Karte — die Kachel war der
      Ort, an dem drei Erbstücke gleichzeitig lagen.

77. **Die getönte Fläche bedeutet „aktiv" — und sonst nichts** (v1.74.4).
    Julian, nach der dritten Runde an derselben Kachel: „ich finde es generell
    etwas uneinheitlich. Die Geplant- und Alle-Kacheln haben doch auch keinen
    Hintergrund bei den Symbolen."
    · Die Suche danach, wo in der App sonst eine getönte Fläche hinter einem
      Zeichen sitzt, liefert sechs Stellen — und **alle sechs meinen dasselbe:
      an / gewählt / aktiv.** MicButton beim Zuhören, WeekStrip am gewählten
      Tag, ListEditorSheet beim gewählten Symbol UND bei gesetzter Deadline,
      RescheduleSheet an der gewählten Option, QuickVoiceSheet beim Aufnehmen.
      Das Quadrat an den Listen-Kacheln war das EINZIGE rein schmückende
      Vorkommen. Es sagte nichts über einen Zustand und hat damit ein Signal
      verbraucht, das überall sonst etwas bedeutet — das wiegt schwerer als
      die Uneinheitlichkeit auf diesem einen Bildschirm.
    · Jetzt trägt jede der sechs Kacheln dieselbe Bauweise: nacktes Zeichen in
      der eigenen Farbe auf der Platte, Zahl rechts, Beschriftung darunter. Die
      Listenfarbe steckt im Zeichen selbst, wie bei Geplant (Blau) und Alle
      (Oliv). Die leere Kachel unterscheidet sich nur noch durch das, was ihr
      FEHLT: die Zahl. Nebenbei ist auch der Rhythmus einer geworden — die
      Listen-Kacheln nutzten `gap: sm`, die Smart-Karten `gap: xs`.
    · **Die Lehre, teuer bezahlt:** v1.74.1 bis .3 waren drei Runden an
      derselben Kachel, in denen ich sie jedes Mal nur gegen ihre direkten
      NACHBARN gehalten und einen anderen Teil repariert habe (Material,
      Zeichenfarbe, Flächenfarbe). Die richtige Frage war nicht „sieht sie aus
      wie ihr Nachbar?", sondern **„was BEDEUTET dieses Gestaltungsmittel in
      dieser App?"**. Die hätte in einem Schritt zum Ziel geführt.
      Für die nächste Design-Rückmeldung: erst das Mittel in der ganzen App
      suchen, dann die Stelle ändern.

78. **Menschen sind feste Kontakte** (v1.75.0). Julian: „es wäre cool wenn man
    personen selbst anlegen könnte, nicht nur in einer aufgabe. Und diese dann
    eventuell auch aus dem ios adressbuch importieren kann. mit Telefonnummer
    etc. … Macht das sinn? Bitte denke das fertig."
    · **Das Henne-Ei-Problem, das ich in v1.73 gebaut hatte:** Menschen
      entstanden NUR als Nebenprodukt — man tippte einen Namen im Aufgaben-,
      Notiz- oder Termin-Editor. Und der Menschen-Abschnitt im Listen-Tab
      erschien erst, WENN es schon welche gab. Wer einen Menschen anlegen
      wollte, musste also erst eine Aufgabe erfinden. Jetzt steht der
      Abschnitt immer da, mit `NeuLink „Neuer Mensch"` neben der Inschrift —
      dieselbe Bauweise wie „Neuer Filter", also kein neues Muster.
    · **Kopie, kein Zeiger.** Der Import holt Name, erste Nummer und erste
      E-Mail und schreibt sie in Stoas eigene Felder. `Person.contactId` ist
      reine HERKUNFT — nichts liest je daraus nach. Das ist die Entscheidung,
      die den Rest trägt: Stoa überlebt eine entzogene Berechtigung, einen
      gelöschten Kontakt und ein neues iPhone. Der Preis ist ehrlich und steht
      im Editor: Änderungen im Adressbuch kommen nicht von selbst an.
    · **Kein Zugriff aufs Adressbuch.** `Contact.presentPicker()` (expo-contacts
      56) läuft AUSSERHALB der App und liefert nur den einen gewählten Eintrag
      zurück — es braucht dafür keine Kontakte-Berechtigung für das ganze Buch.
      Der Assistent kommt an diesen Weg nicht heran; er darf Menschen weiterhin
      nur per Namen anlegen, nach Bestätigungstipp. Der `contactsPermission`-Text
      in `app.json` ist trotzdem gesetzt, falls iOS ihn je zeigt.
    · **Telefon und E-Mail sind Griffe, keine Zierde.** Auf dem Personen-Screen
      sind sie tippbare Chips (`tel:` / `mailto:`). Damit ist die wartende
      Aufgabe genau EINEN Tipp vom Anruf entfernt — das ist der eigentliche
      Gewinn, nicht die gespeicherte Nummer.
    · **Nebenbefund beim Fertigdenken:** Menschen waren seit v1.74.0 zwar an
      Termine hängbar, aber nur beim BEARBEITEN eines gesicherten Termins —
      beim Anlegen fehlte der Block, weil es noch keine `eventId` gab, an die
      `event_people` hätte hängen können. `EventMenschen` arbeitet jetzt
      wahlweise gegen eine `eventId` ODER gegen `gewaehlt`/`onGewaehlt`; der
      Editor sammelt die Auswahl und verknüpft sie im `onSuccess` des
      Anlegens. Wer „Termin mit X" denkt, kann das jetzt in einem Zug tun.
    · Migrationen: `people.phone`, `people.email`, `people.contact_id` per
      ALTER; das Backup schreibt und liest sie und kommt mit älteren Backups
      klar (fehlende Felder werden `null`, nicht `undefined`).
    · Verifikation: 507 Tests, tsc sauber, eslint 28 Warnungen/0 Fehler,
      21 Playwright-Touren grün (neu: `kontakt.mjs`). **Ehrlich dazu:** der
      Adressbuch-Import selbst ist im Web nicht prüfbar — Apples Auswahl gibt
      es dort nicht. Die Tour prüft deshalb nur, dass der Knopf ohne
      Adressbuch GAR NICHT erscheint; testbar gemacht ist stattdessen
      `kontaktName()` als reine Funktion (ein Kontakt ohne Namen darf keinen
      Menschen „undefined undefined" erzeugen). Auf dem Gerät zu prüfen bleibt:
      der Import selbst und der „Wer ist dabei"-Block beim Anlegen eines
      Termins.

79. **„Person" statt „Mensch" — und was der Gleichwertigkeits-Test zutage
    förderte** (v1.76.0). Julian: „kann man Personen trotzdem direkt in Aufgaben
    und Terminen anlegen? sollte man das entfernen für eine bessere Übersicht?
    … außerdem glaube ich, dass ich den Ausdruck ‚Person' besser finde als
    ‚Mensch'."
    · **Der schnelle Weg bleibt.** Der Fehler war nie, DASS es ihn gibt, sondern
      dass er bis v1.74 der EINZIGE war. Ihn jetzt zu streichen hieße, den Zwang
      nur umzudrehen: statt „erfinde eine Aufgabe, um eine Person anzulegen"
      dann „verlasse die Aufgabe, um eine Person anzulegen" — und wer das nicht
      tut, tippt den Namen stattdessen in den Titel, womit die Dimension tot ist.
    · **Die Wortgleichheit war das eigentliche Problem:** „Neuer Mensch" hieß
      zwei verschiedene Dinge — im Listen-Tab ein Weg, der einen Editor öffnet,
      im Aufgaben-Editor ein Feld, das SOFORT anlegt. Beide Felder heißen jetzt
      „Name — direkt anlegen"; sie sagen damit, was passiert.
    · **Umbenennung Mensch → Person**, durchgängig: sichtbare Texte,
      `accessibilityLabels`, Kommentare, Bezeichner (`EventMenschen.tsx` →
      `EventPersonen.tsx`, `neueMenschen`, `hatMensch`), Tests und Touren. Der
      Datenlayer hieß immer schon `Person` — die App spricht jetzt dieselbe
      Sprache wie ihr Code. Achtung beim Nachziehen: „der Mensch" ist männlich,
      „die Person" weiblich; die mechanische Ersetzung hinterließ ein Dutzend
      falscher Pronomen („EIN Person, auch wenn ER …"), die einzeln
      nachgezogen werden mussten. Als Leitplanke jetzt in `AGENTS.md`.
    · **Der Audit fand drei echte Unterschiede** zwischen den zwei Wegen:
      1. `EventPersonen` zeigte die Notiz NICHT — ausgerechnet dort, wo man
         mehrere anhakt, fehlte das, was zwei Annas unterscheidet. Ergänzt.
      2. `EventPersonen` sortierte „wer dabei ist, steht oben" — aber `dabei`
         ändert sich beim Anhaken, also sprang die Zeile unter dem Finger nach
         oben und beim Lösen zurück. Zweimal dieselbe Zeile zu treffen war
         unmöglich. Die Sortierung ist RAUS: eine Ordnung überall, die aus
         `usePeople()`. Das Häkchen sagt ohnehin, wer dabei ist.
         (Erster Anlauf war ein eingefrorenes `useRef` — das kostete vier
         `react-hooks/refs`-Warnungen für eine Ordnung, die niemand vermisst.
         Wenn eine Regel schreit, ist meist der Plan falsch, nicht die Regel.)
      3. Die tragende Behauptung des Audits — „der schnelle Weg ist keine
         Sackgasse, weil derselbe Name später dieselbe Person FINDET und
         angereichert wird" — steckte ungetestet in einem Hook. Sie liegt jetzt
         als `lib/personMerge.ts` (`findePerson`, `personNachtrag`) daneben, mit
         neun Tests. Eine Behauptung, die eine Architektur trägt, gehört geprüft.
    · **Was NICHT gleichwertig ist, und bleibt:** der schnelle Weg legt nur
      einen Namen an — kein Telefon, keine E-Mail, kein Adressbuch. Das ist
      keine Nachlässigkeit, sondern erzwungen: `PersonEditorSheet` ist ein
      BottomSheet, der Aufgaben-Editor ebenfalls, und ein Sheet im Sheet ist
      genau die Absturzklasse aus §8.54/§8.71. Getragen wird die Asymmetrie von
      `personNachtrag`: was schnell entstand, wird später angereichert statt
      verdoppelt.
    · Verifikation: 516 Tests, tsc sauber, eslint 28/0, 21 Touren grün
      (`kontakt.mjs` um Schritt 5 erweitert: derselbe Name in anderer
      Schreibweise legt KEINE zweite Person an). **Ehrlich:** die beiden
      Änderungen an `EventPersonen` sind im Web nicht prüfbar — der
      Termin-Editor braucht einen echten Gerätekalender.

80. **Das Zuordnungs-Feld sucht, bevor es anlegt** (v1.77.0). Julian, mit Blick
    auf acht Namen im Aufgaben-Editor: „außerdem sollte man beim Hinzufügen nach
    Personen suchen können, da es sonst schnell unübersichtlich werden kann."
    · **Kein zweites Feld.** Das vorhandene Eingabefeld bekam einen zweiten
      Beruf: was man tippt, engt zuerst die Liste ein; angelegt wird erst auf
      Tipp aufs Plus. Ein eigenes Suchfeld daneben wäre ein ZWEITES Feld für
      dieselbe Frage („wen meinst du?") gewesen — genau so werden Oberflächen
      voll. Der Platzhalter sagt jetzt beides: „Suchen oder neuen Namen tippen".
    · Gesucht wird in Name UND Notiz, wie im Suche-Tab: „Dachdecker" findet
      Herrn Brandt auch dann, wenn einem gerade nur einfällt, WAS er ist.
    · **Gekürzt statt gescrollt:** ungefiltert stehen höchstens sechs Namen da,
      darunter „… und N weitere — tippe einen Namen". Wer GEWÄHLT ist, bleibt
      dabei immer sichtbar (`kuerzePersonen`) — sonst könnte man ihn nicht mehr
      lösen, und das wäre eine verlorene Funktion, keine aufgeräumte.
    · Findet die Suche nichts, steht dort ein Satz statt einer Leere: „Niemand
      mit diesem Namen — mit dem Plus legst du ihn an." Die leere Liste ist
      damit kein Fehler, sondern das Angebot.
    · Beide Blöcke (`PersonWahl`, `EventPersonen`) tragen dasselbe; die Logik
      liegt als `filterPersonen`/`kuerzePersonen` in `lib/personMerge.ts`.
    · Verifikation: 525 Tests (neun neue für die zwei Funktionen), tsc sauber,
      eslint 28/0, 22 Touren grün (neu: `suchen.mjs` mit acht Namen).

81. **Aufräumen ohne Funktionsverlust** (v1.78.0). Julian: „setze das alles um.
    und außerdem: wenn man bei Listen auf ‚Alle' geht und dann Erledigt
    aufklappt, sieht man alle jemals erledigten Aufgaben untereinander."
    · **Der Listen-Tab zeigte seine Listen nicht mehr.** Das Personen-Panel
      stand ÜBER dem Listen-Gitter und wuchs unbegrenzt; bei acht Personen war
      genau das unter der Falz, wonach der Tab benannt ist. Jetzt: höchstens
      DREI Personen, geordnet nach dem, was bei ihnen liegt (`ordnePersonen` —
      Wartendes wiegt schwerer als Offenes), darunter eine Zeile „Alle
      Personen · N" auf den neuen Bildschirm `/personen` (mit demselben
      Suchfeld wie im Zuordnungs-Block).
    · **Die Falle dabei, fast hineingelaufen:** der erste Entwurf zeigte NUR
      Personen mit Last. Sehr aufgeräumt — aber wer eine Person anlegt und ihr
      noch nichts zugeordnet hat, sieht sie danach nicht mehr. Man legt sie an
      und sie ist weg. Deshalb wird nicht gefiltert, sondern geordnet: unter
      den Stillen steht die JÜNGSTE oben, damit die gerade angelegte sichtbar
      ist. Aufräumen darf nie heißen, dass etwas verschwindet, das man gerade
      selbst gemacht hat.
    · **Die Suche zeigte acht Bereichs-Chips, bevor man getippt hatte** — eine
      scrollende Reihe über einem leeren Bildschirm, die nichts sagte außer
      „es gibt Bereiche". Jetzt erscheinen sie erst NACH der Eingabe, nur für
      Bereiche mit Treffern, mit deren Anzahl („Aufgaben 3"). Bleibt nur ein
      Bereich übrig, entfällt auch die Reihe. Dafür mussten die Trefferlisten
      vom Bereichsfilter entkoppelt werden: erst suchen, dann filtern.
    · **Der Aufgaben-Editor hatte sieben aufklappbare Zeilen**, drei davon
      selten. Zeitraum, Warten auf, Wiederholung und Flagge liegen jetzt hinter
      „Mehr" — aber NUR solange sie leer sind. Eine gesetzte Wiederholung hinter
      einem Aufklapper zu verstecken hieße, sie zu verlieren. Für die normale
      Aufgabe bleiben drei Zeilen: Fällig, Person, Mehr.
    · **Erledigt** (Julians Fund): das 30-Tage-Fenster gab es schon, aber in
      „Alle" werden daraus dreistellige Zahlen, und man scrollt an hundert
      abgehakten Zeilen vorbei. Jetzt höchstens 15, darunter „… und N weitere
      aus den letzten 30 Tagen — über die Suche zu finden" (die Suche führt
      Erledigte ausdrücklich mit, sonst wäre der Satz gelogen). Auf dem
      Personen-Bildschirm ist der Abschnitt zusätzlich eingeklappt.
    · Neue reine Funktionen mit Tests: `ordnePersonen` in `lib/personen.ts`
      (aus `personMerge.ts` umbenannt — das Modul beantwortet inzwischen mehr
      als „wer ist gemeint") und `kuerzeErledigte` in `lib/taskLogic.ts`. Die
      Zählung „was liegt bei wem" liegt als `usePersonenLast()` an EINER Stelle,
      weil sie jetzt zwei Bildschirme speist.
    · **Fallstrick für Touren:** `chips.mjs` prüfte die GEOMETRIE der alten
      Reihe und musste neu geschrieben werden. Beim Messen bitte daran denken,
      dass Playwrights `fill()` den waagerechten Behälter mitscrollt — die
      erste Messung sah wie ein Layout-Fehler aus (`left: -23` statt `24`) und
      war nur ein Scroll-Stand. Vier weitere Touren mussten „Mehr" aufklappen.
    · Verifikation: 533 Tests, tsc sauber, eslint 28/0, 23 Touren grün.
      (`bilder73.mjs` ist ein alter Screenshot-Helfer aus v1.73, kein Prüfstück
      — er läuft seit Längerem nicht mehr durch und gehört nicht zur Suite.)

82. **Zwei falsche Aussagen, gefunden beim Nachschauen** (v1.78.1).
    · Die Zähl-Zeile im Suche-Tab endete auf „durchsuchbar" und nannte drei von
      sieben Bereichen — Personen, Dokumente, Chats und die Abendbetrachtung
      fehlten, obwohl die Suche sie führt. Sie sagt jetzt nur noch, WIE VIEL da
      ist; was durchsucht wird, steht ohnehin im leeren Zustand darunter.
    · Der Datei-Kopf von `personen.tsx` beschrieb einen Entwurf, den ich in
      derselben Sitzung wieder verworfen hatte („zeigt nur noch die, bei denen
      etwas liegt"). Ein Kommentar, der einen nicht gebauten Zustand behauptet,
      ist schlimmer als keiner — die nächste Sitzung baut darauf auf. **Merke:
      nach einem Rückbau die Kommentare mitziehen, nicht nur den Code.**

83. **Der stille Verlust beim Termin-Anlegen** (v1.78.2). Ein gezielter
    Debugging-Durchgang durch alles, was seit v1.72 dazugekommen ist.
    · **Der Fund, teuer und unsichtbar:** wer beim ANLEGEN eines Termins
      Personen anhakte, verlor sie. Die Verknüpfung hing an einem `onSuccess`,
      das `mutate()` mitbekam — und TanStack Query ruft solche Callbacks nur,
      **solange der Beobachter noch Zuhörer hat.** Nachgelesen in der
      installierten Quelle, nicht aus dem Gedächtnis:
      `mutationObserver.js:77` — `if (this.#mutateOptions && this.hasListeners())`.
      Das Sheet schließt sich unmittelbar nach `mutate()`, verliert dabei seine
      Zuhörer, und die Personen wurden nie angehängt. Kein Fehler, keine
      Meldung — die Auswahl war einfach weg.
      **Warum es niemand gemerkt hat:** genau dieser Weg braucht einen echten
      Gerätekalender und ist im Web strukturell nicht prüfbar. Er stand seit
      v1.75.0 als „auf dem Gerät ungeprüft" in den offenen Fäden.
      **Die Behebung:** das Verknüpfen wandert in die `mutationFn` von
      `useCreateEvent` (neuer Parameter `personIds`). Was dort steht, läuft zu
      Ende, egal was mit der Komponente passiert.
      **Die Regel daraus:** Arbeit, die nach einer Mutation noch passieren muss,
      gehört in die `mutationFn` oder in das `onSuccess` des HOOKS — nie in das
      Callback von `mutate()`, wenn der Aufrufer sich gleich darauf schließt.
    · Dieselbe Falle geprüft an allen zehn übrigen Stellen mit
      `mutate(…, { onSuccess })`: neun sind unbedenklich (die Komponente bleibt
      stehen oder navigiert erst IM Callback). Die zehnte war das ungenutzte
      `onSaved` des `PersonEditorSheet` — ein Versprechen, das die Komponente
      nicht halten kann; es steht jetzt unter Beobachtung, weil es niemand ruft.
    · **Zweiter Fund:** die neuen Bereichs-Zahlen der Suche zählten nur bis zur
      Anzeige-Kappung mit („Notizen 30", obwohl 87 passen). Die Kappung sitzt
      jetzt beim Ableiten statt im Memo; gezeigt wird unverändert dieselbe Menge.
    · **Zwei Verdachtsfälle ausgeräumt statt behoben** (wichtig, damit sie
      niemand erneut „repariert"): `usePersonenLast` zählt scheinbar gelöschte
      Aufgaben mit — tut es nicht, `useTasks()` filtert sie schon weg. Und
      wartende Aufgaben klingeln scheinbar weiter — tun sie nicht,
      `selectNotificationWindow` schließt sie ausdrücklich aus.
    · **Bekannt, aber bewusst NICHT behoben:** löscht man einen Termin, bleiben
      seine `event_people`-Zeilen liegen. Kein sichtbarer Schaden (die Termine
      sind weg, die Zeilen finden nichts mehr), und eine saubere Behebung
      bräuchte eine Schonfrist wie bei `orphanDocuments` — EventKit-IDs
      flackern bei Sync-Wechseln, sofortiges Löschen wäre der schlimmere
      Fehler. Steht als offener Faden.
    · Verifikation: 533 Tests, tsc sauber, eslint 28/0, 23 Touren grün.

84. **Stoa als Web-App** (v1.79.0), gedacht für `stoa.senklot.at` auf einem
    Apache-Webspace. Bau: `npm run build:web` → `stoa-web.zip`.
    · **Der Web-Bestand ist nicht mehr In-Memory.** `data/web/` hält ihn in
      IndexedDB, ohne Zwischenspeicher im Modul — sonst überschriebe ein
      zweiter Tab den ersten. Ältere Einträge hier, die „im Web überlebt
      nichts ein Neuladen" sagen, gelten nicht mehr. Touren, die einen leeren
      Bestand erwarten, brauchen einen frischen Browser-Kontext.
    · **Eigener Kalender im Web** hinter `deviceCalendar.ts`; damit ist auch der
      Termin-Editor erstmals im Browser prüfbar (EventKit selbst weiter nicht).
      Web-Termine stehen als `webEvents` im Backup. Das iPhone übernimmt sie
      nicht, und ein iPhone-Backup enthält keine Termine — grundsätzlich, sie
      gehören dort dem Gerätekalender.
    · Fotos/Dokumente sind Blobs mit der URI `stoa-datei:<id>.<ext>`; anzeigen
      immer über `<StoredImage>`/`useStoredUri`.
    · Bewusst nicht im Browser: Mitteilungen zur Uhrzeit (bräuchten einen
      Push-Server), Diktat (Browser schicken den Ton an ihren Hersteller —
      der Mikrofon-Knopf erscheint nur noch mit `__stoaDictationDemo`, gesetzt
      VOR dem Laden) und ein Abgleich mit dem iPhone (bräuchte ein Backend).
    · `public/.htaccess` trägt die Content-Security-Policy. Wer eine neue fremde
      Adresse anspricht, muss sie dort eintragen, sonst geht es nur lokal.
    · Geprüft in Chromium gegen einen echten Apache (Neuladen, Fotos, Backup in
      leeren Browser, offline, CSP). Offen: Safari auf dem iPhone.

85. **Web-App durchgesehen und vervollständigt** (v1.80.0). Jeder Fehler wurde
    erst am ausgelieferten Stand nachgewiesen, dann behoben.
    · **Betrifft auch das iPhone:** `const today = todayStr()` im Render blieb
      nach Mitternacht auf gestern. Datum und Uhr kommen jetzt aus
      `useToday()`/`useNow()` — im Render nie wieder `todayStr()` direkt.
      Zurück-Knöpfe gehen über `zurueck(router)` (sonst tot nach Deep-Link),
      Speicherfehler meldet der `MutationCache` in der `UndoBar` (`melde`).
    · **Schließen des Tabs:** IndexedDB wird dabei nicht mehr fertig. Offene
      Entwürfe stehen synchron in localStorage (`rettung.ts`) und werden beim
      Start nachgetragen, bevor irgendetwas gezeichnet wird.
    · **Mehrere Tabs:** `BroadcastChannel` für Daten, `storage`-Ereignis für die
      Einstellungen (der Block wurde sonst vom zweiten Tab überschrieben).
    · **Wiederherstellen im Web ist EINE Transaktion** (`ersetzeZusammen`). Ein
      geworfener Fehler bricht eine IndexedDB-Transaktion nicht ab — deshalb
      `abbrechenBeiFehler`.
    · **Mitteilungen im Web** (`webMitteilungen.ts`) nur, solange die App offen
      ist; sonst bräuchte es einen Push-Server.
    · **Termine:** „Sichern" am iPhone legt eine Abschrift des Kalenders bei (ein
      Jahr zurück, zwei voraus). Serien: jede Instanz hat eine eigene `id`, die
      Anhänge hängen an `serie`. Aufs iPhone zurück schreibt Stoa nie; aus dem
      Web führt der Weg über die Kalender-Datei (`ics.ts`).
    · `overflow: hidden` ist im Browser verschiebbar; `Screen` nutzt `clip`.
    · Die https-Umleitung steht in `webStart.ts`, nicht in der `.htaccess`
      (Schleifengefahr hinter einem Verteiler). `assets/node_modules/` heißt im
      Bau `assets/pakete/`, weil manche FTP-Programme den Namen auslassen.
    · Offen: Safari/iPhone als Web-App; am iPhone die Kalender-Abschrift.

86. **Web-App mit Konto, Abgleich und Auslieferung** (v1.81.0). Betrifft NUR das
    Web; das iPhone bleibt lokal. Ersetzt aus §84/85: ZIP, `.htaccess`, „kein
    Konto" und „Mitteilungen nur, solange offen". Zuerst auf Supabase gebaut
    (siehe git), vor dem ersten Einsatz auf Firebase umgestellt: dort war kein
    Gratis-Projekt mehr frei.
    · **Firestore ist die Quelle, IndexedDB die Arbeitskopie** (je Konto eine
      eigene Datenbank `stoa-<id>`). Jede Änderung landet in derselben
      Transaktion im Ausgangskorb (`ausgang`), `abgleich.ts` trägt sie hinüber.
      Wer eine neue Ablage anlegt: `ABLAGEN` in `idb.ts` UND in
      `functions/src/bestand.ts` — `pruefen:server` vergleicht beide.
    · **Zusammengeführt wird feldweise auf dem Server** (`bestand.ts`). Fließtext,
      den zwei Geräte zugleich geändert haben, behält beide Fassungen. Löschen
      gewinnt gegen Ändern, Neuanlegen gegen Löschen.
    · **Geschrieben wird nur über die Function `aendern`**, nie direkt: der
      Stand-Zähler darf keine Lücke haben, sonst übersieht ein Gerät etwas.
    · Inhalte liegen als JSON-Text (Firestore kann keine Listen in Listen),
      ab 700 KB gepackt (ein Dokument fasst 1 MB).
    · **Lesen immer mit `getDocsFromServer`.** `getDocs` antwortet offline still
      mit „nichts da".
    · **Dateien gehen vor den Einträgen hinüber**, die auf sie zeigen, und kommen
      erst auf Abruf herunter. Der Eimer braucht dafür CORS (setzt
      `firebase-einstellen.mjs`; der Emulator merkt nicht, wenn es fehlt).
    · **Mitteilungen:** Die App rechnet den Plan (60 Tage) und legt ihn ab, EIN
      Dokument je Konto; `mitteilungen` verschickt jede Minute. Das
      VAPID-Paar entsteht beim ersten Aufruf selbst.
    · **`networkMode: 'always'`** im QueryClient ist Pflicht: die Vorgabe hält
      offline jede Mutation zurück.
    · **Der Gemini-Schlüssel** verlässt das Gerät nicht (`einstellungenKonto.ts`).
    · **Registrierung:** aus, bei jeder Auslieferung gesetzt und durch einen
      echten Versuch nachgeprüft. Der Emulator kennt den Schalter NICHT — dort
      gelingt `signUp` immer.
    · Wird ein Nutzer in der Konsole gelöscht, räumt `nachtputz` seinen Bestand.
    · **Harnisch:** jeder Browser-Kontext braucht ein eigenes Testkonto — geteilt
      gleichen sie sich gegenseitig ab, und die Proben werden wahllos rot.
    · **Der erste Lauf hat Senklot überschrieben** (28.12.2026): im Secret stand
      der Schlüssel von dessen Projekt. Seither prüft `firebase-einstellen.mjs`
      vor jeder Änderung, ob das Projekt Stoa gehört. Diese Sperre bleibt.
    · Offen: Safari/iPhone (Push dort nur vom Home-Bildschirm aus).

87. **Stoa im Senklot-Design** (v1.82.0). Wunsch des Nutzers, ersetzt Marmor,
    Tempel und Cormorant vollständig.
    · **Listenfarben wurden nicht umgeschrieben.** In den Daten stehen weiter
      die alten Hexwerte als Kennung; `LISTEN_TON` übersetzt sie je Farbsatz.
      So bleiben Backups und iPhone-Bestände gültig.
    · **`useListenTon` liegt nicht in `listMeta.ts`:** das zöge Reanimated in
      Module, die auch Jest lädt.
    · **Eigene Schriften kennen kein `fontWeight` und kein `fontStyle`:** jeder
      Schnitt ist eine eigene Familie, `Type` und `TextInput` übersetzen.
    · **Raster im Web:** jedes SVG-Muster braucht eine eigene Kennung, denn
      verdeckte Bildschirme bleiben im Baum, und der Browser zeichnet kein
      Muster aus einem ausgeblendeten SVG.
    · Ab 760 px gibt es keine Reiter mehr, sondern `menuitem` in der Leiste —
      Browserproben müssen beides kennen.
    · Nebenbei behoben: verwaiste „Wer ist dabei“-Zeilen am iPhone räumt der
      Sweep jetzt mit derselben Schonfrist wie Dokumente (offener Faden §8.83).
    · Offen: neues Design am echten iPhone (Build „iOS IPA“ nur von Hand).

88. **Fenster, Wischen und Leiste oben im Browser** (v1.83.0). Rückmeldung vom
    iPhone mit Bildern: Fenster ruckeln und lassen Lücken über der Tastatur, die
    Wischaktionen sind unschön, der Balken oben ist dunkel trotz „Hell“.
    · **Tastatur (`lib/tastatur.web.ts`):** Safari legt sie über die Seite und
      schiebt diese hoch. Stoa setzt stattdessen `--tastatur` am <html>, `#root`
      und Fenster enden darüber. Die Höhe wird beim Antippen aus dem letzten Mal
      angenommen, weil Safari sie erst am Ende meldet.
    · **`BottomSheet.web.tsx` / `Vollbild.web.tsx`:** Bewegung über Web Animations
      statt RNW-Modal; hinaus fährt ein Abbild (`lib/fensterfahrt.ts`), weil die
      Aufrufer ein geschlossenes Fenster sofort herausnehmen. Die iPhone-Fassung
      von `BottomSheet` ist unverändert.
    · **`Wischzeile`** ersetzt sieben Kopien von ReanimatedSwipeable, `.web` mit
      eigener Geste, iPhone weiter mit ReanimatedSwipeable (friction 1).
    · **Kein `keyboardDismissMode` im Web:** RNW klappt damit bei jedem Rollen zu,
      auch wenn nur der Inhalt nachrückt. Stattdessen `rollenKlapptZu`.
    · **`public/farbe.js`** setzt Leiste und Seitengrund nach der Wahl in Stoa,
      vor dem ersten Bild; danach der ThemeProvider.
    · Offen: alles davon am echten iPhone; geprüft ist mit nachgestellter
      Tastatur (`visualViewport`) in Chromium.

89. **Audit: Verknüpfungen führen ans Ziel, nichts verschwindet still**
    (v1.84.0). Auftrag: alle Funktionen auf Fehler und Lücken durchsehen, alles
    nativ verknüpfen. Grundsatz dabei: eine Verknüpfung, die man sieht, führt
    irgendwohin; neue Beziehungsarten sind Vorschläge und nicht gebaut.
    · **Termin hat eine Adresse** (`/termin/[id]?tag=`): Suche, Person, Notiz,
      Chat, Aufgabe, Foto und Dokument führen dorthin. `tag` wählt bei Serien
      das Vorkommen. Immer über `terminWeg()`, iOS-Kennungen enthalten `/`.
    · **`Verweise`** (Notiz, Chat): Antippen öffnet, nur ✕ löst, mit
      Rückgängig. Vorher löste der ganze Chip.
    · **`useUebernehmen`**: EINE Verdrahtung für Vorschläge des Assistenten in
      allen fünf Bildschirmen. Zurücknehmen legt Notizen in den Papierkorb —
      vorher waren sie endgültig weg. Neues erbt Liste, Person und Termin.
    · **`anTerminen`/`Angehaengt`**: Aufgaben stehen auf „Heute" und im Kalender
      gleich unter ihrem Termin, die Bilanz zählt sie mit. Mit eigenem anderen
      Datum bleiben sie an ihrem Tag.
    · **Bögen**: Schließen mit Änderungen bietet „Rückgängig" an
      (`useEntwurf`); wer aus dem Bogen einer Verknüpfung folgt, sichert vorher.
      Beginn verschieben nimmt das Ende mit, über Nacht geht.
    · **Wiederholungen** setzen beim Abhaken ihre Schritte zurück; Rückgängig
      stellt den ganzen Stand her. Ein neues Datum räumt eine widersprechende
      Lebensspanne auf (`mitNeuemDatum`).
    · **Reihenfolge von Hand** gilt jetzt wirklich, „Wieder nach Datum ordnen"
      führt zurück. „Geplant" zeigt Überfälliges eigens und hat wie „Alle" eine
      Zeile zum Erfassen.
    · **Abendbetrachtung** im Journal und ein angefangener Checklisten-Punkt
      sichern sich beim Verlassen. Nie beschriebene Notizen und Chats räumen
      sich selbst weg.
    · **Filter** lassen sich ändern, umbenennen und zurückholen. Suche findet
      Termine (±1 Jahr) und Projektziele. Dokumente fragen vor dem Löschen.
    · **„+1 Std"** auf dem iPhone überlebt das Neuplanen (eigene Ablage).
    · Eine Aufgabe, deren Liste fort ist, kommt in der Standardliste zurück.
    Ein gelöschter Termin löst seine Verknüpfungen; Aufgaben, Notizen und Chats
    bleiben.

90. **Bewegung: weicher, wo sie etwas erklärt; sonst keine** (v1.85.0).
    · **`Zeile`** (`Zeile.web.tsx`): Kommt in einer Liste etwas dazu, geht sein
      Platz auf; geht etwas, bleibt an seiner Stelle kurz ein Abbild und geht zu.
      Nur in einem Abschnitt, der schon steht (`data-bereit`), und bei höchstens
      zwölf auf einmal — Laden ist keine Handlung. Geht ein ganzer Abschnitt,
      bewegt sich nur er. Das Abbild ist `inert` und `aria-hidden`.
    · **Abhaken:** Der Haken steht im selben Moment, gespeichert wird sofort; die
      Zeile bleibt noch 300 ms stehen, bevor sie weitergeht. Ein zweiter Tipp
      währenddessen zählt nicht. Scheitert das Speichern, geht der Haken zurück.
    · **`Klapp`** für alles, was sich auf Tippen öffnet. In einem Fenster wächst
      das Blatt über dieselbe Zeit mit (`blatthoehe.ts`); kommt oder geht dabei
      die Tastatur, hat sie Vorrang.
    · **Seitenwechsel im Browser** (`Seitenfahrt.web.tsx`): kurz von rechts, beim
      Zurückgehen von links. Wischt man in Safari vom Rand, hat der Browser schon
      bewegt, dann nichts (`fahrt.ts`). Reiter wechseln weiter sofort.
    · **Druckpunkt, Reveal, Appear, PopIn** zeichnet im Browser der Browser selbst
      (CSS/WAAPI) statt Bild für Bild JavaScript. Seiten stehen nach 260 statt
      520 ms. Meldungen gehen weich, statt zu verschwinden.
    · Monatsgitter geht mit dem Finger mit; „Heute" blättert in die richtige
      Richtung.
    · Nebenbei behoben: Die Messlatte auf „Heute" zählte Erledigtes unter Terminen
      nicht mit. Blätter ließen sich nach dem Wischen seitlich verschieben
      (`overflow: clip` statt `hidden`).
    · **iPhone-App:** Haken, kürzere Einblendungen, Meldungen, Monatsgitter und
      Klappbereiche; Zeilen rücken dort ohne Bewegung nach. Die Layout-Bewegungen
      von reanimated greifen tief in die native Schicht, ein Absturz wäre ohne
      Gerät nicht zu finden.

91. **Der Assistent: schneller da, verlässlicher, genauer** (v1.86.0).
    · **Zwei Dateien statt einer:** `gemini.ts` ist der Weg zu Google (Modelle,
      Fristen, Überlast, Abriss, Fehlertexte), `assistant.ts` der Inhalt (Regeln,
      Vorschläge, Nachsehen). Ganze Abläufe laufen in den Tests gegen
      `geminiAttrappe.ts` — ohne Schlüssel und ohne Netz.
    · **Modellwahl:** Gescheitert → sofort das nächste. Schweigt eins, läuft das
      nächste nebenher (höchstens zwei), und wer zuerst spricht, gewinnt. Ein
      leeres Kontingent gilt je Modell und wird gemerkt. Lite bleibt Rückfall.
    · **Abriss:** Ohne Googles Schlusszeichen (`finishReason`) gilt eine Antwort
      als abgerissen und wird neu geholt; `onNeu` leert, was schon dastand.
      Attrappen brauchen deshalb ein `finishReason`.
    · **400:** Statt aufzugeben, fragt `zuschneiden` stufenweise schlichter: ohne
      Denkstufe, ohne Schema, ohne Werkzeuge.
    · **Vorschläge sind ein Funktionsaufruf** (`vorschlagen`, Modus VALIDATED),
      kein JSON im Text mehr. Was ein Feld bedeutet, steht im Schema, nicht im
      Prompt. Im Verlauf liegt weiter der `stoa-aktionen`-Block, alte Chats bleiben
      lesbar. Erfundene Kürzel, Listen und Daten gehen EINMAL ans Modell zurück.
    · **Was vorn steht, bleibt gleich:** Uhrzeit und Überblick hängen an der
      letzten Nachricht, nicht an den Regeln. Dazu zwei Wochen Kalender mit
      Wochentag, damit das Modell nicht im Kopf rechnet.
    · **Wissen im Moment der Frage** (`useAssistentWissen`): 35 Tage überall (die
      Zeile kannte nur sechs) und neue Werkzeuge `termine_suchen`,
      `notizen_suchen`. Weiter nur lesend, die Abendbetrachtung bleibt außen vor.
    · **Änderungen können mehr:** Wiederholung, Notiz und Schritte ergänzen.
      Angehängt wird, überschrieben nie.
    · **Anhalten** an jedem Einstieg. `starteLauf` bindet Text, Ergebnis und
      Abbruch an GENAU eine Anfrage — eine überholte schreibt nichts mehr.
    · **Bilder im Browser** gehen auf 2048 px verkleinert hinaus.
    · **Grenzen:** Geprüft gegen ein nachgestelltes Google; die Form der Anfrage
      zusätzlich gegen den echten Dienst (er prüft sie VOR dem Schlüssel). Wie gut
      und schnell die Modelle antworten, zeigt nur der Alltag. Das Gratis-Kontingent
      setzt Google. Bestehende Termine ändert er seit v1.87.0.

92. **Der Assistent arbeitet im Bestand** (v1.87.0).
    · **Was er jetzt kann:** Termine verschieben, umbenennen, absagen, Personen
      daran ändern; Notizen ergänzen, umschreiben, Stellen ersetzen, Punkte
      abhaken, anheften, umhängen; Listen und Projekte umbenennen, abschließen,
      wegräumen; Personen anlegen und ergänzen; bei Aufgaben alle Felder des
      Editors. Alles als Karte, alles mit „Rückgängig“.
    · **Kürzel** (`aenderungen.ts`): Termine `T-…`, Notizen `N-…`, stets aus der
      Kennung gerechnet. `mitBezug` heftet beim Antworten das wirkliche Ziel an
      die Karte (`bezug`) — ein Bezug aus dem Modell gilt nie. Unbekanntes, nur
      Lesbares und Ungelesenes geht EINMAL ans Modell zurück und fällt dann weg.
    · **Eine Notiz ganz neu schreiben** darf er nur, wenn er sie gelesen hat, und
      nur auf dem Stand von damals (`stand`). Hat sie sich inzwischen geändert,
      bleibt sie, wie sie ist, und die Quittung sagt es.
    · **Übernehmen ist ganz oder gar nicht:** scheitert ein Schritt, nimmt
      `beiFehler` das schon Geschriebene zurück. `ApplyUndo.schritte` läuft beim
      Zurücknehmen rückwärts und zuerst.
    · **Eine Karte, eine Datei:** `vorschlagZeilen.ts` liefert Zeilen und Auswahl
      für Zeile, Chat und Woche.
    · **Löschen von Hand** bietet bei Terminen und Listen jetzt ebenfalls
      „Rückgängig“. Im Web warten die Dateien der Dokumente dafür fünf Minuten
      (`dateiabfall`). Am iPhone legt EventKit den Termin neu an; Verknüpftes
      zieht auf die neue Kennung um.
    · **Die Weiche der Zeile** kennt auch „Sag … ab“, „Ergänz …“, „Schreib …
      dazu“, „Trag … ein“. Verben, die oft etwas draußen meinen („Räum die Küche
      auf“), zählen nur, wenn sie etwas aus Stoa nennen.
    · **Nebenbei behoben:** Der Notiz-Editor überschrieb, was der Chat gerade
      geändert hatte. „22 bis 2 Uhr“ wurde ein Termin von einer Stunde. Das Ende
      einer Wiederholung ging bei neuen Aufgaben verloren.
    · **Grenzen:** Abonnierte Kalender sind nur lesbar. Bei einer Serie gilt eine
      Änderung für das eine Mal — die ganze Serie umzuschreiben träfe auch
      Vergangenes. Endgültig löschen kann er nicht; nur ein abgesagter Termin
      verschwindet, denn der Kalender kennt keinen Papierkorb. Einstellungen,
      Fotos, Dokumente und Abendbetrachtung rührt er nicht an. EventKit ist ohne
      Gerät ungeprüft.

93. **Tastatur und Ruhe in der Bewegung** (v1.88.0). Meldung vom iPhone: in der
    Abendbetrachtung rutscht der Inhalt beim Aufgehen der Tastatur viel zu hoch,
    und manche Bewegungen wirken wackelig.
    · **Zu hoch gerollt:** `JournalCard` rief `scrollToEnd`, und das Ende lag samt
      Fußraum der ausgeblendeten Fußinsel weit über der Tastatur. Im Browser rückt
      jetzt allein `tastatur.web.ts` Felder ins Bild: nur so weit wie nötig, knapp
      über das, was sie verdeckt, und im selben Augenblick wie der Fokus (sonst
      schiebt Safari selbst). Was bei offener Tastatur weicht, steht als CSS unter
      `html[data-tastatur]` in `public/index.html` — nicht in React, sonst steht es
      ein Bild lang falsch. Am iPhone rechnet `Screen` den Fußraum ohne Insel.
    · **Felder wachsen im Browser mit** (`field-sizing`, sonst `feldhoehe.web.ts`).
      Vorher rollte der Anfang im 96 px hohen Feld aus dem Bild.
    · **`tastatur.web.ts` muss beim Start geladen werden** (`webStart.ts`). Es hing
      nur nebenbei an der Fußleiste; ohne Import horcht niemand.
    · **Federn:** die Tokens hießen überdämpft und schwangen bis 13 % über. Jetzt
      kritisch gedämpft, `motion.test.ts` hält es fest. Auswahl, Schieber, Blei und
      Pfeil laufen über `Gleitet` (Browser: CSS-Übergang).
    · **Raster:** liegt im Browser im Rollinhalt (`useRasterImInhalt`). Mitgerechnet
      hinkte es in Safari dem Inhalt nach.
    · **Druck:** Breites (ab 220 px) dunkelt im Browser ab, statt zu schrumpfen.
    · **Kalender:** kein Nachrücken beim Laden (`kalenderOhneFrage`,
      `keepPreviousData`), der neue Monat blitzt nicht mehr auf. Beim Kaltstart
      rückt keine Seite herein.
    · **Messen:** Lage je Bild NACH dem Zeichnen lesen (rAF, dann MessageChannel).
      Im rAF selbst sieht man das Layout vor dem ResizeObserver, also Sprünge, die
      niemand sieht. Safari am Gerät bleibt ungeprüft.

94. **iPhone-Kalender in der Web-App** (v1.89.0). Ein Browser kommt an EventKit
    nicht heran; der Kalender liegt aber auch bei iCloud, und dort lässt Apple mit
    einem app-spezifischen Passwort über CalDAV hinein. In beide Richtungen.
    · **Weg:** `KalenderKarte.web` → `icloud.web.ts` (Takt, Formen wie EventKit) →
      `icloudAbgleich.ts` (Kopie, offene Änderungen) → Function `icloud`
      (`functions/src/icloud.ts`, reicht nur durch) → Apple. Was in den Dateien
      steht, versteht allein `ical.ts` (ical.js, NICHT im iPhone-Bau).
    · **Nichts wegnehmen:** Geändert wird in der vorhandenen Datei und nur, was
      anders ist. Hinweise, Wiederholung und Zeitzone des iPhones bleiben.
    · **Offline und Konflikte:** `soll` ist der gewünschte Stand samt Schritten
      dorthin. Meldet Apple eine andere Fassung (412), gelten die Schritte für
      deren Stand. Hier gelöscht gewinnt; am iPhone gelöscht auch, mit Meldung.
      Was Apple endgültig ablehnt, kommt in den Stoa-Kalender.
    · **Kennung = UID.** Daran hängen Aufgaben, Notizen, Personen, Fotos; sie
      überleben Trennen und neu Verbinden. (EventKit am iPhone vergibt eigene.)
    · **Doppeltes** (Abschrift aus einem iPhone-Backup) geht nach jeder Runde im
      iPhone-Termin auf, Verknüpfungen ziehen um. Serien-Abschriften ebenso.
    · ⚠️ **React Query kopiert Termine** (structural sharing). Eine `WeakMap` nach
      `ev.native` fand sie nicht wieder: Löschen scheiterte nach jeder Änderung.
      Was zum Termin gehört, muss als Wert an ihm hängen.
    · **Passwort** nur in `icloud/{uid}`, für die App gesperrt. Pfade nur unter dem
      eigenen Kalenderordner, der Rechner steht fest (`*.icloud.com`).
    · **Grenzen, mit Grund:** Google/Outlook liegen nicht bei iCloud; abonnierte
      Kalender auch nicht. Termine mit Gästen nur lesen (Apple verschickte Mails).
      Bei Serien gilt eine Änderung dem einen Mal (Vergangenes bliebe sonst nicht
      stehen). Hinweise setzt weiter das iPhone.
    · **Geprüft** gegen `scripts/caldav-nachbau.mjs`. Ein echtes iCloud-Konto und
      Safari am Gerät stehen aus.
95. **iPhone-Termine fehlten, und Feiertage** (v1.90.0). Meldung des Nutzers mit
    echtem iCloud-Konto: Schreiben geht, Termine vom iPhone erscheinen nicht. Von
    hier aus nicht nachzustellen; gefunden und behoben wurde alles, was genau
    dieses Bild ergibt.
    · **Ein Termin verdeckte alle:** `bis()` rechnet Serien erst beim Anzeigen aus
      und warf bei Zusatzterminen als Zeitspanne oder leerem EXDATE. Jetzt räumt
      `ordnen` auf; was unverständlich bleibt, steht da als `unklar` (nur lesen,
      nie zurückschreiben).
    · **Zonen:** eine nur genannte TZID ohne VTIMEZONE galt als Ortszeit. Jetzt
      kommt die Beschreibung vom Browser (`zonenErgaenzen`).
    · **Holen:** leere Suche → PROPFIND, fehlt etwas im Paket → einzeln per GET,
      Steuerzeichen im XML fliegen hinaus. Abgehakt (Marke) wird ein Kalender erst,
      wenn wirklich alles da ist; `FASSUNG` hochzählen erzwingt eine volle Runde.
    · **Sichtbar:** die Karte nennt je Kalender die Zahl der Termine und den Grund,
      wenn etwas fehlt. „Bei iCloud ist er leer“ heißt: die Termine liegen
      woanders (Gmail, Outlook, „Auf meinem iPhone“).
    · **Feiertage:** die dreizehn gesetzlichen, gerechnet (`feiertage.ts`), keine
      Termine: Kalender, „Heute“, Suche, Überblick des Assistenten. Schalter in den
      Einstellungen. Karfreitag, 24. und 31. Dezember sind keine gesetzlichen.
96. **Google-Kalender zum Lesen** (v1.91.0). Die fehlenden Termine aus 95 lagen
    unter „Gmail“, nicht bei iCloud.
    · **Weg:** `GoogleKarte.web` → `google.web.ts` (Takt, Formen wie EventKit) →
      `googleAbos.ts` (Kopie) → Function `google` → die „Privatadresse im
      iCal-Format“. `googleFeed.ts` zerlegt die eine große Datei in Termine und
      rechnet nur aus, was im Zeitraum liegen kann.
    · ⚠️ **DTSTAMP ist bei Google die Uhrzeit des Abrufs.** Die Marke rechnet ihn
      heraus, sonst wäre alle fünf Minuten alles neu.
    · **Adresse** ist ein Schlüssel: nur in `google/{uid}`, für die App gesperrt.
      Abgefragt wird nur `calendar.google.com` und nur genau diese Pfadform.
    · **Kennung** kommt aus dem Kalender, nicht aus der Adresse: wird sie bei Google
      zurückgesetzt, bleibt es derselbe Kalender.
    · **Lange Serien** rechnete `ical.ts` immer ab dem ersten Mal aus. Bei 4 MB mit
      200 Serien dauerte die erste Ansicht 10 s, jetzt 1 s: tägliche und wöchentliche
      Regeln rücken in ganzen Schritten bis kurz vor den Zeitraum vor
      (`vorgerueckt`). Gilt auch für den iPhone-Kalender; der Test vergleicht jede
      Regel mit dem vollen Durchlauf.
    · **Nach dem Verbinden** lag die Karte oberhalb des Bildschirms, weil die Maske
      zuklappt. `insBild.web.ts` holt sie zurück, auch beim iPhone-Kalender.
    · **Grenze, mit Grund:** nur lesen. Googles CalDAV und API verlangen OAuth, das
      heißt einen eigenen Client in der Google-Cloud-Konsole samt Zustimmungsseite;
      den muss der Nutzer anlegen. App-Passwörter weist Google dort ab.

97. **Google-Termine anlegen, ändern, löschen** (v1.92.0). Löst die Grenze aus 96.
    · **Weg:** `googleKonto.web.ts` → Function `googleKonto` → CalDAV v2 von Google.
      Zurück von der Anmeldung kommt man über die Function `googleZurueck`, nicht über
      die App: am iPhone hat die App am Home-Bildschirm einen eigenen Speicher und
      liefe sonst abgemeldet ein zweites Mal.
    · **Ein Ablauf für beide.** Was in `icloudAbgleich.ts` stand, ist jetzt
      `davAbgleich.ts` (Kopie, offene Änderungen, Konflikte) und `davKalender.web.ts`
      (Takt, Formen wie EventKit); auf dem Server `dav.ts`. iCloud und Google sind je
      eine Instanz davon. Die übrige App sieht nur `fremde.web.ts`.
    · **Client** legt der Nutzer im „Personal mode“ der Google-Cloud-Konsole an und
      trägt ihn in Stoa ein. Er liegt mit der dauerhaften Marke in `google/{uid}`.
      Er wird schon vor dem ersten Erfolg gemerkt: Google zeigt den Schlüssel nur
      einmal.
    · **`state`** gilt einmal, 20 Minuten, liegt als Hash; dazu PKCE. Erst wenn beide
      Schnittstellen wirklich antworten, gilt die Anmeldung.
    · ⚠️ **Google kennt `If-None-Match` nicht** und überschriebe Vorhandenes: `dav.ts`
      sieht vor dem Anlegen selbst nach (`schautSelbst`). „Schnittstelle aus“ und
      „zu viel auf einmal“ kommen dort als 403.
    · **Liste der Kalender** aus der Kalender-API, denn CalDAV zählt sie nicht auf.
      Bei Google Ausgeblendetes und Googles Österreich-Feiertage beginnen ausgeblendet.
    · **Privatadresse** bleibt als zweiter Weg; bringt die Anmeldung denselben
      Kalender, weicht sie. Die Kennung (UID) ist gleich, Verknüpftes bleibt dran.
    · „Neue Termine kommen in“ ist eine eigene Karte, weil sie über beide Quellen geht.
    · Nebenbei: meldete sich ein Gerät mit einem anderen Konto wieder an, ging
      Unabgeschicktes verloren; jetzt behält es Stoa.
    · **Grenzen, mit Grund:** ein angemeldetes Google-Konto je Stoa-Konto, weil
      „Personal mode“ nur das eigene zulässt (weitere über die Privatadresse). Termine
      mit Gästen nur lesen, weil dabei Mails hinausgehen können. Mit echtem Google
      nicht geprüft, nur gegen `caldav-nachbau.mjs`.

98. **Der Assistent liefert, was er ankündigt, und hängt Aufgaben an Termine** (v1.93.0).
    · **„Hier ein Vorschlag:“ und dann nichts.** Das Modell schrieb den Satz und hörte
      auf, ohne `vorschlagen` aufzurufen; ein Text ohne Karte galt als fertige Antwort.
      `kuendigtAn` erkennt das, `askAssistant` fordert die Karte einmal nach. Kommt sie
      auch dann nicht, steht ein Fehler mit „Erneut versuchen“ da. Die Regel „erst ein
      Satz, dann der Aufruf“ im Prompt lud dazu ein und ist umgeschrieben, ebenso
      „Erfinde nichts“, das ihm verbot, eine Einkaufsliste selbst zu füllen.
    · **`termin`** an neuen Aufgaben, Aufgaben- und Notizänderungen: ein Kürzel oder der
      Titel eines Termins derselben Karte. Gültig wird es erst als `terminBezug` (gibt es)
      oder `terminNeu` → `marke` (entsteht gerade); die Marke hält auch, wenn man den
      Titel auf der Karte ändert. Neue Termine entstehen deshalb VOR den Aufgaben.
    · **Fristen** leitet das Modell aus dem Termin ab (Einkauf am Tag davor, nicht an Sonn-
      und Feiertagen). Eine Frist vor heute geht einmal zurück.
    · **Weiche:** „Einkaufsliste für …“, „Erinnere mich vor dem …“ und „… für den Termin“
      gehen an den Assistenten; der Parser kennt den Kalender nicht.
    · **Grenze, mit Grund:** Braindump und Sprechen kennen nur Termine aus demselben
      Wurf. Dort geht bewusst kein Überblick über die Daten mit.

99. **Notizen: Ordner, Tags und ein richtiger Editor** (v1.94.0). Wunsch des Nutzers
    vom 29.12.2026: „noch mehr wie in iOS 27“, mit eigenen Ordnern, alles verknüpft.
    · **Gespeichert bleibt Text** (`body`). `notizForm.ts` liest und schreibt ihn
      verlustfrei: `# `/`## ` Überschriften, `- ` und `- [ ]` offener Punkt, `* `
      Aufzählung, `1. `, `> `, `---`, Tabellen, `**fett**`, Links `[Titel](stoa:…)`.
      Fremdes Markdown („- “ = Aufzählung) geht vorher durch `ausMarkdown`.
    · **Web:** ProseMirror (`components/notiz/*.web.*`), Formatierung sichtbar, Abschnitte
      klappen ein, Tabellen, Einfügen von Markdown/HTML/Bildern. **iPhone-App:** dieselbe
      Notiz Zeile für Zeile (`NotizFeld.tsx`), Zeichen sichtbar, kein Einklappen —
      ProseMirror braucht einen Browser. Beide ändern nur, was angefasst wurde.
    · **Ordner** (`NoteFolder`, Ablage `folders`) mit Unterordnern; `Note.folderId`.
      Intelligente Ordner sammeln nach Regeln und verschieben nichts. Löschen fragt, ob
      der Inhalt bleibt, und ist rücknehmbar.
    · **Verknüpft:** `>>` Notiz, `@` alles, `#` Tag; das Ziel zeigt „Erwähnt in“.
      `/tag/[tag]` zeigt Aufgaben und Notizen gemeinsam, Umbenennen wirkt überall, auch in
      Ordnerregeln. Ein Punkt der Notiz kann eine Aufgabe werden und bleibt mit ihr gleich.
    · **Assistent:** legt Ordner an, benennt um, verschiebt Notizen, setzt Tags.
    · **Neue Ablage im Browser:** kommt eine dazu, setzt `idb.ts` den Stand auf 0 und liest
      alles neu. Sonst fehlte für immer, was die alte Fassung übersprungen hat.
    · **Vor lokalen Browser-Proben** `(cd functions && npx tsc)`: der Emulator nimmt
      `functions/lib`; eine alte Fassung lehnt neue Ablagen mit 400 ab.
    · **Grenzen, mit Grund:** kein Sperren einzelner Notizen (ein vergessenes Passwort
      wäre Datenverlust), kein Teilen mit anderen (jedes Konto steht für sich), kein
      Zeichnen, Scannen, Aufnehmen (dafür gibt es die Geräte-Apps; Bilder lassen sich
      anhängen). Fotos stehen am Ende der Notiz, damit der Text reiner Text bleibt.
      Safari und echte Gemini-Antworten nicht geprüft.

100. **Rollen beim Schreiben, und die App reagiert schneller** (v1.95.0). Feedback des
    Nutzers vom 29.12.2026: Rollen in der Notiz während des Schreibens hakt, die App
    wirkt „sperrig“.
    · **Rollen:** Safari verschiebt bei offener Tastatur die ganze Seite, sobald unter dem
      Finger nichts mehr rollt; Stoa setzte sie sofort zurück, mitten in der Bewegung.
      `tastatur.web.ts` lässt das Verschieben nicht mehr zu (`halteSeite`) und rückt
      nie unter dem Finger zurecht. In der Notiz bleibt die Tastatur beim Rollen
      offen (`schreibRoller`), zu geht sie über „Fertig“; der Cursor behält Luft zum Rand.
    · **Lange Listen** kommen stückweise: `useNachschub` + `<Nachschub>` (Heute, Notizen,
      Listen, Filter, Tag, Suche). Im Browser beim Hinrollen, am iPhone gleich danach.
    · **`TaskRow` ist `memo`** und vergleicht Rückrufe nicht: sie dürfen nur an `task` und
      `highlight` hängen. Notiz und Person kommen aus `aufgabenBezug.tsx`.
    · **Ruhende Bereiche** (`Reiterblatt.web.tsx`) werden weder gemessen noch gemalt.
      Browser-Proben müssen deshalb nach Sichtbarem suchen (`filter({ visible: true })`).
    · **Entwurf der Zeile** liest eine Seite erst beim Öffnen (`getState()`), die Suche
      zeichnet Treffer nachrangig (`useDeferredValue`).
    · **Gemessen** (Chromium, 4× gedrosselt, 300 Aufgaben, 200 Notizen, ms bis zur
      Antwort): Notizen öffnen 1648 → 512, Heute 496 → 136, Abhaken 512 → 136, je
      Buchstabe in der Suche 1056 → 48 bis 152. Safari nicht geprüft.

101. **Notizen nur im Ordner, Personen als Marken** (v1.96.0). Feedback des Nutzers vom
    29.12.2026, mit Screenshot des Listen-Tabs.
    · **Notizen:** Was in einem Ordner liegt, steht nur dort. Der Tab zeigt den Rest
      (`ohneOrdner`); die Zahl oben zählt weiter alle. Fehlt der Ordner, kehrt die Notiz
      in den Tab zurück. Intelligente Ordner sammeln nur, ihre Notizen bleiben stehen.
      Der Papierkorb nennt den Ordner, in den eine Notiz zurückkehrt.
    · **„Warten auf“** ist die dritte Karte neben „Geplant“ und „Alle“: dieselbe Art
      Ansicht, vorher eine große Zeile über den Personen.
    · **Personen** sind kleine Marken wie die Filter (`Marke` in `listen.tsx`), bis zu
      acht, danach „Alle Personen“. Die Notiz zur Person steht auf `/personen`.
    · **Reihenfolge:** Ansichten, Listen, Filter, Personen. So stehen Karten bei Karten.
    · **Langes Drücken** öffnete ein Fenster, und das Loslassen schloss es gleich wieder:
      der Browser wertet es als Tipp auf das, was jetzt unter dem Finger liegt.
      `PressableScale.web.tsx` verschluckt diesen einen Klick (`schluckeLoslassen`).

102. **Termine erinnern, Personen haben einen Verlauf** (v1.97.0). Wunsch des Nutzers vom
    29.12.2026: Termine sollen sich melden (einstellbar, Standard 30 Minuten vorher), und
    Vergangenes soll bei Personen ein eigenes Fach haben.
    - **Logik in `lib/terminErinnerung.ts`**, rein und getestet. Die Vorgaben stehen in den
      Einstellungen (mit Uhrzeit: Minuten, ganztägig: `Tage@HH:MM`, stille Kalender), die
      Ausnahme je Termin in `terminErinnerungen[id]`. Der Termin selbst wird nie angefasst,
      deshalb geht es auch bei nur lesbaren.
    - Die Ausnahmen reisen als eigene Felder (`erinnerung:<id>`) mit dem Konto, stehen im
      Backup, wandern in `davAbgleich.umhaengen` mit und kommen bei „Rückgängig“ wieder.
    - **Kein Doppeln:** trägt ein iCloud-Termin schon einen Hinweis (VALARM), schweigt Stoa, bis
      man am Termin etwas wählt. Google-Termine klingeln immer, ihre Hinweise kommen hier
      nicht an. Dieselbe Einladung in zwei Kalendern meldet sich einmal.
    - **Der Plan** (`pushPlan.ts`) enthält jetzt Termine und stößt den Abgleich selbst an
      (`beiNeuemPlan`): ein Termin aus einem fremden Kalender ändert am Konto nichts. Gleicht er
      dem zuletzt gesendeten, geht er fünf Minuten lang nicht noch einmal hinaus.
    - **iPhone-App:** Aufgaben und Termine teilen sich das Fenster von 50 Mitteilungen,
      was zuerst kommt, zählt. Seit diesem Build noch nicht am Gerät geprüft.
    - **Assistent:** `erinnerung` in Minuten an neuen und bestehenden Terminen (−1 = keine).
    - **Grenze:** Den Plan baut die App. Was am iPhone oder bei Google neu entsteht, kennt Stoa
      erst nach dem nächsten Öffnen; im Hintergrund an fremde Kalender zu gehen, bräuchte je
      Nutzer einen laufenden Dienst mit dessen Zugang.
    - **Person:** `Segment` „Anstehend | Vergangen“ (`lib/vergangenes.ts`). Von einer Serie
      steht das nächste bzw. letzte Mal da, Termine reichen drei Jahre zurück (das iPhone
      gibt höchstens vier Jahre auf einmal her). Offenes, dessen Anlass vorbei ist, steht
      unter „Vergangen“ mit „Galt bis …“.
    - **Nebenbei behoben:** Eine ältere App-Fassung löschte beim Abgleich Einstellungen, die sie
      nicht kannte (`einstellungenKonto.kenne`). Das gilt ab dieser Fassung.

103. **Durchsicht der ganzen App, Haushaltsbuch, Geburtstage** (v1.98.0). Wunsch des Nutzers
    vom 29.12.2026: Fehler und Lücken schließen, Bestehendes besser verknüpfen, und prüfen,
    ob ein Haushaltsbuch passt.
    - **Haushaltsbuch: ja, aber klein.** Es ist ein Nebenschauplatz, kein sechster Reiter: eine
      Zeile unter „Listen“, sonst dort, wo das Geld anfällt. Die Eingabezeile erkennt
      „12,50 € Billa“ und „800 € Miete jeden Monat“, Abhaken einer Aufgabe mit Euro-Betrag
      bietet „Eintragen“ an, Person und Liste zeigen ihre Kosten, dazu Kalendertag, Suche und
      Assistent. In den Einstellungen abschaltbar, dann ist es überall weg.
    - **Logik in `lib/haushalt.ts`** (rein, getestet). Beträge in Cent. Eine Serie ist EINE
      Buchung mit `rrule`, `bis` und `ausnahmen`; `vorkommen` rechnet die Male aus. „Ab jetzt“
      teilt die Serie, „Rückgängig“ fügt sie zusammen. Was vergangen ist, ändert sich nur bei
      „Alle“. Schreiben immer über `data/haushaltQueries.ts`.
    - **Ohne Wertung:** kein Rot, keine Mahnung, kein Vergleich in Prozent. Ein Budget zeigt
      sich als Messlatte, eine Mitteilung dazu gibt es nicht.
    - **Assistent** (`lib/haushaltAssistent.ts`): trägt ein, ändert, sieht nach
      (`haushalt_ansehen` rechnet die Summen selbst, das Modell soll nicht addieren).
      Ausgeschaltet kommen Regel, Feld und Werkzeug gar nicht erst mit.
    - **Grenzen:** keine Bankanbindung (bräuchte einen zugelassenen Kontodienst und Zugriff aufs
      Konto), nur Euro (Kurse wären eine laufende fremde Quelle).
    - **Geburtstage** an Personen (`lib/geburtstage.ts`), mit oder ohne Jahr (`--05-12`):
      „Heute“, Kalender, Suche, Mitteilung, Assistent. Der 29.2. gilt sonst am 28.2.
    - **Aufgabe als Termin eintragen** (langes Drücken): sie hängt danach am Termin. Nicht bei
      Serien, die haben viele Tage.
    - **Behoben:** Wiederholungen rutschten beim Verschieben auf Dauer auf einen anderen Tag, „am 31.“
      nach dem Februar auf den 28.; „n Monate nach Erledigen“ zählte Tage; eine kopierte Liste
      übernahm den Abschluss; eine gelöschte Person ließ sich nicht zurückholen.
    - **Behoben:** Nach langem Drücken mit der MAUS war jeder weitere Klick tot (seit v1.96.0,
      `schluckeLoslassen`): react-native-web füllt `touches` auch bei der Maus, gefragt wird
      deshalb nach dem Ereignistyp.
    - **Behoben:** Eine Einstellung ging verloren, wenn man sofort nach dem Umstellen schloss und
      gerade ein großer Kalender lud. `einstellungenKonto` vermerkt sie jetzt sofort.

104. **Schritte einer Aufgabe lassen sich bearbeiten** (v1.98.1). Meldung des Nutzers vom
    30.12.2026. Gespeicherte Schritte waren seit jeher nur abzuhaken oder zu löschen. Jetzt ist
    ihr Text selbst das Feld, auch bei erledigten. Enter schließt ab, leer geräumt fällt der
    Schritt weg (beim Verlassen des Felds und in `stand()` beim Sichern).

105. **Bewegungen, Fenster und Fehlersuche** (v1.99.0). Auftrag des Nutzers vom Jänner 2027:
    alle Animationen und Fenster durchgehen, danach allgemein nach Fehlern und Lücken suchen.
    - **Die Meldung „Rückgängig“ steht auch im offenen Fenster** (`UndoBar imFenster`). Vorher lag
      sie dahinter: ein im Fenster gelöschtes Foto oder Dokument war nicht zurückzuholen. Die
      Dateien selbst räumt erst `lib/dateiabfall.ts` weg, wenn das Angebot verfallen ist.
    - **Fotos in der Großansicht** folgen im Browser dem Finger (`PhotoViewer.web.tsx`); gelöscht
      wird immer das gezeigte Foto.
    - **Entwürfe** von Liste und Ordner gehen beim Schließen nicht verloren, sie lassen sich wie
      bei Aufgabe und Termin zurückholen.
    - **Verknüpfen-Fenster** haben eine Suche (`AuswahlSuche`, `lib/auswahl.ts`) und zeigen
      Ausgewähltes immer. Vorher endete die Liste still.
    - **Wochenansicht:** Termine, die sich überschneiden, stehen nebeneinander (`dayTimeline.ts`).
    - **Backup, ernst:** Der Stand vor dem Wiederherstellen trug nur das Datum. Ein zweites
      Wiederherstellen am selben Tag überschrieb die Rettungskopie des ersten. Jetzt trägt er die
      Uhrzeit, die letzten zwei bleiben neben den Wochenständen (`autoBackup.ts`). Eine falsche
      Datei wird vorher abgewiesen (`leseBackup`), und ohne Schutz-Stand braucht es einen zweiten Tipp.
    - **Assistent:** erfährt, was auf einer Karte abgewählt wurde, und hält es nicht mehr für
      angelegt. Scheitert nur die Checkliste, legt ein zweiter Tipp nicht alles doppelt an.
    - **Abendbetrachtung:** die Karte auf „Heute“ zieht nach, was unter `/journal` geändert,
      gelöscht oder zurückgeholt wurde. Vorher schrieb sie den alten Text wieder darüber.

## 9. Fokus der nächsten Session: Design + neue Ideen + Features

**So Ideen entwickeln:**
1. `ROADMAP.md` lesen — dort liegt der kuratierte Backlog (u. a. Chronik „An
   diesem Tag", Tagesmaxime, Routinen/Säulen-Streaks, Tages-Highlight,
   Fokus-Timer, Wochentafel-Export, Terrakotta-Thema, lebendiger Tempel,
   Erledigt-Moment, Klang; Rahmen: TestFlight, Face-ID, Papierkorb ausweiten;
   Assistent: Prompt-Chips, Streaming, Auto-Titel; natives Kapitel G: Widget/
   Share-Extension/Siri/Live Activity — bewusst geparkt).
2. Jede Idee am Ethos messen (§1): macht sie die App ruhiger oder lauter?
   Lokal? Ohne Kosten? Ohne Druck?
3. Durchdenken bis zur Umsetzbarkeit: UX-Fluss, Datenmodell, Backup-/Such-/
   Assistent-Integration, Aufwand — dann als nummerierte Liste mit ehrlicher
   Empfehlung präsentieren und auf die Auswahl warten.
4. Bei Design-Iterationen: Playwright-Screenshots als Vergleich anbieten;
   Feedback kommt oft als iPhone-Screenshot mit kurzem Satz — ernst nehmen,
   die Ursache liegt häufig eine Ebene tiefer (siehe Tastatur-Historie).

**Bekannte offene Fäden:**
- Dokumente > 10 MB fehlen im Backup (bewusst; Optionen: Limit anheben oder
  beim Export ausweisen).
- Assistent-Feinschliff: Prompt-Chips, Streaming, automatische Chat-Titel.
- Name der App (vorläufig „Stoa").
- **Auf dem Gerät ungeprüft** (im Web strukturell nicht prüfbar, weil
  `deviceCalendarAvailable === false` bzw. das native Modul fehlt): Ort-Feld,
  Kalender-Plus und mehrtägige Termine (seit v1.70), Wer-ist-dabei am Termin
  (v1.74.0, beim Anlegen erst seit v1.75.0), der Termine-Abschnitt auf dem
  Personen-Screen und der Adressbuch-Import (v1.75.0). Ebenso offen: ob der
  Absturz aus v1.71.0 wirklich weg ist — falls nicht, wird der Exception-Name
  aus Xcode gebraucht.
- TestFlight-Frage (99 €/Jahr) — beendet den 7-Tage-Zyklus, Entscheidung offen.
