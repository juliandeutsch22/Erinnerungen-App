// Kosten.tsx — was eine Aufgabe, eine Liste oder eine Person gekostet hat, dort, wo
// man sie ansieht. Mit dem Weg, gleich etwas einzutragen.
import { Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Zeile } from '@/components/Zeile';
import { useBuchungen } from '@/data/haushaltQueries';
import type { NeueBuchung } from '@/data/types';
import { addDays } from '@/lib/dates';
import { neueBuchung } from '@/lib/fenster';
import { hapticSelect } from '@/lib/haptics';
import { alleVorkommen, bilanz, euro, naechstesMal, type Vorkommen } from '@/lib/haushalt';
import { useToday } from '@/lib/useToday';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

import { BuchungZeile } from './BuchungZeile';

const ZUERST = 5;

export function Kosten({
  fuer,
  vorgabe,
  onNavigate,
  davor,
}: {
  fuer: { taskId: string } | { listId: string } | { personId: string };
  /** Womit ein neuer Eintrag beginnt; ohne steht nur die Verknüpfung drin. */
  vorgabe?: Partial<NeueBuchung>;
  /** Vor dem Öffnen: ein Fenster darunter schließen. */
  onNavigate?: () => void;
  /** Trenner davor — nur, wenn es den Abschnitt gibt. */
  davor?: React.ReactNode;
}) {
  const colors = useColors();
  const today = useToday();
  const an = useSettings((s) => s.haushalt);
  const { data } = useBuchungen();
  const [alle, setAlle] = useState(false);
  const [feld, id] = Object.entries(fuer)[0] as ['taskId' | 'listId' | 'personId', string];

  const { bisher, liste } = useMemo(() => {
    const meine = (data ?? []).filter((b) => b[feld] === id);
    const war = alleVorkommen(meine, '1900-01-01', today);
    const kommt = meine.map((b) => naechstesMal(b, addDays(today, 1))).filter((v): v is Vorkommen => v !== null).sort((a, b) => (a.tag < b.tag ? 1 : -1));
    return { bisher: bilanz(war), liste: [...kommt, ...war] };
  }, [data, feld, id, today]);

  if (!an) return null;
  const summe = [bisher.aus > 0 || bisher.ein === 0 ? euro(bisher.aus) : null, bisher.ein > 0 ? `+${euro(bisher.ein)}` : null].filter(Boolean).join(' · ');

  return (
    <>
      {davor}
      <View style={{ gap: Spacing.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm }}>
          <Type variant="eyebrow" tone="text3">{feld === 'listId' ? 'Kosten' : 'Ausgaben'}</Type>
          {liste.length > 0 && <Type variant="caption" tone="text2" tabular accessibilityLabel={`Bisher ${summe}`}>{summe}</Type>}
        </View>
        {liste.length > 0 && (
          <View>
            {(alle ? liste : liste.slice(0, ZUERST)).map((v) => (
              <Zeile key={`${v.buchung.id}-${v.tag}`}>
                <BuchungZeile v={v} today={today} mitDatum onOeffnen={onNavigate} />
              </Zeile>
            ))}
          </View>
        )}
        {!alle && liste.length > ZUERST && (
          <PressableScale accessibilityLabel={`Alle ${liste.length} Einträge anzeigen`} onPress={() => setAlle(true)} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs + 2 }}>
            <Type variant="label" tone="teal">Alle {liste.length} anzeigen</Type>
          </PressableScale>
        )}
        <PressableScale
          accessibilityLabel="Ausgabe eintragen"
          onPress={() => {
            hapticSelect();
            onNavigate?.();
            neueBuchung({ ...vorgabe, ...fuer });
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
        >
          <View style={{ width: 16, alignItems: 'center' }}>
            <Plus size={16} color={colors.teal} strokeWidth={2.2} />
          </View>
          <Type variant="label" tone="teal">Ausgabe eintragen</Type>
        </PressableScale>
      </View>
    </>
  );
}
