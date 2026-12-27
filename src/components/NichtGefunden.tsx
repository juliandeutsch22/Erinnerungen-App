// NichtGefunden.tsx — ruhige Auskunft, wenn eine Adresse ins Leere führt: ein
// altes Lesezeichen, ein gelöschter Eintrag, ein Tippfehler.
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React, { useState } from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/StateView';
import { zurueck } from '@/lib/zurueck';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function NichtGefunden({ title, body }: { title: string; body: string }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Screen withTabBar={false}>
      <Reveal>
        <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
          <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
        </PressableScale>
        <EmptyState title={title} body={body} />
      </Reveal>
    </Screen>
  );
}

/**
 * Gibt es den Eintrag wirklich nicht? Erst „ja", wenn der Bestand fertig geladen
 * ist — und nie mehr, sobald er einmal da war: beim Löschen verschwindet er
 * einen Moment vor dem Bildschirm, und da soll nichts aufblitzen.
 */
export function useFehlt(gefunden: boolean, abfrage: { data: unknown; isFetching: boolean }): boolean {
  const [gesehen, setGesehen] = useState(false);
  if (gefunden && !gesehen) setGesehen(true);
  return !gefunden && !gesehen && abfrage.data !== undefined && !abfrage.isFetching;
}
