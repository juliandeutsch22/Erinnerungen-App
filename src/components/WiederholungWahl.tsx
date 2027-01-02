// WiederholungWahl.tsx — wie oft sich etwas wiederholt und wann das endet. Eine
// Quelle für Aufgaben und Haushaltsbuch, damit derselbe Satz überall gleich geht.
import { Minus, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/Chip';
import { keyboardDoneProps } from '@/components/KeyboardDone';
import { MiniCalendar } from '@/components/MiniCalendar';
import { PressableScale } from '@/components/PressableScale';
import { ChipWrap } from '@/components/SheetParts';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import type { Rrule, RruleUnit } from '@/data/types';
import { addMonths, buildRrule, buildWeekdayRrule, formatDatum, isWeekdayRule, rruleParts, weekdaysOf, WEEKDAY_ORDER, WEEKDAY_SHORT } from '@/lib/dates';
import { useToday } from '@/lib/useToday';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

const UNITS: { value: RruleUnit; label: string }[] = [
  { value: 'd', label: 'Tage' },
  { value: 'w', label: 'Wochen' },
  { value: 'm', label: 'Monate' },
  { value: 'y', label: 'Jahre' },
];
const ENDS = [
  { label: 'Nach 1 Monat', months: 1 },
  { label: 'Nach 3 Monaten', months: 3 },
  { label: 'Nach 1 Jahr', months: 12 },
] as const;

export function WiederholungWahl({
  rrule,
  until,
  onWahl,
  fuer,
  ab,
  einheit: einheitVorgabe = 'w',
}: {
  rrule: Rrule | null;
  /** Letzter Tag, null = ohne Ende. */
  until: string | null;
  onWahl: (rrule: Rrule | null, until: string | null) => void;
  /** Eine Zahlung wird nicht abgehakt: „gezählt ab Erledigen“ gibt es dort nicht. */
  fuer: 'aufgabe' | 'buchung';
  /** Früher als an diesem Tag kann die Serie nicht enden. */
  ab: string;
  /** Womit eine neue Wiederholung beginnt. */
  einheit?: RruleUnit;
}) {
  const colors = useColors();
  const today = useToday();
  const teile = rruleParts(rrule);
  const [anzahl, setAnzahl] = useState(String(teile?.n ?? 1));
  const [einheit, setEinheit] = useState<RruleUnit>(teile?.unit ?? einheitVorgabe);
  const [nachErledigen, setNachErledigen] = useState(teile?.after ?? false);
  const [tagOffen, setTagOffen] = useState(false);

  /** Übernimmt die Bausteine in die Regel (n wird beim Bauen geklemmt). */
  const setze = (n: string, u: RruleUnit, after: boolean) => {
    setAnzahl(n);
    setEinheit(u);
    setNachErledigen(after);
    onWahl(buildRrule(Number(n), u, after), until);
  };
  const feste = rrule !== null && isWeekdayRule(rrule);
  const eigenerTag = until !== null && !ENDS.some((e) => addMonths(today, e.months) === until);
  const knopf = { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' } as const;
  const ueber = { marginTop: Spacing.md, marginBottom: Spacing.xs };

  return (
    <>
      {/* Ein Satz statt einer Chip-Liste: „Alle [n] [Einheit]" — damit ist JEDER
          Zeitraum möglich, nicht nur vorgedachte. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
        <Type variant="body" tone="text2">Alle</Type>
        <PressableScale accessibilityLabel="Weniger" onPress={() => setze(String(Math.max(1, Number(anzahl) - 1)), einheit, nachErledigen)} style={knopf}>
          <Minus size={16} color={colors.text2} strokeWidth={2.4} />
        </PressableScale>
        <TextInput
          value={anzahl}
          onChangeText={(t) => setze(t.replace(/[^0-9]/g, '').slice(0, 3), einheit, nachErledigen)}
          keyboardType="number-pad"
          accessibilityLabel="Anzahl"
          selectTextOnFocus
          {...keyboardDoneProps}
          style={[
            { width: 56, textAlign: 'center', paddingVertical: 6, borderRadius: R.md, backgroundColor: colors.chip, color: colors.text, fontSize: T.md, fontVariant: ['tabular-nums'] },
            webNoOutline,
          ]}
        />
        <PressableScale accessibilityLabel="Mehr" onPress={() => setze(String(Math.min(999, Number(anzahl) + 1)), einheit, nachErledigen)} style={knopf}>
          <Plus size={16} color={colors.text2} strokeWidth={2.4} />
        </PressableScale>
      </View>
      <View style={{ marginTop: Spacing.sm }}>
        <ChipWrap>
          {UNITS.map((u) => (
            <Chip key={u.value} label={u.label} active={rrule !== null && !feste && einheit === u.value} onPress={() => setze(anzahl, u.value, nachErledigen)} />
          ))}
        </ChipWrap>
      </View>

      {fuer === 'aufgabe' && (
        <>
          <Type variant="eyebrow" tone="text3" style={ueber}>Gezählt ab</Type>
          <ChipWrap>
            <Chip label="Fälligkeit" active={rrule !== null && !feste && !nachErledigen} onPress={() => setze(anzahl, einheit, false)} />
            <Chip label="Erledigen" active={nachErledigen} onPress={() => setze(anzahl, einheit, true)} />
          </ChipWrap>
          <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }}>
            {nachErledigen
              ? 'Der nächste Termin zählt ab dem Tag, an dem du abhakst.'
              : 'Der nächste Termin folgt dem Kalender, unabhängig vom Abhaken.'}
          </Type>
        </>
      )}

      {/* Feste Tage: „jeden Montag und Donnerstag" lässt sich als „alle n Wochen"
          nicht ausdrücken. Mo–Fr ergibt automatisch „Werktags". */}
      <Type variant="eyebrow" tone="text3" style={ueber}>An festen Tagen</Type>
      <ChipWrap>
        {WEEKDAY_ORDER.map((tag) => {
          const gewaehlt = weekdaysOf(rrule);
          const an = gewaehlt.includes(tag);
          return (
            <Chip
              key={tag}
              label={WEEKDAY_SHORT[tag]}
              active={an}
              onPress={() => {
                setNachErledigen(false);
                const gebaut = buildWeekdayRrule(an ? gewaehlt.filter((t) => t !== tag) : [...gewaehlt, tag]);
                onWahl(gebaut, gebaut ? until : null);
              }}
            />
          );
        })}
      </ChipWrap>

      <Type variant="eyebrow" tone="text3" style={ueber}>Sonderfall</Type>
      <ChipWrap>
        <Chip
          label="Nie"
          active={rrule === null}
          onPress={() => {
            setNachErledigen(false);
            onWahl(null, null);
          }}
        />
      </ChipWrap>

      <Klapp offen={rrule !== null}>
          <Type variant="eyebrow" tone="text3" style={ueber}>Endet</Type>
          <ChipWrap>
            <Chip label="Ohne Ende" active={until === null} onPress={() => { setTagOffen(false); onWahl(rrule, null); }} />
            {ENDS.map((e) => {
              const tag = addMonths(today, e.months);
              return tag < ab ? null : <Chip key={e.label} label={e.label} active={until === tag} onPress={() => { setTagOffen(false); onWahl(rrule, tag); }} />;
            })}
            <Chip
              label={eigenerTag ? `Am ${formatDatum(until, today)}` : 'An einem Tag …'}
              accessibilityLabel="Letzten Tag wählen"
              active={eigenerTag}
              onPress={() => setTagOffen((v) => !v)}
            />
          </ChipWrap>
          <Klapp offen={tagOffen}>
            <View style={{ marginTop: Spacing.sm }}>
              <MiniCalendar selected={until} minDate={ab} onSelect={(tag) => onWahl(rrule, tag)} />
            </View>
          </Klapp>
      </Klapp>
    </>
  );
}
