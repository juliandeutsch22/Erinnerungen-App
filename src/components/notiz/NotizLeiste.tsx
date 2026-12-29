// NotizLeiste.tsx — die Werkzeuge unter der Schreibfläche. Sie nehmen dem Text den
// Fokus nicht weg: Tastatur und Cursor bleiben, wo sie sind.
import {
  AtSign, Bold, Heading1, Heading2, Highlighter, IndentDecrease, IndentIncrease, Italic, List, ListChecks, ListOrdered, ListTodo,
  type LucideIcon, Minus, Paperclip, Pilcrow, Quote, Redo2, Strikethrough, Table, Trash2, Type as Schriftzeichen, Underline, Undo2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

import type { Befehl, FeldStand } from './feldTyp';

type Werkzeug = { was: string; Icon?: LucideIcon; text?: string; an?: boolean; aus?: boolean; tun: () => void };

/** Der Klick zählt, der Fokus bleibt im Text. */
export const ohneFokus = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object;

export function NotizLeiste({
  stand,
  onBefehl,
  onAnhang,
  onAufgabe,
}: {
  stand: FeldStand;
  onBefehl: (b: Befehl) => void;
  onAnhang: () => void;
  onAufgabe: () => void;
}) {
  const [form, setForm] = useState(false);
  const b = (befehl: Befehl, was: string, Icon: LucideIcon, an?: boolean): Werkzeug => ({ was, Icon, an, tun: () => onBefehl(befehl) });
  const stil = (s: 'fett' | 'kursiv' | 'unter' | 'durch' | 'marker', was: string, Icon: LucideIcon) => b(s, was, Icon, stand.stile.includes(s));
  const inTabelle = stand.form === 'tabelle';
  const istPunkt = stand.form === 'check' || stand.form === 'strich' || stand.form === 'nummer';

  const oben: Werkzeug[] = [
    ...(inTabelle
      ? []
      : [
          b('absatz', 'Text', Pilcrow, stand.form === 'absatz'),
          b('titel1', 'Überschrift', Heading1, stand.form === 'titel1'),
          b('titel2', 'Unterüberschrift', Heading2, stand.form === 'titel2'),
          b('strich', 'Aufzählung', List, stand.form === 'strich'),
          b('nummer', 'Nummerierte Liste', ListOrdered, stand.form === 'nummer'),
          b('zitat', 'Zitat', Quote, stand.form === 'zitat'),
        ]),
    stil('fett', 'Fett', Bold),
    stil('kursiv', 'Kursiv', Italic),
    stil('unter', 'Unterstrichen', Underline),
    stil('durch', 'Durchgestrichen', Strikethrough),
    stil('marker', 'Markieren', Highlighter),
    ...(inTabelle ? [] : [b('linie', 'Trennlinie', Minus)]),
  ];
  const tabelle: Werkzeug[] = [
    { was: 'Zeile einfügen', text: 'Zeile +', tun: () => onBefehl('zeileDazu') },
    { was: 'Spalte einfügen', text: 'Spalte +', tun: () => onBefehl('spalteDazu') },
    { was: 'Zeile löschen', text: 'Zeile −', tun: () => onBefehl('zeileWeg') },
    { was: 'Spalte löschen', text: 'Spalte −', tun: () => onBefehl('spalteWeg') },
    { was: 'Tabelle löschen', Icon: Trash2, tun: () => onBefehl('tabelleWeg') },
  ];
  const unten: Werkzeug[] = [
    { was: form ? 'Format ausblenden' : 'Format', Icon: Schriftzeichen, an: form, tun: () => setForm((v) => !v) },
    ...(inTabelle ? [] : [b('check', 'Checkliste', ListChecks, stand.form === 'check')]),
    ...(istPunkt && stand.fokus ? [b('ausruecken', 'Ausrücken', IndentDecrease), b('einruecken', 'Einrücken', IndentIncrease)] : []),
    ...(stand.punkt && stand.fokus ? [{ was: 'Als Aufgabe übernehmen', Icon: ListTodo, tun: onAufgabe }] : []),
    ...(inTabelle ? [] : [b('tabelle', 'Tabelle', Table)]),
    b('verknuepfen', 'Verknüpfen', AtSign),
    { was: 'Foto oder Dokument anhängen', Icon: Paperclip, tun: onAnhang },
    { ...b('zurueck', 'Rückgängig', Undo2), aus: !stand.zurueck },
    { ...b('vor', 'Wiederholen', Redo2), aus: !stand.vor },
  ];

  return (
    <View {...ohneFokus}>
      {inTabelle && stand.fokus && <Reihe alle={tabelle} />}
      {form && <Reihe alle={oben} />}
      <Reihe alle={unten} />
    </View>
  );
}

function Reihe({ alle }: { alle: Werkzeug[] }) {
  const colors = useColors();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={{ paddingHorizontal: Spacing.sm, alignItems: 'center', flexGrow: 1 }}
    >
      {alle.map(({ was, Icon, text, an, aus, tun }) => (
        <PressableScale
          key={was}
          accessibilityLabel={was}
          accessibilityState={{ selected: !!an, disabled: !!aus }}
          disabled={aus}
          onPress={() => {
            hapticSelect();
            tun();
          }}
          style={{
            minWidth: 42,
            height: 42,
            paddingHorizontal: text ? Spacing.md : 0,
            borderRadius: R.md,
            borderWidth: 1,
            borderColor: an ? colors.auswahlKontur : 'transparent',
            backgroundColor: an ? colors.auswahl : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: aus ? 0.35 : 1,
          }}
        >
          {Icon ? <Icon size={20} color={an ? colors.teal : colors.text2} strokeWidth={2} /> : <Type variant="label" tone="text2">{text}</Type>}
        </PressableScale>
      ))}
    </ScrollView>
  );
}
