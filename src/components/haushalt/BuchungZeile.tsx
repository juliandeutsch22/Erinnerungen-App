// BuchungZeile.tsx — eine Ausgabe oder Einnahme in einer Liste. Der Betrag steht
// rechts untereinander; Farbe trägt er keine: eine Ausgabe ist kein Fehler.
import { Repeat, Trash2 } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Wischzeile } from '@/components/Wischzeile';
import { useHaushaltTun } from '@/data/haushaltQueries';
import { formatDueDate } from '@/lib/dates';
import { oeffneBuchung } from '@/lib/fenster';
import { euro, kategorieVon, mitVorzeichen, type Vorkommen } from '@/lib/haushalt';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

import { kategorieIcon } from './icons';

export function KategorieZeichen({ icon, size = 18, color }: { icon: string; size?: number; color: string }) {
  return React.createElement(kategorieIcon(icon), { size, color, strokeWidth: 2 });
}

export function BuchungZeile({
  v,
  today,
  mitDatum = false,
  zusatz,
  umfang,
  onOeffnen,
}: {
  v: Vorkommen;
  today: string;
  /** Wo keine Tage darüber stehen. */
  mitDatum?: boolean;
  /** Statt Kategorie: Person, Liste … */
  zusatz?: string;
  umfang?: 'mal' | 'ab';
  /** Vorher etwas schließen. */
  onOeffnen?: () => void;
}) {
  const colors = useColors();
  const tun = useHaushaltTun();
  const kategorien = useSettings((s) => s.haushaltKategorien);
  const b = v.buchung;
  const k = kategorieVon(kategorien, b);
  const unten = [mitDatum ? formatDueDate(v.tag, today) : null, b.titel === k.name ? null : k.name, zusatz].filter(Boolean).join(' · ');
  return (
    <Wischzeile
      nachLinks={{
        label: b.rrule ? 'Streichen' : 'Löschen',
        Icon: Trash2,
        entfernt: true,
        onAktion: () => void (b.rrule ? tun.diesesMal(b, v.tag, null) : tun.loeschen(b)),
      }}
    >
      <PressableScale
        accessibilityLabel={`${b.titel}, ${mitVorzeichen(v.betrag, b.art)}, ${formatDueDate(v.tag, today)}, öffnen`}
        onPress={() => {
          onOeffnen?.();
          oeffneBuchung(v, umfang);
        }}
        pressedScale={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2, minHeight: 48 }}
      >
        <View style={{ width: 24, alignItems: 'center' }}>
          <KategorieZeichen icon={k.icon} color={colors.text3} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
            <Type variant="body" numberOfLines={1} style={{ flexShrink: 1 }}>{b.titel}</Type>
            {b.rrule && <Repeat size={12} color={colors.text3} strokeWidth={2} />}
          </View>
          {unten !== '' && <Type variant="caption" tone="text3" numberOfLines={1} tabular>{unten}</Type>}
        </View>
        <Type variant="body" tabular tone={b.art === 'ein' ? 'teal' : 'text'}>{b.art === 'ein' ? mitVorzeichen(v.betrag, 'ein') : euro(v.betrag)}</Type>
      </PressableScale>
    </Wischzeile>
  );
}
