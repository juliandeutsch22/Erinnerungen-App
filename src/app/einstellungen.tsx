// einstellungen.tsx — Zahnrad-Ziel (Fahrplan §4): Theme, Bewegung,
// Standard-Uhrzeit, Sammel-Notification, JSON-Backup (Export/Import §3.8).
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Bell, ChevronLeft, ClipboardPaste, CloudDownload, Download, FolderOpen, Upload } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { authenticateAppLock, canUseAppLock } from '@/lib/appLock';
import { GlassButton } from '@/components/GlassButton';
import { ImportRemindersSheet } from '@/components/ImportRemindersSheet';
import { GoogleKarte } from '@/components/GoogleKarte';
import { NeueTermineKarte } from '@/components/NeueTermineKarte';
import { KalenderKarte } from '@/components/KalenderKarte';
import { KontoKarte } from '@/components/KontoKarte';
import { KeyboardDoneBar, keyboardDoneProps } from '@/components/KeyboardDone';
import { PasteNoteSheet } from '@/components/PasteNoteSheet';
import { Schalter } from '@/components/Schalter';
import { Segment } from '@/components/Segment';
import { GlassPanel } from '@/components/GlassPanel';
import { InsetField } from '@/components/InsetField';
import { PressableScale } from '@/components/PressableScale';
import { Reveal } from '@/components/Reveal';
import { SchluesselWeg } from '@/components/SchluesselWeg';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { TextInput } from '@/components/TextInput';
import { TerminMeldungen } from '@/components/TerminMeldungen';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { type BackupBundle, describeSummary, exportToJsonString, importBackup, leseBackup, shareBackup, summarizeBundle } from '@/data/backup';
import { getDocumentRepository, getPhotoRepository } from '@/data/index';
import { dateiLoeschen } from '@/data/web/dateien';
import { MEMORY_LIMIT } from '@/lib/assistant';
import {
  extFromUri,
  fileBackupAvailable,
  pickBackupFile,
  readPhotoBase64,
  saveAndShareBackup,
  writePhotoFromBase64,
} from '@/lib/backupFile';
import { baueIcs } from '@/lib/ics';
import { termineFuersBackup } from '@/lib/deviceCalendar';
import { alleTermine } from '@/data/web/termine';
import { mitteilungenErlauben, mitteilungsStand } from '@/lib/webMitteilungen';
import { pushEinrichten, type PushStand } from '@/lib/push';
import { requestReschedule, rescheduleJournalReminder } from '@/lib/notifications';
import { type BackupEntry, listBackups, readBackup, runAutoBackup } from '@/lib/autoBackup';
import { readDocumentBase64, writeDocumentFromBase64 } from '@/lib/documents';
import { deviceRemindersAvailable } from '@/lib/deviceReminders';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { setSecureKey } from '@/lib/secureKey';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { backupSlice, MotionPref, ThemePref, useSettings } from '@/theme/settings.store';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { zurueck } from '@/lib/zurueck';

const web = Platform.OS === 'web';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];
const MOTIONS: { value: MotionPref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'full', label: 'Voll' },
  { value: 'reduced', label: 'Reduziert' },
];
const DEFAULT_TIMES = ['08:00', '09:00', '12:00', '18:00'];
const SUMMARY_TIMES = ['07:00', '08:00', '09:00', '10:00'];
const JOURNAL_TIMES = ['20:00', '21:00', '22:00'];

// Abschnitts-Überschriften in der Antiqua — dieselbe Stimme wie überall in der App.
const sectionStyle = { fontSize: T.lg + 2, lineHeight: (T.lg + 2) * 1.25 } as const;

// Version + Build aus der App-Config — damit man am Gerät sieht, welcher Build läuft.
const build = Constants.expoConfig?.ios?.buildNumber;
const appVersion = `${Constants.expoConfig?.version ?? '?'}${build ? ` (${build})` : ''}`;

export default function EinstellungenScreen() {
  const colors = useColors();
  const router = useRouter();
  const qc = useQueryClient();

  const themePref = useSettings((s) => s.themePref);
  const motionPref = useSettings((s) => s.motionPref);
  const defaultDueTime = useSettings((s) => s.defaultDueTime);
  const feiertage = useSettings((s) => s.feiertage);
  const haushalt = useSettings((s) => s.haushalt);
  const summaryEnabled = useSettings((s) => s.summaryEnabled);
  const summaryTime = useSettings((s) => s.summaryTime);
  const setThemePref = useSettings((s) => s.setThemePref);
  const setMotionPref = useSettings((s) => s.setMotionPref);
  const setDefaultDueTime = useSettings((s) => s.setDefaultDueTime);
  const setSummaryEnabled = useSettings((s) => s.setSummaryEnabled);
  const setSummaryTime = useSettings((s) => s.setSummaryTime);
  const journalReminderEnabled = useSettings((s) => s.journalReminderEnabled);
  const journalReminderTime = useSettings((s) => s.journalReminderTime);
  const setJournalReminderEnabled = useSettings((s) => s.setJournalReminderEnabled);
  const setJournalReminderTime = useSettings((s) => s.setJournalReminderTime);
  const assistantContextEnabled = useSettings((s) => s.assistantContextEnabled);
  const setAssistantContextEnabled = useSettings((s) => s.setAssistantContextEnabled);
  const setSavedFilters = useSettings((s) => s.setSavedFilters);
  const setDayIntentions = useSettings((s) => s.setDayIntentions);
  const assistantMemory = useSettings((s) => s.assistantMemory);
  const assistantModel = useSettings((s) => s.assistantModel);
  const setAssistantMemory = useSettings((s) => s.setAssistantMemory);
  const appLockEnabled = useSettings((s) => s.appLockEnabled);
  const setAppLockEnabled = useSettings((s) => s.setAppLockEnabled);

  // Sperre nur anbieten, wenn das Gerät Biometrie/Code kann (Web: nie).
  const [lockOfferable, setLockOfferable] = useState(false);
  useEffect(() => {
    void canUseAppLock().then(setLockOfferable);
  }, []);

  const [importText, setImportText] = useState('');
  // Das rohe JSON-Feld bleibt eingeklappt — es ist der Notausgang, nicht der Weg.
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);
  const [mitteilungen, setMitteilungen] = useState(mitteilungsStand);
  const [push, setPush] = useState<PushStand | null>(null);
  useEffect(() => {
    if (web && mitteilungsStand() === 'erlaubt') void pushEinrichten().then(setPush);
  }, []);
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showReminderImport, setShowReminderImport] = useState(false);
  const [showPasteNote, setShowPasteNote] = useState(false);
  const geminiApiKey = useSettings((s) => s.geminiApiKey);
  const setGeminiApiKey = useSettings((s) => s.setGeminiApiKey);
  const lastAutoBackupAt = useSettings((s) => s.lastAutoBackupAt);
  const lastExportAt = useSettings((s) => s.lastExportAt);
  const setLastExportAt = useSettings((s) => s.setLastExportAt);
  const setLastAutoBackupAt = useSettings((s) => s.setLastAutoBackupAt);

  // Schlüssel: In-Memory-Kopie + Keychain als Quelle.
  const onChangeApiKey = (v: string) => {
    setGeminiApiKey(v);
    void setSecureKey(v.trim());
  };

  const vorTagen = (iso: string) => {
    const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    return days <= 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen`;
  };
  const ablage = web ? 'in deinem Konto' : 'in Dateien → Stoa → Backups';
  const autoBackupLabel = !lastAutoBackupAt
    ? 'Automatisches Backup: noch keins — läuft beim nächsten Start.'
    : `Automatisches Backup: ${vorTagen(lastAutoBackupAt)} · wöchentlich ${ablage}.`;

  // Sichern und Wiederherstellen dauern mit vielen Fotos. Währenddessen steht da,
  // was geschieht, und ein zweiter Tipp startet nichts daneben.
  const beschaeftigt = useRef(false);
  const einzeln = async (meldung: string, tun: () => Promise<void>) => {
    if (beschaeftigt.current) return;
    beschaeftigt.current = true;
    setFeedback(meldung);
    try {
      await tun();
    } finally {
      beschaeftigt.current = false;
      setFeedback((f) => (f === meldung ? null : f));
    }
  };

  const doAutoBackupNow = async () => {
    const name = await runAutoBackup(backupSlice());
    if (name) {
      setLastAutoBackupAt(new Date().toISOString());
      hapticSuccess();
      void ladeStaende();
      setFeedback(`Backup „${name}" gespeichert (${ablage}).`);
    } else {
      setFeedback('Backup fehlgeschlagen — bitte manuell sichern.');
    }
  };

  const doExport = async () => {
    try {
      await exportieren();
    } catch {
      setFeedback('Das Sichern ist fehlgeschlagen — es wurde keine Datei erstellt.');
    }
  };

  const exportieren = async () => {
    const json = await exportToJsonString({
      ...backupSlice(),
      readPhotoBase64,
      extFromUri,
      readDocumentBase64,
      termine: await termineFuersBackup(),
    });
    if (fileBackupAvailable) await saveAndShareBackup(json);
    else await shareBackup(json);
    setLastExportAt(new Date().toISOString());
    // Ehrlicher Bericht: was drin ist — und welche Dokumente ohne Inhalt blieben.
    try {
      setFeedback(describeSummary(summarizeBundle(JSON.parse(json) as BackupBundle)));
    } catch {
      /* Bericht ist Komfort — der Export selbst ist durch */
    }
  };

  // Gemeinsame Wiederherstellung — aus Datei, Stand oder eingefügtem Text.
  // Vorher wird der AKTUELLE Bestand als Schutz-Backup weggeschrieben:
  // ein Restore ist damit selbst risikofrei rückgängig machbar.
  const runImport = (json: string) => einzeln('Wird wiederhergestellt …', () => importieren(json));
  // Ohne Schutz-Backup gäbe es kein Zurück: das braucht einen zweiten Tipp.
  const auchOhneSchutz = useRef(false);
  const importieren = async (json: string) => {
    const neueDateien: string[] = [];
    const merken = async (uri: Promise<string | null>) => {
      const u = await uri;
      if (u) neueDateien.push(u);
      return u;
    };
    try {
      // Erst lesen: eine falsche Datei soll keinen Schutz-Stand verdrängen.
      leseBackup(json);
      const name = await runAutoBackup(backupSlice(), new Date(), true);
      if (!name && !auchOhneSchutz.current) {
        auchOhneSchutz.current = true;
        setFeedback('Dein jetziger Bestand ließ sich vorher nicht sichern, vielleicht fehlt die Verbindung oder der Platz. Es wurde nichts ersetzt. Startest du das Wiederherstellen noch einmal, geschieht es ohne diese Sicherung.');
        return;
      }
      auchOhneSchutz.current = false;
      void ladeStaende();
      // Im Browser belegten die alten Fotos und Dokumente sonst weiter Platz,
      // ohne dass noch etwas auf sie zeigt.
      const alteDateien = web
        ? [...(await getPhotoRepository().getAll()), ...(await getDocumentRepository().getAll())].map((x) => x.uri)
        : [];
      const { lists, tasks, filters, photos, documents, termine, buchungen, ohneInhalt } = await importBackup(json, {
        setSavedFilters,
        setDayIntentions,
        setAssistantMemory,
        setTerminErinnerungen: (terminErinnerungen) => useSettings.setState({ terminErinnerungen }),
        setHaushaltKategorien: (haushaltKategorien) => useSettings.setState({ haushaltKategorien }),
        writePhotoFromBase64: (ext, daten) => merken(writePhotoFromBase64(ext, daten)),
        writeDocumentFromBase64: (ext, daten) => merken(writeDocumentFromBase64(ext, daten)),
      });
      for (const uri of alteDateien) await dateiLoeschen(uri);
      await qc.invalidateQueries();
      requestReschedule();
      hapticSuccess();
      setImportText('');
      setConfirmImport(false);
      const extras = [filters ? `${filters} Filter` : '', photos ? `${photos} Fotos` : '', documents ? `${documents} Dokumente` : '', termine ? `${termine} Termine` : '', buchungen ? `${buchungen} Buchungen` : ''].filter(Boolean);
      setFeedback(`Wiederhergestellt: ${lists} Listen, ${tasks} Aufgaben${extras.length ? ', ' + extras.join(', ') : ''}.${ohneInhalt ? ` ${ohneInhalt} Anhänge fehlen — ihre Dateien waren nicht im Backup.` : ''}`);
    } catch (e) {
      // Abgebrochen, bevor der alte Bestand angefasst wurde: die schon
      // abgelegten Dateien gehören niemandem.
      if (web) for (const uri of neueDateien) await dateiLoeschen(uri).catch(() => {});
      if (e instanceof DOMException && e.name === 'QuotaExceededError') {
        setFeedback('Der Speicher dieses Browsers reicht für dieses Backup nicht. Dein Bestand ist unverändert.');
        return;
      }
      setFeedback(e instanceof Error ? e.message : 'Import fehlgeschlagen.');
    }
  };

  const doImportFile = async () => {
    setFeedback(null);
    try {
      if (pendingFile) {
        setPendingFile(null);
        await runImport(pendingFile);
        return;
      }
      const json = await pickBackupFile();
      // runImport sichert vorher den alten Stand. Im Browser kann das am
      // Speicherplatz scheitern — deshalb dort zusätzlich eine Rückfrage.
      if (json && web) setPendingFile(json);
      else if (json) await runImport(json);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Import fehlgeschlagen.');
    }
  };

  const doImport = async () => {
    if (!confirmImport) {
      setConfirmImport(true);
      return;
    }
    await runImport(importText);
  };

  // Wiederherstellen direkt aus einem Auto-Backup-Stand (zweistufig).
  const [backupEntries, setBackupEntries] = useState<BackupEntry[]>([]);
  const ladeStaende = () => listBackups().then(setBackupEntries);
  useEffect(() => {
    void listBackups().then(setBackupEntries);
  }, []);
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null);
  const restoreFromBackup = async (name: string) => {
    if (confirmRestore !== name) {
      hapticSelect();
      setConfirmRestore(name);
      return;
    }
    setConfirmRestore(null);
    setFeedback(null);
    // WICHTIG: erst lesen, dann Schutz-Backup (runImport) — sonst überschreibt
    // das Schutz-Backup den heutigen Stand, bevor er gelesen wurde.
    const json = await readBackup(name);
    if (!json) {
      setFeedback('Backup-Datei konnte nicht gelesen werden.');
      return;
    }
    await runImport(json);
  };

  return (
    // Import-Feld liegt am Seitenende → iOS-Tastatur-Insets, damit es beim
    // Tippen sichtbar bleibt (scrollt automatisch über die Tastatur).
    <Screen withTabBar={false} automaticallyAdjustKeyboardInsets>
      <Reveal>
        <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
          <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
        </PressableScale>
        <Type variant="title" style={{ marginTop: Spacing.xs }}>Einstellungen</Type>
      </Reveal>

      <Reveal delay={60}>
        <KontoKarte />
      </Reveal>

      <Reveal delay={70}>
        <KalenderKarte />
      </Reveal>

      <Reveal delay={75}>
        <GoogleKarte />
      </Reveal>

      <NeueTermineKarte />

      <Reveal delay={80}>
        <GlassPanel>
          <Type variant="heading" style={sectionStyle}>Erscheinungsbild</Type>
          <View style={{ marginTop: Spacing.sm }}>
            <Segment werte={THEMES} wert={themePref} onWahl={setThemePref} />
          </View>

          <Seam />

          <Type variant="heading" style={sectionStyle}>Bewegung</Type>
          <View style={{ marginTop: Spacing.sm }}>
            <Segment werte={MOTIONS} wert={motionPref} onWahl={setMotionPref} />
          </View>

          {lockOfferable && (
            <>
              <Seam />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>Sperre</Type></View>
            <Schalter an={appLockEnabled} accessibilityLabel="Sperre beim Öffnen" onWechsel={() => {
                    if (appLockEnabled) {
                      // Ausschalten erst nach erfolgreicher Prüfung — sonst
                      // könnte jemand die Sperre einfach abschalten.
                      void authenticateAppLock().then((ok) => {
                        if (ok) setAppLockEnabled(false);
                      });
                    } else {
                      // Einschalten gleich einmal testen, damit klar ist, dass es geht.
                      void authenticateAppLock().then((ok) => {
                        if (ok) setAppLockEnabled(true);
                      });
                    }
                  }} />
          </View>
              <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
                Beim Öffnen mit Face ID (oder Gerätecode) entsperren — dein Journal und deine Notizen bleiben privat.
              </Type>
            </>
          )}

          <Seam />

          <Type variant="heading" style={sectionStyle}>Standard-Uhrzeit</Type>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Vorschlag für „Eigene Uhrzeit" im Editor.
          </Type>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm }}>
            {DEFAULT_TIMES.map((t) => (
              <Chip key={t} label={t} active={defaultDueTime === t} onPress={() => setDefaultDueTime(t)} />
            ))}
          </View>

          <Seam />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>Österreichische Feiertage</Type></View>
            <Schalter an={feiertage} accessibilityLabel="Österreichische Feiertage anzeigen" onWechsel={() => useSettings.setState({ feiertage: !feiertage })} />
          </View>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Die gesetzlichen Feiertage im Kalender, auf „Heute“ und in der Suche.
          </Type>

          <Seam />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>Haushaltsbuch</Type></View>
            <Schalter an={haushalt} accessibilityLabel="Haushaltsbuch verwenden" onWechsel={() => useSettings.setState({ haushalt: !haushalt })} />
          </View>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Ausgaben und Einnahmen eintragen, auch gleich in der Eingabezeile: „12,50 € Billa“. Du findest es unter „Listen“. Schaltest du es ab, verschwindet es überall, deine Einträge bleiben.
          </Type>

          <Seam />

          {web && (
            <>
              <Type variant="heading" style={sectionStyle}>Mitteilungen</Type>
              <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
                {mitteilungen === 'fehlt'
                  ? 'Dieser Browser zeigt keine Mitteilungen. Am iPhone geht es, sobald Stoa auf dem Home-Bildschirm liegt.'
                  : mitteilungen === 'gesperrt'
                    ? 'Mitteilungen sind für diese Seite gesperrt — das lässt sich in den Einstellungen des Browsers ändern.'
                    : mitteilungen === 'offen'
                      ? 'Erlaubst du sie, kommen Erinnerungen auf dieses Gerät, auch wenn Stoa geschlossen ist.'
                      : push === null
                        ? 'Dieses Gerät wird angemeldet …'
                        : push === 'an'
                          ? 'Erinnerungen kommen auf dieses Gerät, auch wenn Stoa geschlossen ist.'
                          : 'Dieser Browser ließ sich nicht für Mitteilungen anmelden. Stoa meldet sich hier nur, solange es offen ist — beim nächsten Öffnen versucht es das erneut.'}
              </Type>
              {mitteilungen === 'offen' && (
                <GlassButton
                  size="sm"
                  variant="secondary"
                  accessibilityLabel="Mitteilungen erlauben"
                  onPress={() => void mitteilungenErlauben().then(async (stand) => {
                    setPush(await pushEinrichten());
                    setMitteilungen(stand);
                    requestReschedule();
                  })}
                  style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
                >
                  <Bell size={15} color={colors.teal} strokeWidth={2.2} />
                  <Type variant="label" tone="teal">Mitteilungen erlauben</Type>
                </GlassButton>
              )}
              <Seam />
            </>
          )}
          <Type variant="heading" style={sectionStyle}>Erinnerung an Termine</Type>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Gilt für alle Termine — an jedem einzelnen lässt sich etwas anderes wählen. Hat ein Termin im iPhone-Kalender schon einen Hinweis, meldet sich nur das iPhone.
          </Type>
          <TerminMeldungen />

          <Seam />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>Sammel-Erinnerung</Type></View>
            <Schalter an={summaryEnabled} accessibilityLabel="Sammel-Erinnerung" onWechsel={() => {
                setSummaryEnabled(!summaryEnabled);
                requestReschedule();
              }} />
          </View>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Eine Mitteilung „X Dinge für heute" für Aufgaben ohne Uhrzeit.
          </Type>
          <Klapp offen={summaryEnabled}><View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm }}>
                <Type variant="caption" tone="text3">um</Type>
                {SUMMARY_TIMES.map((t) => (
                  <Chip
                    key={t}
                    label={t}
                    active={summaryTime === t}
                    onPress={() => {
                      setSummaryTime(t);
                      requestReschedule();
                    }}
                  />
                ))}
              </View></Klapp>

          <Seam />

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>Abendbetrachtung</Type></View>
            <Schalter an={journalReminderEnabled} accessibilityLabel="Erinnerung an die Abendbetrachtung" onWechsel={() => {
                const next = !journalReminderEnabled;
                setJournalReminderEnabled(next);
                void rescheduleJournalReminder(next, journalReminderTime);
              }} />
          </View>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Eine stille tägliche Erinnerung an die Frage des Abends.
          </Type>
          <Klapp offen={journalReminderEnabled}><View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm }}>
                <Type variant="caption" tone="text3">um</Type>
                {JOURNAL_TIMES.map((t) => (
                  <Chip
                    key={t}
                    label={t}
                    active={journalReminderTime === t}
                    onPress={() => {
                      setJournalReminderTime(t);
                      void rescheduleJournalReminder(true, t);
                    }}
                  />
                ))}
              </View></Klapp>
        </GlassPanel>
      </Reveal>

      <Reveal delay={140}>
        <GlassPanel>
          <Type variant="heading" style={sectionStyle}>Backup</Type>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Sichert Listen, Aufgaben, Notizen, Chats, Filter, Termin-Fotos, Dokumente und
            Abendbetrachtungen in einer Datei —{' '}
            {web
              ? 'auch die Termine. Dein Bestand liegt ohnehin in deinem Konto; die Datei ist deine eigene Kopie daneben.'
              : 'wichtig vor dem Nachsignieren (7-Tage-Zyklus) oder einer Neuinstallation.'}{' '}
            {!web && 'Dokumente über 10 MB liegen nur als Verknüpfung im Backup.'}
          </Type>
          <PressableScale accessibilityLabel="Backup jetzt ausführen" onPress={() => void einzeln('Das Backup wird gespeichert …', doAutoBackupNow)}>
              <Type variant="caption" tone="teal" style={{ marginTop: Spacing.sm }}>
                {autoBackupLabel} Tippen sichert sofort.
              </Type>
            </PressableScale>
          {web && (
            <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }}>
              {lastExportAt ? `Zuletzt als Datei gesichert: ${vorTagen(lastExportAt)}.` : 'Noch nie als Datei gesichert.'}
            </Type>
          )}
          <GlassButton
            size="sm"
            accessibilityLabel="Backup exportieren"
            onPress={() => void einzeln('Die Datei wird zusammengestellt …', doExport)}
            style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
          >
            <Download size={15} color={colors.auf} strokeWidth={2.2} />
            <Type variant="label" tone="auf">Sichern</Type>
          </GlassButton>

          {web && (
            <PressableScale
              accessibilityLabel="Termine als Kalender-Datei sichern"
              onPress={() => void alleTermine().then((t) => shareBackup(baueIcs(t), 'stoa-termine.ics', 'text/calendar'))}
              style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
            >
              <Type variant="caption" tone="teal">Nur die Termine aus dem Stoa-Kalender als Datei — für Apple, Google oder Outlook</Type>
            </PressableScale>
          )}

          <Seam />

          <Type variant="heading" style={sectionStyle}>Wiederherstellen</Type>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Ersetzt den kompletten Bestand durch ein Backup.
            {web
              ? ' Auch eines vom iPhone: wer dort „Sichern“ tippt, nimmt seine Kalendertermine als Abschrift mit.'
              : ' Termine aus einem Backup der Web-App legt Stoa hier nicht an — der iPhone-Kalender bleibt unberührt.'}
          </Type>
          {(fileBackupAvailable || web) && (
            <GlassButton
              size="sm"
              variant="secondary"
              accessibilityLabel="Backup aus Datei wählen"
              onPress={() => void doImportFile()}
              style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
            >
              <FolderOpen size={15} color={colors.danger} strokeWidth={2.2} />
              <Type variant="label" style={{ color: colors.danger }}>
                {pendingFile ? 'Wirklich ersetzen? Tippe erneut.' : 'Aus Datei wählen'}
              </Type>
            </GlassButton>
          )}
          {backupEntries.length > 0 && (
            <View style={{ marginTop: Spacing.md, gap: 2 }}>
              <Type variant="caption" tone="text3">Oder einen automatischen Stand zurückspielen:</Type>
              {backupEntries.map((b) => (
                <PressableScale
                  key={b.name}
                  accessibilityLabel={`Backup vom ${b.date} wiederherstellen`}
                  onPress={() => void restoreFromBackup(b.name)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
                >
                  <Download size={13} color={confirmRestore === b.name ? colors.danger : colors.text3} strokeWidth={2} />
                  <Type variant="caption" tone={confirmRestore === b.name ? 'danger' : 'text2'} tabular>
                    {confirmRestore === b.name ? `${b.date} — Bestand ersetzen? Tippe erneut.` : b.date}
                  </Type>
                </PressableScale>
              ))}
            </View>
          )}
          <PressableScale
            accessibilityLabel={showJsonImport ? 'JSON-Einfügen einklappen' : 'Backup-JSON direkt einfügen'}
            onPress={() => {
              hapticSelect();
              setShowJsonImport((v) => !v);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.md }}
          >
            <Type variant="caption" tone="text3">
              Oder Backup-JSON direkt einfügen{fileBackupAvailable ? ' (ohne Fotos)' : ''}
            </Type>
            <DisclosureChevron open={showJsonImport} color={colors.text3} />
          </PressableScale>
          <Klapp offen={showJsonImport}><>
          <TextInput
            value={importText}
            onChangeText={(v) => {
              setImportText(v);
              setConfirmImport(false);
              setFeedback(null);
            }}
            placeholder='{"app":"stille", …}'
            placeholderTextColor={colors.text3}
            multiline
            accessibilityLabel="Backup-JSON"
            style={[
              {
                marginTop: Spacing.sm,
                minHeight: 72,
                maxHeight: 140,
                borderRadius: R.md,
                borderWidth: 1,
                borderColor: colors.chipBorder,
                backgroundColor: colors.chip,
                padding: Spacing.sm,
                fontSize: T.sm,
                color: colors.text,
                textAlignVertical: 'top',
              },
              webNoOutline,
            ]}
          />
          <GlassButton
            size="sm"
            variant="secondary"
            accessibilityLabel="Backup importieren"
            onPress={() => void doImport()}
            disabled={importText.trim().length === 0}
            style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
          >
            <Upload size={15} color={confirmImport ? colors.danger : colors.teal} strokeWidth={2.2} />
            <Type variant="label" style={{ color: confirmImport ? colors.danger : colors.teal }}>
              {confirmImport ? 'Wirklich ersetzen? Tippe erneut.' : 'Importieren'}
            </Type>
          </GlassButton>
          </></Klapp>
          {feedback && (
            <Type variant="caption" tone="text2" style={{ marginTop: Spacing.sm }}>
              {feedback}
            </Type>
          )}
        </GlassPanel>
      </Reveal>

      <Reveal delay={170}>
        <GlassPanel>
          <Type variant="heading" style={sectionStyle}>Umzug von Apple-Apps</Type>
          {deviceRemindersAvailable && (
            <>
              <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
                Holt deine offenen Apple-Erinnerungen als Aufgaben herüber — rein lesend, beliebig
                wiederholbar, ohne Duplikate.
              </Type>
              <GlassButton
                size="sm"
                accessibilityLabel="Aus Apple Erinnerungen importieren"
                onPress={() => setShowReminderImport(true)}
                style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
              >
                <CloudDownload size={15} color={colors.auf} strokeWidth={2.2} />
                <Type variant="label" tone="auf">Aus Apple Erinnerungen</Type>
              </GlassButton>
              <Seam />
            </>
          )}
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Apple Notizen haben keine Schnittstelle — der Umzug geht per Kopieren &amp; Einfügen,
            Notiz für Notiz.
          </Type>
          <GlassButton
            size="sm"
            variant="secondary"
            accessibilityLabel="Notizen einfügen"
            onPress={() => setShowPasteNote(true)}
            style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}
          >
            <ClipboardPaste size={15} color={colors.teal} strokeWidth={2.2} />
            <Type variant="label" tone="teal">Notizen einfügen</Type>
          </GlassButton>
        </GlassPanel>
      </Reveal>

      <Reveal delay={190}>
        <GlassPanel>
          <Type variant="heading" style={sectionStyle}>Assistent</Type>
          <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
            Nutzt deinen eigenen Google-Gemini-Schlüssel (dauerhaft kostenloses Kontingent) — Anfragen
            gehen direkt vom Gerät an Google, ohne Mittelsmann. {web
              ? 'Ohne Schlüssel geht nichts an Google. Er bleibt in diesem Browser und wandert nicht ins Konto — trage ihn auf jedem Gerät einmal ein.'
              : 'Ohne Schlüssel bleibt die App vollständig offline.'}
          </Type>
          {/* Kein zweiter Knopf: wir stehen bereits in den Einstellungen. */}
          <SchluesselWeg einstellungen={false} />
          <InsetField style={{ marginTop: Spacing.md }}>
            <TextInput
              value={geminiApiKey}
              onChangeText={onChangeApiKey}
              placeholder="Gemini-API-Schlüssel einfügen…"
              placeholderTextColor={colors.text3}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              accessibilityLabel="Gemini-API-Schlüssel"
              style={[{ padding: Spacing.sm, fontSize: T.sm, color: colors.text }, webNoOutline]}
            />
          </InsetField>
          {geminiApiKey.length > 0 && (
            <Type variant="caption" tone="teal" style={{ marginTop: Spacing.sm }}>
              Assistent aktiv — Einstieg über ✨ auf „Heute" oder aus einem Termin heraus.
            </Type>
          )}
          {/* Welches Modell wirklich antwortet: Google zieht Namen zurück, und bei
              Überlast weicht die App aus — hier sieht man, wohin. */}
          {assistantModel.length > 0 && geminiApiKey.length > 0 && (
            <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }} tabular>
              {`Zuletzt geantwortet: ${assistantModel}`}
            </Type>
          )}

          {geminiApiKey.length > 0 && (
            <>
              <Seam />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md }}>
            <View style={{ flex: 1 }}><Type variant="heading" style={sectionStyle}>App-Überblick</Type></View>
            <Schalter an={assistantContextEnabled} accessibilityLabel="App-Überblick für den Assistenten" onWechsel={() => setAssistantContextEnabled(!assistantContextEnabled)} />
          </View>
              <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
                Der Assistent sieht bei jeder Frage die Termine der nächsten fünf Wochen, offene Aufgaben,
                Listen, Notiz-Titel{haushalt ? ', Personen und dein Haushaltsbuch' : ' und Personen'}. Reicht das nicht, schlägt er selbst nach: in
                erledigten Aufgaben, in Notizen{haushalt ? ', in früheren Ausgaben' : ''} und im ganzen Kalender. Ändern, verschieben oder wegräumen schlägt er nur vor —
                es geschieht erst, wenn du es übernimmst. Die Abendbetrachtung bleibt immer außen vor.
              </Type>

              <Seam />
              <Type variant="heading" style={sectionStyle}>Merkzettel</Type>
              <Type variant="caption" tone="text3" style={{ marginTop: 2 }}>
                Feste Vorgaben, die bei jeder Anfrage mitgehen — deine Regeln, von dir geschrieben.
                Die App lernt hier nichts von selbst. Zum Beispiel: „Besorgungen kommen in die Liste
                Erledigungen." · „Termine bitte nie vor 9 Uhr." · „Sport heißt bei mir dienstags abends."
              </Type>
              <InsetField style={{ marginTop: Spacing.sm }}>
                <TextInput
                  value={assistantMemory}
                  onChangeText={(v) => setAssistantMemory(v.slice(0, MEMORY_LIMIT))}
                  placeholder="Eine Vorgabe pro Zeile…"
                  placeholderTextColor={colors.text3}
                  multiline
                  accessibilityLabel="Merkzettel für den Assistenten"
                  {...keyboardDoneProps}
                  style={[
                    {
                      padding: Spacing.sm,
                      minHeight: 96,
                      fontSize: T.sm,
                      lineHeight: T.sm * 1.45,
                      color: colors.text,
                      textAlignVertical: 'top',
                    },
                    webNoOutline,
                  ]}
                />
              </InsetField>
              <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }} tabular>
                {assistantMemory.trim().length} / {MEMORY_LIMIT} Zeichen
              </Type>
            </>
          )}
        </GlassPanel>
      </Reveal>

      <Reveal delay={200}>
        <Type variant="caption" tone="text3" style={{ textAlign: 'center', marginTop: Spacing.sm }}>
          Stoa · Version {appVersion}
        </Type>
      </Reveal>
      <KeyboardDoneBar />

      {showReminderImport && <ImportRemindersSheet onClose={() => setShowReminderImport(false)} />}
      {showPasteNote && <PasteNoteSheet onClose={() => setShowPasteNote(false)} />}
    </Screen>
  );
}
