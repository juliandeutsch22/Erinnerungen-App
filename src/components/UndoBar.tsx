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

/**
 * `imFenster`: dieselbe Meldung über dem Fuß eines Fensters. Ein Fenster deckt die
 * Seite zu — was darin geschieht, böte sein „Rückgängig“ sonst hinter ihm an. Sie
 * sitzt auf der Unterkante ihres Platzes und zeigt nur, was seit dem Öffnen war.
 */
export function UndoBar({ imFenster = false }: { imFenster?: boolean }) {
  const colors = useColors();
  const unten = useFussraum({ insel: true, zeile: true }) - Spacing.lg;
  const [seit] = useState(() => (imFenster ? Date.now() : 0));
  const entry = useUndo((s) => (s.entry && s.entry.at >= seit ? s.entry : null));
  const clear = useUndo((s) => s.clear);
  useEffect(() => {
    if (!entry || imFenster) return undefined; // die eine an der Wurzel zählt
    const timer = setTimeout(clear, UNDO_MS);
    return () => clearTimeout(timer);
  }, [entry, clear, imFenster]);

  // Beim Gehen steht der Text noch, bis die Meldung ausgeblendet ist.
  const [gezeigt, setGezeigt] = useState(entry);
  // Ein NEUER Schritt lässt die Leiste neu auftreten, statt den alten Text still
  // zu ersetzen. Gezählt wird mit dem Text zusammen: einen Schritt später träte
  // sie zweimal auf.
  const [tick, setTick] = useState(0);
  if (entry && entry !== gezeigt) {
    setGezeigt(entry);
    setTick(tick + 1);
  }
  if (!gezeigt) return null;

  return (
    <View
      {...({ dataSet: { meldung: '' } } as object)}
      pointerEvents="box-none"
      style={
        imFenster
          ? { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2, alignItems: 'center', paddingBottom: Spacing.sm }
          : [StyleSheet.absoluteFill, { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingBottom: unten }]
      }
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
