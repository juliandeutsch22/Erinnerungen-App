import '@/global.css';

import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_400Regular_Italic } from '@expo-google-fonts/dm-sans/400Regular_Italic';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { SourceSerif4_400Regular } from '@expo-google-fonts/source-serif-4/400Regular';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, Text, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppLockGate } from '@/components/AppLockGate';
import { KontoTor } from '@/components/KontoTor';
import { Seitenfahrt } from '@/components/Seitenfahrt';
import { Seitenleiste } from '@/components/Seitenleiste';
import { Fenster } from '@/components/Fenster';
import { UndoBar } from '@/components/UndoBar';
import { AufgabenBezug } from '@/data/aufgabenBezug';
import { setOnTasksChanged } from '@/data/queries';
import { setModelPersister } from '@/lib/gemini';
import { isAutoBackupDue, runAutoBackup } from '@/lib/autoBackup';
import { runOrphanDocumentSweep } from '@/lib/orphanDocuments';
import { rettungEinloesen, rettungOffen } from '@/lib/rettung';
import { speicherfehler } from '@/lib/fehlersatz';
import { melde } from '@/lib/undo';
import { useFremdeAenderung } from '@/lib/useFremdeAenderung';
import { einstellungenAbgleichen, webStart } from '@/lib/webStart';
import { getSecureKey, setSecureKey } from '@/lib/secureKey';
import {
  ensureNotificationPermission,
  registerNotificationCategories,
  requestReschedule,
  rescheduleJournalReminder,
  useNotificationResponses,
} from '@/lib/notifications';
import { backupSlice, useSettings } from '@/theme/settings.store';
import { useBreit, webAbschneiden } from '@/theme/layout';
import { Schrift } from '@/theme/schrift';
import { darkColors, lightColors, R } from '@/theme/theme.tokens';
import { ThemeProvider, useColors, useScheme } from '@/theme/ThemeProvider';

/** Was davon abhängt, wann sich etwas meldet: ändert es sich, gilt der Plan neu. */
const MELDEWAHL = [
  'terminVorgabe', 'terminVorgabeGanztags', 'terminStill', 'terminErinnerungen', 'icloudAus',
  'summaryEnabled', 'summaryTime', 'journalReminderEnabled', 'journalReminderTime',
] as const;

function RootStack() {
  const colors = useColors();
  const scheme = useScheme();
  const breit = useBreit();
  useNotificationResponses();

  // App wacht auf (iOS hält sie tagelang im Speicher): Queries invalidieren →
  // Screens rendern neu und rechnen „heute" frisch — sonst zeigt der
  // Morgen-Blick noch den gestrigen Tagesplan.
  const qc = useQueryClient();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      void qc.invalidateQueries();
      // In der Kalender-App kann sich ein Termin verschoben haben.
      requestReschedule();
    });
    return () => sub.remove();
  }, [qc]);

  // Web: ein anderer Tab oder ein anderes Gerät hat etwas gespeichert.
  useFremdeAenderung(() => {
    void qc.invalidateQueries();
    requestReschedule();
  });
  useEffect(() => einstellungenAbgleichen(), []);

  // Erinnerungs-Engine: bei App-Start + nach jeder Datenänderung wird das
  // Planungsfenster neu aufgebaut (64er-Limit, Fahrplan §5). Im Web wird der
  // Plan für den Server vorgemerkt (pushPlan.ts).
  const hydrated = useSettings((s) => s._hasHydrated);

  // Welches Modell zuletzt geantwortet hat, steht in den Einstellungen. Erst nach
  // der Hydration, sonst überschreibt der geladene Zustand den frischen Fund.
  useEffect(() => {
    if (hydrated) setModelPersister((modell) => useSettings.getState().setAssistantModel(modell));
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void (async () => {
      await registerNotificationCategories();
      await ensureNotificationPermission();
      requestReschedule();

      // Gemini-Schlüssel aus der Keychain in den Speicher holen. Migration:
      // lag er noch im alten Persist (Store hat einen, Keychain nicht),
      // wandert er einmalig in die Keychain.
      const state = useSettings.getState();

      // Journal-Erinnerung neu aufsetzen — überlebt sonst keine Neuinstallation.
      await rescheduleJournalReminder(state.journalReminderEnabled, state.journalReminderTime, false);

      const secure = await getSecureKey();
      if (secure && !state.geminiApiKey) state.setGeminiApiKey(secure);
      else if (!secure && state.geminiApiKey) await setSecureKey(state.geminiApiKey);

      // Stilles Wochen-Backup: in den Dateien-Ordner bzw. ins Konto.
      if (isAutoBackupDue(state.lastAutoBackupAt)) {
        const name = await runAutoBackup(backupSlice());
        if (name) useSettings.getState().setLastAutoBackupAt(new Date().toISOString());
      }

      // Dokumente gelöschter Termine entsorgen (60-Tage-Schonfrist, nur nativ).
      await runOrphanDocumentSweep();
    })();
    setOnTasksChanged(requestReschedule);
    // Auch was ein anderes Gerät umgestellt hat, kommt hier an.
    const ende = useSettings.subscribe((s, vorher) => {
      if (MELDEWAHL.some((k) => s[k] !== vorher[k])) requestReschedule();
    });
    return () => {
      ende();
      setOnTasksChanged(null);
    };
  }, [hydrated]);

  // Erst nachtragen, was beim letzten Schließen offen blieb — sonst läse ein
  // Bildschirm noch den alten Text und schriebe ihn später zurück.
  const [nachgetragen, setNachgetragen] = useState(() => !rettungOffen());
  useEffect(() => {
    if (!nachgetragen) void rettungEinloesen().catch(() => {}).finally(() => setNachgetragen(true));
  }, [nachgetragen]);
  if (!nachgetragen) return null;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <AppLockGate>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {breit && <Seitenleiste />}
          <View style={[{ flex: 1 }, webAbschneiden]}>
            <AufgabenBezug>
              <Stack
                screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
                screenLayout={({ route, children }) => <Seitenfahrt name={route.name}>{children}</Seitenfahrt>}
              />
            </AufgabenBezug>
            {/* Über allen Bildschirmen, damit ein Schritt zurück auch dann noch
                angeboten wird, wenn man nach dem Abhaken weitergegangen ist. */}
            <Fenster />
            <UndoBar />
          </View>
        </View>
      </AppLockGate>
    </>
  );
}

// Wurzel-ErrorBoundary (expo-router): fängt Render-Fehler ab und zeigt eine
// ruhige Wiederherstellungs-Ansicht statt eines weißen Screens.
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  // Ohne ThemeProvider: der Fehler kann über ihm liegen.
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: colors.bg }}>
        <Text style={{ color: colors.text, fontSize: 22, fontFamily: Schrift.titel, textAlign: 'center' }}>Etwas ist schiefgelaufen.</Text>
        <Text style={{ color: colors.text2, fontSize: 15, fontFamily: Schrift.text, textAlign: 'center' }}>
          Deine Daten sind sicher — {Platform.OS === 'web' ? 'sie liegen in deinem Konto' : 'sie liegen lokal auf deinem Gerät'}.
        </Text>
        {__DEV__ && (
          <Text style={{ color: colors.text3, fontSize: 12, textAlign: 'center' }}>{error.message}</Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Erneut versuchen"
          onPress={() => { void retry(); }}
          style={{ marginTop: 8, minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, borderRadius: R.md, backgroundColor: colors.fill }}
        >
          <Text style={{ color: colors.auf, fontSize: 15, fontFamily: Schrift.mittel }}>Erneut versuchen</Text>
        </Pressable>
      </View>
    </SafeAreaProvider>
  );
}

webStart();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ DMSans_400Regular, DMSans_400Regular_Italic, DMSans_500Medium, DMSans_600SemiBold, SourceSerif4_400Regular });
  const queryClient = useMemo(
    () =>
      new QueryClient({
        // Gelesen und geschrieben wird immer hier im Gerät. Die Vorgabe hielte ohne
        // Netz jede Änderung zurück — sie stünde nicht einmal auf dem Bildschirm.
        defaultOptions: { queries: { networkMode: 'always' }, mutations: { networkMode: 'always' } },
        // Ein Speicherfehler darf nicht still bleiben: der Eintrag stünde sonst
        // scheinbar da und wäre beim nächsten Öffnen weg.
        mutationCache: new MutationCache({
          onError: (e) => melde(speicherfehler(e)),
        }),
        queryCache: new QueryCache({
          onError: () => melde('Der Bestand lässt sich gerade nicht lesen. Lade Stoa neu.'),
        }),
      }),
    [],
  );

  // Fonts blockieren das erste Render nicht hart: bis sie da sind, fällt Type auf
  // System-Font zurück (Headings sehen kurz neutral aus). Verhindert einen leeren Screen.
  void fontsLoaded;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            {/* Web: erst anmelden. Darunter läuft nichts an, was Daten liest. */}
            <KontoTor>
              <RootStack />
            </KontoTor>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
