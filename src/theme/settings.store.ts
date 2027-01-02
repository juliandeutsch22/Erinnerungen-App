// settings.store.ts — UI-/App-Settings (zustand), lokal persistiert (kvStorage:
// nativ expo-sqlite, Web localStorage). Hält Theme-/Motion-Präferenz, die
// Standard-Uhrzeit für neue Erinnerungen und die Sammel-Notification-Präferenz.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { BackupStoreSlice } from '@/data/backup';
import { kvStorage } from '@/data/kvStorage';
import { type Kategorie, KATEGORIEN_VORGABE } from '@/lib/haushalt';
import { ANSICHT_VORGABE, type NotizAnsicht } from '@/lib/ordnerLogic';
import type { SavedFilter } from '@/lib/taskFilters';
import { ERINNERUNG_VORGABE, type ErinnerungsWahl, type Vorlauf } from '@/lib/terminErinnerung';

export type ThemePref = 'system' | 'light' | 'dark';
export type MotionPref = 'system' | 'reduced' | 'full';

/** `terminVorgabe`, `terminVorgabeGanztags`, `terminStill` und die Ausnahmen je
 *  Termin: siehe lib/terminErinnerung.ts. */
type SettingsState = ErinnerungsWahl & {
  themePref: ThemePref;
  motionPref: MotionPref;
  /** Standard-Uhrzeit ('HH:MM') für neue Erinnerungen mit Datum, aber ohne explizite Zeit. */
  defaultDueTime: string;
  /** Sammel-Notification „X Dinge für heute" aktiv? (Uhrzeit: summaryTime) */
  summaryEnabled: boolean;
  summaryTime: string;
  /** Gespeicherte Smart-Filter (Feature: eigene Ansichten). */
  savedFilters: SavedFilter[];
  /** Zuletzt gesuchte Begriffe (neueste zuerst, max. 6) — rein lokal. */
  recentSearches: string[];
  /** Willkommens-Karte auf Heute wurde weggetippt (Erster-Start-Erlebnis). */
  welcomeDismissed: boolean;
  /** Wie Notizen aufgelistet werden (Reihenfolge, Galerie, Datumsgruppen). */
  notizAnsicht: NotizAnsicht;
  /** Österreichische Feiertage im Kalender, auf „Heute“ und in der Suche. */
  feiertage: boolean;
  /** Haushaltsbuch an? Aus heißt: nirgends zu sehen, die Einträge bleiben. */
  haushalt: boolean;
  haushaltKategorien: Kategorie[];
  /** Nur Web: ausgeblendete iPhone-Kalender (ihre Kennungen). */
  icloudAus: string[];
  /** Nur Web: wohin neue Termine kommen — `stoa`, ein iPhone-Kalender oder leer
   *  für die Vorgabe. */
  neueTermineIn: string;
  /** Face-ID-/Code-Sperre beim Öffnen (nur nativ wirksam). */
  appLockEnabled: boolean;
  /** Bereits importierte Apple-Erinnerungs-IDs (Dedupe bei erneutem Import). */
  importedReminderIds: string[];
  /** Gemini-API-Schlüssel für den Assistenten (leer = Feature aus).
   *  Liegt NICHT im normalen Persist — Quelle ist die Keychain (secureKey.ts),
   *  hier nur die In-Memory-Kopie für die UI. */
  geminiApiKey: string;
  /** Zeitpunkt des letzten automatischen Backups (ISO, '' = noch nie). */
  lastAutoBackupAt: string;
  /** Letztes Sichern in eine DATEI (ISO, '' = noch nie). */
  lastExportAt: string;
  /** Tägliche Erinnerung an die Abendbetrachtung (Uhrzeit: journalReminderTime). */
  journalReminderEnabled: boolean;
  journalReminderTime: string;
  /** Steht die Abendkarte auf „Heute" offen? Das Geschriebene ist der
   *  persönlichste Inhalt der App und lag bisher offen auf dem Startbildschirm
   *  — wer die Karte zuklappt, will sie zugeklappt behalten. */
  journalCardOpen: boolean;
  /** Assistent bekommt bei jedem Senden den App-Überblick mit
   *  (Termine/Aufgaben/Listen/Notiz-Titel — nie das Journal). */
  assistantContextEnabled: boolean;
  /** Der Satz des Tages („Ausrichtung"), je Datum ('YYYY-MM-DD').
   *  Wird auf die letzten 30 Tage gekappt — ein Tagesgedanke, kein Archiv. */
  dayIntentions: Record<string, { text: string; done: boolean }>;
  /** Merkzettel für den Assistenten: feste Vorgaben, die der NUTZER schreibt
   *  („Besorgungen kommen in die Liste Erledigungen"). Geht bei jedem Aufruf
   *  mit. Die App lernt hier NICHTS von selbst — das ist der Unterschied. */
  assistantMemory: string;
  /** Zuletzt nachweislich funktionierendes Gemini-Modell (voll bzw. „lite").
   *  Nur ein Tempo-Merkzettel: ohne ihn läuft die erste Anfrage nach jedem
   *  Kaltstart die Kandidatenkette ab, und jede tote ID kostet eine Rundreise. */
  assistantModel: string;
  /** true, sobald der persistierte Zustand geladen wurde (verhindert Flash). */
  _hasHydrated: boolean;
  /** Eine Ausnahme für einen Termin; `undefined` = es gilt wieder die Vorgabe. */
  setTerminErinnerung: (id: string, wert: Vorlauf | undefined) => void;
  setThemePref: (p: ThemePref) => void;
  setMotionPref: (p: MotionPref) => void;
  setDefaultDueTime: (t: string) => void;
  setSummaryEnabled: (v: boolean) => void;
  setSummaryTime: (t: string) => void;
  addSavedFilter: (f: SavedFilter) => void;
  addRecentSearch: (q: string) => void;
  clearRecentSearches: () => void;
  setWelcomeDismissed: (v: boolean) => void;
  setAppLockEnabled: (v: boolean) => void;
  removeSavedFilter: (id: string) => void;
  /** Ersetzt alle Filter (Backup-Wiederherstellung). */
  setSavedFilters: (f: SavedFilter[]) => void;
  addImportedReminderIds: (ids: string[]) => void;
  setGeminiApiKey: (key: string) => void;
  setLastAutoBackupAt: (at: string) => void;
  setLastExportAt: (at: string) => void;
  setJournalReminderEnabled: (v: boolean) => void;
  setJournalReminderTime: (t: string) => void;
  setJournalCardOpen: (open: boolean) => void;
  setAssistantContextEnabled: (v: boolean) => void;
  setHasHydrated: (v: boolean) => void;
  /** Der Satz des Tages („Ausrichtung"), je Datum. Bewusst hier statt in einem
   *  eigenen Repository: eine Zeile pro Tag, kurzlebig, kein eigenes Silo. */
  setDayIntention: (date: string, text: string) => void;
  toggleDayIntentionDone: (date: string) => void;
  /** Ersetzt alle Tages-Sätze am Stück — nur für die Wiederherstellung. */
  setDayIntentions: (dayIntentions: Record<string, { text: string; done: boolean }>) => void;
  /** Was mit einer Antwort des Assistenten schon geschah (Schlüssel: Nachricht). */
  antwortStand: Record<string, { uebernommen?: boolean; /** Abgewählte Zeilen der Karte. */ ohne?: string[]; notizId?: string }>;
  merkeAntwort: (id: string, stand: { uebernommen?: boolean; ohne?: string[]; notizId?: string }) => void;
  updateSavedFilter: (id: string, patch: Partial<Omit<SavedFilter, 'id'>>) => void;
  setAssistantMemory: (v: string) => void;
  setAssistantModel: (model: string) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      themePref: 'system',
      motionPref: 'system',
      defaultDueTime: '09:00',
      summaryEnabled: true,
      summaryTime: '09:00',
      savedFilters: [],
      recentSearches: [],
      welcomeDismissed: false,
      notizAnsicht: ANSICHT_VORGABE,
      feiertage: true,
      haushalt: true,
      haushaltKategorien: KATEGORIEN_VORGABE,
      icloudAus: [],
      neueTermineIn: '',
      appLockEnabled: false,
      importedReminderIds: [],
      geminiApiKey: '',
      lastAutoBackupAt: '',
      lastExportAt: '',
      antwortStand: {},
      journalReminderEnabled: false,
      journalReminderTime: '21:00',
      journalCardOpen: true,
      assistantContextEnabled: true,
      dayIntentions: {},
      assistantMemory: '',
      assistantModel: '',
      ...ERINNERUNG_VORGABE,
      _hasHydrated: false,
      setTerminErinnerung: (id, wert) =>
        set((s) => {
          if (s.terminErinnerungen[id] === wert) return {};
          const { [id]: _alt, ...rest } = s.terminErinnerungen;
          return { terminErinnerungen: wert === undefined ? rest : { ...rest, [id]: wert } };
        }),
      setThemePref: (themePref) => set({ themePref }),
      setMotionPref: (motionPref) => set({ motionPref }),
      setDefaultDueTime: (defaultDueTime) => set({ defaultDueTime }),
      setSummaryEnabled: (summaryEnabled) => set({ summaryEnabled }),
      setSummaryTime: (summaryTime) => set({ summaryTime }),
      // Auf 200 Antworten gekappt, die ältesten zuerst.
      merkeAntwort: (id, stand) =>
        set((s) => {
          const { [id]: alt, ...rest } = s.antwortStand;
          return { antwortStand: Object.fromEntries([...Object.entries(rest).slice(-199), [id, { ...alt, ...stand }]]) };
        }),
      updateSavedFilter: (id, patch) =>
        set((s) => ({ savedFilters: s.savedFilters.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      addSavedFilter: (f) => set((s) => ({ savedFilters: [...s.savedFilters, f] })),
      // Dedupe (case-insensitiv), neueste zuerst, still auf 6 gekappt.
      addRecentSearch: (q) =>
        set((s) => {
          const t = q.trim();
          if (t.length < 2) return {};
          const rest = s.recentSearches.filter((x) => x.toLowerCase() !== t.toLowerCase());
          return { recentSearches: [t, ...rest].slice(0, 6) };
        }),
      clearRecentSearches: () => set({ recentSearches: [] }),
      setWelcomeDismissed: (welcomeDismissed) => set({ welcomeDismissed }),
      setAppLockEnabled: (appLockEnabled) => set({ appLockEnabled }),
      removeSavedFilter: (id) => set((s) => ({ savedFilters: s.savedFilters.filter((x) => x.id !== id) })),
      setSavedFilters: (savedFilters) => set({ savedFilters }),
      addImportedReminderIds: (ids) =>
        set((s) => ({ importedReminderIds: [...new Set([...s.importedReminderIds, ...ids])] })),
      setGeminiApiKey: (geminiApiKey) => set({ geminiApiKey: geminiApiKey.trim() }),
      setLastAutoBackupAt: (lastAutoBackupAt) => set({ lastAutoBackupAt }),
      setLastExportAt: (lastExportAt) => set({ lastExportAt }),
      setJournalReminderEnabled: (journalReminderEnabled) => set({ journalReminderEnabled }),
      setJournalReminderTime: (journalReminderTime) => set({ journalReminderTime }),
      setJournalCardOpen: (journalCardOpen) => set({ journalCardOpen }),
      setAssistantContextEnabled: (assistantContextEnabled) => set({ assistantContextEnabled }),
      setHasHydrated: (_hasHydrated) => set({ _hasHydrated }),
      setDayIntention: (date, text) =>
        set((s) => {
          const t = text.trim();
          const next = { ...s.dayIntentions };
          if (t.length === 0) delete next[date];
          else next[date] = { text: t, done: next[date]?.done ?? false };
          // Still auf die letzten 30 Tage kappen — das ist kein Archiv.
          const keys = Object.keys(next).sort().slice(-30);
          return { dayIntentions: Object.fromEntries(keys.map((k) => [k, next[k]])) };
        }),
      toggleDayIntentionDone: (date) =>
        set((s) => {
          const cur = s.dayIntentions[date];
          if (!cur) return {};
          return { dayIntentions: { ...s.dayIntentions, [date]: { ...cur, done: !cur.done } } };
        }),
      setDayIntentions: (dayIntentions) => set({ dayIntentions }),
      setAssistantMemory: (assistantMemory) => set({ assistantMemory }),
      setAssistantModel: (assistantModel) => set({ assistantModel }),
    }),
    {
      name: 'stille.settings',
      storage: createJSONStorage(() => kvStorage),
      // Nur Präferenzen persistieren, nicht die (transiente) Hydration-Marke.
      partialize: (s) => ({
        themePref: s.themePref,
        motionPref: s.motionPref,
        defaultDueTime: s.defaultDueTime,
        summaryEnabled: s.summaryEnabled,
        summaryTime: s.summaryTime,
        savedFilters: s.savedFilters,
        recentSearches: s.recentSearches,
        welcomeDismissed: s.welcomeDismissed,
        feiertage: s.feiertage,
        haushalt: s.haushalt,
        haushaltKategorien: s.haushaltKategorien,
        notizAnsicht: s.notizAnsicht,
        icloudAus: s.icloudAus,
        terminVorgabe: s.terminVorgabe,
        terminVorgabeGanztags: s.terminVorgabeGanztags,
        terminStill: s.terminStill,
        terminErinnerungen: s.terminErinnerungen,
        neueTermineIn: s.neueTermineIn,
        appLockEnabled: s.appLockEnabled,
        importedReminderIds: s.importedReminderIds,
        lastAutoBackupAt: s.lastAutoBackupAt,
        lastExportAt: s.lastExportAt,
        antwortStand: s.antwortStand,
        journalReminderEnabled: s.journalReminderEnabled,
        journalReminderTime: s.journalReminderTime,
        journalCardOpen: s.journalCardOpen,
        assistantContextEnabled: s.assistantContextEnabled,
        dayIntentions: s.dayIntentions,
        assistantMemory: s.assistantMemory,
        assistantModel: s.assistantModel,
        // geminiApiKey bewusst NICHT persistieren — Quelle ist die Keychain.
      }),
      // state ist der rehydrierte Store inkl. Actions → kein Bezug auf useSettings
      // während der (ggf. synchronen) Erstellung nötig.
      onRehydrateStorage: () => (state) => state?.setHasHydrated(true),
    },
  ),
);

/**
 * Die Store-Teile, die ins Backup gehören — an EINER Stelle, damit ein neu
 * dazugekommenes Feld nicht wieder an drei Aufrufstellen vergessen wird
 * (siehe `BackupStoreSlice` in data/backup.ts).
 */
export function backupSlice(): BackupStoreSlice {
  const s = useSettings.getState();
  return { savedFilters: s.savedFilters, dayIntentions: s.dayIntentions, assistantMemory: s.assistantMemory, terminErinnerungen: s.terminErinnerungen, haushaltKategorien: s.haushaltKategorien };
}
