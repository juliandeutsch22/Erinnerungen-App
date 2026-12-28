// CalendarMonth.tsx — Monatsansicht für den Kalender-Tab: Kopf (Monat + „Heute" +
// Navigation) über dem gemeinsamen MonthGrid. Zell-Optik und Überlappungs-Fix
// leben in DayCell/MonthGrid (calendar/); hier Navigation + Monatswechsel-Animation.
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useLayoutEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { MonthGrid } from '@/components/calendar/MonthGrid';
import { MONTHS, type MonthAnchor, monthGridRange } from '@/components/calendar/monthMatrix';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { parseDateStr } from '@/lib/dates';
import { auftritt } from '@/lib/gleiten';
import { hapticSelect } from '@/lib/haptics';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

// Wisch-Schwellen für den Monatswechsel.
const SWIPE_DISTANCE = 48;
const SWIPE_VELOCITY = 350;

// Weiterhin aus diesem Modul beziehbar (kalender.tsx importiert von hier).
export { monthGridRange };
export type { MonthAnchor };

export function CalendarMonth({
  anchor,
  onAnchorChange,
  selected,
  onSelect,
  markers,
  onDayLongPress,
}: {
  anchor: MonthAnchor;
  onAnchorChange: (a: MonthAnchor) => void;
  selected: string;
  onSelect: (date: string) => void;
  /** Punkt-Farben pro Tag (max. 3 werden gezeigt). */
  markers: Map<string, string[]>;
  /** Langes Drücken auf einen Tag (z. B. „Neuer Termin"). */
  onDayLongPress?: (date: string) => void;
}) {
  const colors = useColors();
  const today = useToday();

  // Das neue Gitter kommt aus der Richtung, in die man blättert — auch bei
  // „Heute", das über mehrere Monate springen kann.
  const reduced = useReducedMotion();
  const stand = useRef(anchor.year * 12 + anchor.month);
  const tx = useSharedValue(0);
  const op = useSharedValue(1);
  const gitter = useRef<View>(null);
  useLayoutEffect(() => {
    const neu = anchor.year * 12 + anchor.month;
    const richtung = Math.sign(neu - stand.current);
    stand.current = neu;
    if (richtung === 0) return;
    if (Platform.OS === 'web') {
      // Ein gemeinsamer Wert greift hier erst im nächsten Bild: das neue Gitter
      // blitzte kurz an seinem Platz auf und finge dann noch einmal daneben an.
      tx.value = 0;
      op.value = 1;
      auftritt(gitter.current as unknown as HTMLElement, { x: richtung * 28, dauer: 260 });
      return;
    }
    tx.value = reduced ? 0 : richtung * 28;
    op.value = 0;
    tx.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) });
    op.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor.year, anchor.month]);

  const gridStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }], opacity: op.value }));

  // Monatswechsel selbst (Swipe): bewusst OHNE Haptik.
  const shift = (delta: number) => {
    const d = new Date(anchor.year, anchor.month + delta, 1);
    onAnchorChange({ year: d.getFullYear(), month: d.getMonth() });
  };

  // Horizontal über das Gitter wischen = Monat vor/zurück. Richtungs-Aktivierung
  // (activeOffsetX + failOffsetY) lässt vertikales Scrollen der Seite unberührt;
  // bewusst KEINE Kopplung mit einer ScrollView (die stürzt auf dem Gerät ab).
  const swipe = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-16, 16])
    // Das Gitter geht mit dem Finger mit, gebremst: es hängt nichts daneben, das
    // man hereinziehen könnte. Reicht der Weg nicht, federt es zurück.
    .onUpdate((e) => {
      tx.value = reduced ? 0 : e.translationX * 0.35;
      op.value = 1 - Math.min(0.5, Math.abs(e.translationX) / 320);
    })
    .onEnd((e) => {
      if (e.translationX <= -SWIPE_DISTANCE || e.velocityX <= -SWIPE_VELOCITY) runOnJS(shift)(1);
      else if (e.translationX >= SWIPE_DISTANCE || e.velocityX >= SWIPE_VELOCITY) runOnJS(shift)(-1);
    })
    .onFinalize((e, gilt) => {
      const wechselt = gilt && (Math.abs(e.translationX) >= SWIPE_DISTANCE || Math.abs(e.velocityX) >= SWIPE_VELOCITY);
      if (wechselt) return;
      tx.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) });
      op.value = withTiming(1, { duration: 200 });
    });

  const jumpToday = () => {
    hapticSelect();
    const t = parseDateStr(today);
    onAnchorChange({ year: t.getFullYear(), month: t.getMonth() });
    onSelect(today);
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Type variant="heading">{MONTHS[anchor.month]} {anchor.year}</Type>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <PressableScale accessibilityLabel="Zu heute springen" onPress={jumpToday} style={{ paddingVertical: Spacing.xs, paddingHorizontal: Spacing.sm }}>
            <Type variant="label" tone="teal">Heute</Type>
          </PressableScale>
          {/* Chevrons behalten Haptik (Tastendruck) — nur das Wischen nicht. */}
          <PressableScale accessibilityLabel="Voriger Monat" onPress={() => { hapticSelect(); shift(-1); }} style={{ padding: Spacing.sm }}>
            <ChevronLeft size={20} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <PressableScale accessibilityLabel="Nächster Monat" onPress={() => { hapticSelect(); shift(1); }} style={{ padding: Spacing.sm }}>
            <ChevronRight size={20} color={colors.text2} strokeWidth={2} />
          </PressableScale>
        </View>
      </View>

      <GestureDetector gesture={swipe}>
        <Animated.View style={gridStyle}>
          <View ref={gitter}>
          <MonthGrid anchor={anchor} selected={selected} onSelect={onSelect} today={today} markers={markers} onDayLongPress={onDayLongPress} />
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
