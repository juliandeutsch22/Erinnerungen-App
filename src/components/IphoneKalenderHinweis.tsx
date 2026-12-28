// IphoneKalenderHinweis.tsx — am Ende des Kalenders in der Web-App: woher die
// Termine kommen, und der Weg zum Verbinden oder Reparieren.
import { useRouter } from 'expo-router';
import React from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useIcloud } from '@/data/web/icloudTyp';
import { Spacing } from '@/theme/theme.tokens';

export function IphoneKalenderHinweis() {
  const router = useRouter();
  const benutzer = useIcloud((s) => s.benutzer);
  const problem = useIcloud((s) => s.problem);
  const text =
    benutzer === null
      ? { ton: 'teal' as const, satz: 'iPhone-Kalender verbinden' }
      : problem === 'kennwort'
        ? { ton: 'warning' as const, satz: 'Apple nimmt das Passwort für den iPhone-Kalender nicht mehr an — neu verbinden' }
        : { ton: 'text3' as const, satz: 'Mit deinem iPhone-Kalender verbunden — einstellen' };
  return (
    <PressableScale accessibilityLabel={text.satz} onPress={() => router.push('/einstellungen')} style={{ alignSelf: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md }}>
      <Type variant="label" tone={text.ton} style={{ textAlign: 'center' }}>{text.satz}</Type>
    </PressableScale>
  );
}
