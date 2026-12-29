// DayCell.tsx — EINE Tageszelle für beide Kalender. Kern des Überlappungs-Fixes:
// die Auswahl-/Heute-Markierung ist ein Kreis mit `width: 88%` (gedeckelt per
// maxWidth) und `aspectRatio: 1` — sie kann die Spalte NIE überfüllen, es bleibt
// immer ein Abstand zum Nachbartag. Punkt-Marker sitzen unter dem Kreis.
import React from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useColors } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function DayCell({
  day,
  dateStr,
  monthLabel,
  inMonth,
  selected,
  today,
  disabled,
  feiertag,
  dots,
  size,
  onSelect,
  onLongPress,
}: {
  day: number;
  dateStr: string;
  monthLabel: string;
  inMonth: boolean;
  selected: boolean;
  today: boolean;
  disabled: boolean;
  /** Name des Feiertags — die Zahl steht dann unterstrichen in Petrol. */
  feiertag?: string | null;
  /** Punkt-Farben (max. 3). undefined = keine Marker-Zeile (kompakter Editor-Kalender). */
  dots?: string[];
  /** Maximale Kantenlänge in pt (responsiv nach unten). */
  size: number;
  onSelect: (date: string) => void;
  /** Langes Drücken auf den Tag (z. B. „Neuer Termin an diesem Tag"). */
  onLongPress?: (date: string) => void;
}) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: 3, gap: 3 }}>
      <PressableScale
        accessibilityLabel={`${day}. ${monthLabel}${feiertag ? `, ${feiertag},` : ''} auswählen`}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={() => onSelect(dateStr)}
        onLongPress={onLongPress ? () => onLongPress(dateStr) : undefined}
        pressedScale={0.9}
        style={{
          width: '88%',
          maxWidth: size,
          aspectRatio: 1,
          borderRadius: R.sm,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.32 : 1,
          backgroundColor: selected ? colors.fill : 'transparent',
          borderWidth: today && !selected ? 1.5 : 0,
          borderColor: colors.teal,
        }}
      >
        <Type
          variant="label"
          tabular
          style={{ color: selected ? colors.auf : today || (feiertag && inMonth) ? colors.teal : inMonth ? colors.text : colors.text3, textDecorationLine: feiertag && inMonth ? 'underline' : 'none' }}
        >
          {day}
        </Type>
      </PressableScale>
      {dots !== undefined && (
        <View style={{ flexDirection: 'row', gap: 3, height: 5 }}>
          {dots.slice(0, 3).map((c, i) => (
            <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c }} />
          ))}
        </View>
      )}
    </View>
  );
}
