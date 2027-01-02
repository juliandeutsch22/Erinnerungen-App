// AuswahlSuche.tsx — ein Feld über langen Auswahlen im Fenster. Ohne Suchwort stehen
// die nächstliegenden da, mit ihm kommt man an alles: eine stille Obergrenze hieße,
// dass sich manches gar nicht verknüpfen lässt.
import { Search, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';

import { InsetField } from '@/components/InsetField';
import { PressableScale } from '@/components/PressableScale';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { kuerzeAuswahl } from '@/lib/auswahl';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export function useAuswahlSuche() {
  const [text, setText] = useState('');
  const wort = text.trim().toLowerCase();
  return {
    text,
    setText,
    sucht: wort.length > 0,
    kuerze: <X,>(alle: X[], lies: (x: X) => string) => kuerzeAuswahl(alle, lies, wort),
  };
}

export function AuswahlSuche({ text, setText, platzhalter }: { text: string; setText: (t: string) => void; platzhalter: string }) {
  const colors = useColors();
  return (
    <InsetField style={{ marginBottom: Spacing.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, gap: Spacing.sm }}>
        <Search size={16} color={colors.text3} strokeWidth={2} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={platzhalter}
          placeholderTextColor={colors.text3}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={platzhalter}
          style={[{ flex: 1, minHeight: 44, fontSize: T.md, color: colors.text }, webNoOutline]}
        />
        {text.length > 0 && (
          <PressableScale accessibilityLabel="Suche leeren" onPress={() => setText('')} style={{ padding: Spacing.xs }}>
            <X size={16} color={colors.text3} strokeWidth={2} />
          </PressableScale>
        )}
      </View>
    </InsetField>
  );
}

/** Unter einer gekürzten Auswahl: dass da mehr ist, und wie man drankommt. */
export function AuswahlRest({ mehr }: { mehr: number }) {
  if (mehr === 0) return null;
  return <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs, paddingHorizontal: Spacing.md }}>{`… und ${mehr} weitere. Such oben danach.`}</Type>;
}
