// TimeField.tsx — Uhrzeit-Auswahl wie in den iOS-Apps: eine kompakte Pille mit
// der aktuellen Zeit, die beim Antippen ein natives Spinner-Rad aufklappt.
// Nativ über @react-native-community/datetimepicker; im Web das
// Zeitfeld des Browsers.
import React, { useState } from 'react';
import { Platform, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { hapticSelect } from '@/lib/haptics';
import { Schrift } from '@/theme/schrift';
import { useColors, useScheme } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const VALID = /^\d{1,2}:\d{2}$/;

function parse(value: string): Date {
  const d = new Date();
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (m) d.setHours(Math.min(23, Number(m[1])), Math.min(59, Number(m[2])), 0, 0);
  else d.setHours(9, 0, 0, 0);
  return d;
}

function fmt(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function TimeField({
  value,
  onChange,
  accessibilityLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const scheme = useScheme();
  const [open, setOpen] = useState(false);

  const pill = (active: boolean) => (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ expanded: active }}
      onPress={() => {
        hapticSelect();
        setOpen((v) => !v);
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs,
        paddingVertical: Spacing.sm,
        paddingHorizontal: Spacing.md,
        borderRadius: R.md,
        minHeight: 44,
        backgroundColor: active ? colors.auswahl : colors.bg2,
        borderWidth: 1,
        borderColor: active ? colors.auswahlKontur : colors.border2,
      }}
    >
      <Type variant="label" tabular style={{ color: active ? colors.teal : colors.text2 }}>
        {VALID.test(value) ? value : '––:––'}
      </Type>
    </PressableScale>
  );

  if (!native) {
    // Web: das Zeitfeld des Browsers — am Telefon mit dessen eigenem Rad. Der
    // frühere freie Text ließ „9 Uhr" zu und speicherte dann still 09:00.
    return React.createElement('input', {
      type: 'time',
      value: VALID.test(value) ? value.padStart(5, '0') : '',
      'aria-label': accessibilityLabel,
      onChange: (e: { target: { value: string } }) => {
        if (VALID.test(e.target.value)) onChange(e.target.value);
      },
      style: {
        font: 'inherit',
        fontFamily: Schrift.text,
        fontVariantNumeric: 'tabular-nums',
        // Unter 16 px vergrößert Safari am iPhone beim Antippen die Seite.
        fontSize: 16,
        color: colors.text,
        colorScheme: scheme,
        padding: `${Spacing.sm}px ${Spacing.md}px`,
        borderRadius: R.md,
        border: `1px solid ${colors.border2}`,
        backgroundColor: colors.sunk,
        minHeight: 44,
        minWidth: 84,
      },
    });
  }

  // Lazy require, damit der Web-Bundle das native Modul nicht zieht.
  const DateTimePicker = require('@react-native-community/datetimepicker').default;

  return (
    <View>
      {pill(open)}
      <Klapp offen={open}>
        <View style={{ marginTop: Spacing.sm, alignItems: 'center', borderRadius: R.lg, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border }}>
          <DateTimePicker
            value={parse(value)}
            mode="time"
            display="spinner"
            themeVariant={scheme}
            textColor={colors.text}
            minuteInterval={5}
            style={{ height: 180, alignSelf: 'stretch' }}
            onChange={(_event: unknown, date?: Date) => {
              if (date) onChange(fmt(date));
            }}
          />
        </View>
      </Klapp>
    </View>
  );
}
