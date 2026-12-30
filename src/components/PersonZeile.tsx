// PersonZeile.tsx — eine Person als Zeile, mit dem, was gerade bei ihr liegt.
//
// Steht auf `/personen`; im Listen-Tab ist jede Person eine kleine Marke.
import { ChevronRight, UserRound } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import type { Person } from '@/data/types';
import { geburtstagText, naechsterGeburtstag } from '@/lib/geburtstage';
import { useToday } from '@/lib/useToday';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function PersonZeile({
  person,
  wartend,
  offen,
  onPress,
  onLongPress,
}: {
  person: Person;
  wartend: number;
  offen: number;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const colors = useColors();
  const today = useToday();
  const naechster = person.geburtstag ? naechsterGeburtstag(person.geburtstag, today) : null;
  const bald = naechster && naechster.in <= 14 ? naechster : null;
  return (
    <PressableScale
      accessibilityLabel={`Alles zu ${person.name} ansehen`}
      onPress={onPress}
      onLongPress={onLongPress}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm }}
    >
      <UserRound size={18} color={colors.text3} strokeWidth={2} />
      <View style={{ flex: 1 }}>
        <Type variant="body" numberOfLines={1}>{person.name}</Type>
        {bald && <Type variant="caption" tone="teal" tabular>{bald.in === 0 ? 'Hat heute Geburtstag' : bald.in === 1 ? 'Hat morgen Geburtstag' : `Geburtstag am ${geburtstagText(person.geburtstag!).split('.').slice(0, 2).join('.')}.`}</Type>}
        {person.note && <Type variant="caption" tone="text3" numberOfLines={1}>{person.note}</Type>}
      </View>
      {/* Zwei Zahlen, zwei Bedeutungen: was bei ihr liegt und was bei mir.
          Nur die, die es gibt. */}
      {wartend > 0 && <Type variant="caption" tone="teal" tabular>{wartend} wartet</Type>}
      {offen > 0 && <Type variant="caption" tone="text3" tabular>{offen} offen</Type>}
      <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
    </PressableScale>
  );
}
