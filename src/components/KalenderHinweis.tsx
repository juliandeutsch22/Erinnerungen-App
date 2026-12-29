// KalenderHinweis.tsx — am Ende des Kalenders in der Web-App: woher die Termine
// kommen, und der Weg zum Verbinden oder Reparieren.
import { useRouter } from 'expo-router';
import React from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useGoogleKonto } from '@/data/web/googleKontoTyp';
import { useGoogle } from '@/data/web/googleTyp';
import { useIcloud } from '@/data/web/icloudTyp';
import { Spacing } from '@/theme/theme.tokens';

export function KalenderHinweis() {
  const router = useRouter();
  const iphone = useIcloud((s) => s.benutzer !== null);
  const passwort = useIcloud((s) => s.benutzer !== null && s.problem === 'kennwort');
  const angemeldet = useGoogleKonto((s) => s.benutzer !== null);
  const abgelaufen = useGoogleKonto((s) => s.benutzer !== null && s.problem === 'kennwort');
  const adressen = useGoogle((s) => s.kalender.length > 0);
  const google = angemeldet || adressen;
  const adresse = useGoogle((s) => s.kalender.some((k) => k.problem === 'adresse'));
  const text = passwort
    ? { ton: 'warning' as const, satz: 'Apple nimmt das Passwort für den iPhone-Kalender nicht mehr an — neu verbinden' }
    : abgelaufen
    ? { ton: 'warning' as const, satz: 'Google nimmt die Anmeldung nicht mehr an — neu anmelden' }
    : adresse
      ? { ton: 'warning' as const, satz: 'Google kennt die Adresse eines Kalenders nicht mehr — neu verbinden' }
      : !iphone && !google
        ? { ton: 'teal' as const, satz: 'iPhone- oder Google-Kalender verbinden' }
        : { ton: 'text3' as const, satz: `Mit ${iphone && google ? 'iPhone und Google' : iphone ? 'deinem iPhone-Kalender' : 'Google'} verbunden — einstellen` };
  return (
    <PressableScale accessibilityLabel={text.satz} onPress={() => router.push('/einstellungen')} style={{ alignSelf: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md }}>
      <Type variant="label" tone={text.ton} style={{ textAlign: 'center' }}>{text.satz}</Type>
    </PressableScale>
  );
}
