// UndoBar.tsx — das Angebot, einen Schritt zurückzugehen.
//
// Eine kleine Meldung, die kurz über dem unteren Rand auftaucht und von selbst
// wieder geht. Kein Alarm, kein Zähler: sie sagt, was passiert ist, und bietet
// EINEN Weg zurück.
//
// Sie sitzt bewusst ÜBER der Eingabezeile statt darüber zu liegen — eine
// Meldung, die das Feld verdeckt, während man tippt, ist schlimmer als keine.
import { Undo2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glass } from '@/components/Glass';
import { PopIn } from '@/components/PopIn';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { runUndo, UNDO_MS, useUndo } from '@/lib/undo';
import { MAX_CONTENT_WIDTH, useFussraum } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Shadow, Spacing } from '@/theme/theme.tokens';

export function UndoBar() {
  const colors = useColors();
  const unten = useFussraum({ insel: true, zeile: true }) - Spacing.lg;
  const entry = useUndo((s) => s.entry);
  const clear = useUndo((s) => s.clear);
  // Der Zeitstempel im Key sorgt dafür, dass ein NEUER Schritt die Leiste neu
  // auftreten lässt, statt den alten Text stillschweigend zu ersetzen.
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!entry) return undefined;
    setTick((t) => t + 1);
    const timer = setTimeout(clear, UNDO_MS);
    return () => clearTimeout(timer);
  }, [entry, clear]);

  // Beim Gehen steht der Text noch, bis die Meldung ausgeblendet ist.
  const [gezeigt, setGezeigt] = useState(entry);
  if (entry && entry !== gezeigt) setGezeigt(entry);
  if (!gezeigt) return null;

  return (
    <View
      {...({ dataSet: { meldung: '' } } as object)}
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingBottom: unten }]}
    >
      <PopIn key={tick} von={0.96} ty={14} feder="gentle" sichtbar={!!entry} onWeg={() => setGezeigt(null)}>
        <Glass
          variant="pill"
          tint={colors.dunkel}
          style={[Shadow.fenster, { maxWidth: MAX_CONTENT_WIDTH }]}
          contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs + 2, paddingHorizontal: Spacing.md }}
        >
          <Type variant="caption" tone="auf" numberOfLines={gezeigt.run ? 1 : 3} style={{ flexShrink: 1 }}>{gezeigt.label}</Type>
          {gezeigt.run && <PressableScale
            accessibilityLabel={`Rückgängig: ${gezeigt.label}`}
            onPress={() => {
              if (!entry) return; // geht schon
              hapticSelect();
              void runUndo();
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36 }}
          >
            <Undo2 size={14} color={colors.dunkelAkzent} strokeWidth={2.2} />
            <Type variant="label" tone="dunkelAkzent">Rückgängig</Type>
          </PressableScale>}
          {gezeigt.weiter && (
            <PressableScale
              accessibilityLabel={gezeigt.weiter.label}
              onPress={() => {
                if (!entry) return;
                hapticSelect();
                clear();
                gezeigt.weiter?.run();
              }}
              style={{ minHeight: 36, justifyContent: 'center' }}
            >
              <Type variant="label" tone="dunkelAkzent">{gezeigt.weiter.label}</Type>
            </PressableScale>
          )}
        </Glass>
      </PopIn>
    </View>
  );
}
