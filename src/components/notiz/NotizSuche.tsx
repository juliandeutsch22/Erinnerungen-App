// NotizSuche.tsx — „In dieser Notiz suchen“: Feld, Stand, vor und zurück.
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { InsetField } from '@/components/InsetField';
import { PressableScale } from '@/components/PressableScale';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export function NotizSuche({ anfang, suche, zeige, onClose }: { anfang: string; suche: (q: string) => number; zeige: (n: number) => void; onClose: () => void }) {
  const colors = useColors();
  const [q, setQ] = useState(anfang);
  const [zahl, setZahl] = useState(0);
  const [an, setAn] = useState(0);
  const f = useRef({ suche, zeige });
  useEffect(() => {
    f.current = { suche, zeige };
  });
  // In der iPhone-App springt der Cursor zum Treffer und nähme dem Suchfeld den
  // Fokus: dort erst, wenn man weitergeht.
  const gleich = Platform.OS === 'web';
  const such = (wort: string) => {
    setQ(wort);
    const n = f.current.suche(wort);
    setZahl(n);
    setAn(0);
    if (n > 0 && gleich) f.current.zeige(0);
  };
  useEffect(() => {
    if (anfang) such(anfang);
    return () => void f.current.suche('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const geh = (um: number) => {
    // Der Text kann sich inzwischen geändert haben.
    const n = f.current.suche(q);
    setZahl(n);
    if (n === 0) return;
    const ziel = (an + um + n) % n;
    setAn(ziel);
    f.current.zeige(ziel);
  };
  const knopf = { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm }}>
      <InsetField style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md }}>
          <TextInput
            value={q}
            onChangeText={such}
            autoFocus={!anfang}
            autoCorrect={false}
            autoCapitalize="none"
            placeholder="In dieser Notiz suchen"
            placeholderTextColor={colors.text3}
            returnKeyType="search"
            submitBehavior="submit"
            onSubmitEditing={() => geh(1)}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Escape') onClose();
            }}
            accessibilityLabel="In dieser Notiz suchen"
            style={[{ flex: 1, minHeight: 44, fontSize: T.md, color: colors.text }, webNoOutline]}
          />
          {q.trim().length > 0 && (
            <Type variant="caption" tone="text3" tabular>{zahl === 0 ? 'Nichts' : `${an + 1} von ${zahl}`}</Type>
          )}
        </View>
      </InsetField>
      <PressableScale accessibilityLabel="Voriger Treffer" disabled={zahl === 0} onPress={() => geh(-1)} style={[knopf, { opacity: zahl === 0 ? 0.35 : 1 }]}>
        <ChevronUp size={20} color={colors.text2} strokeWidth={2} />
      </PressableScale>
      <PressableScale accessibilityLabel="Nächster Treffer" disabled={zahl === 0} onPress={() => geh(1)} style={[knopf, { opacity: zahl === 0 ? 0.35 : 1 }]}>
        <ChevronDown size={20} color={colors.text2} strokeWidth={2} />
      </PressableScale>
      <PressableScale accessibilityLabel="Suche schließen" onPress={onClose} style={knopf}>
        <X size={18} color={colors.text2} strokeWidth={2} />
      </PressableScale>
    </View>
  );
}
