// Type.tsx — die Rangfolge der Schrift. Jede Stufe unterscheidet sich durch
// Schrift, Größe und Ton — ohne Versalien, ohne Sperrung, ohne Schmuck.
//
//   title    Seite          28, Source Serif 4
//   heading  Blatt, Fenster 22, Source Serif 4
//   eyebrow  Gruppe         15, DM Sans 500 (gedämpft über `tone`)
//   body     Inhalt         15
//   label    Knopf, Marke   13, 500
//   caption  Begleittext    13
import React from 'react';
import { StyleProp, StyleSheet, Text as RNText, TextProps as RNTextProps, TextStyle } from 'react-native';

import { schnitt, Schrift } from '@/theme/schrift';
import { useColors } from '@/theme/ThemeProvider';
import { ColorToken, T } from '@/theme/theme.tokens';

type Variant = 'hero' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'eyebrow';

export type TypeProps = RNTextProps & {
  variant?: Variant;
  tone?: ColorToken;
  /** Gleich breite Ziffern für alles Gemessene (Uhrzeit, Anzahl, Datum). */
  tabular?: boolean;
  style?: StyleProp<TextStyle>;
};

const VARIANT_STYLE: Record<Variant, TextStyle> = {
  hero: { fontFamily: Schrift.titel, fontSize: T.hero, lineHeight: 38 },
  title: { fontFamily: Schrift.titel, fontSize: T.xxl, lineHeight: 36 },
  heading: { fontFamily: Schrift.titel, fontSize: T.xl, lineHeight: 28 },
  body: { fontSize: T.md, lineHeight: 22 },
  label: { fontSize: T.sm, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: T.sm, lineHeight: 18 },
  eyebrow: { fontSize: T.md, lineHeight: 22, fontWeight: '500' },
};

/** In einem großen Knopf steht die Beschriftung in Inhaltsgröße. */
export const KnopfSchrift = React.createContext(false);

export function Type({ variant = 'body', tone = 'text', tabular = false, style, ...rest }: TypeProps) {
  const colors = useColors();
  const imKnopf = React.useContext(KnopfSchrift);
  const { fontWeight, fontStyle, ...s } = StyleSheet.flatten([
    VARIANT_STYLE[variant],
    imKnopf && variant === 'label' ? { fontSize: T.md, lineHeight: 22 } : null,
    { color: colors[tone] },
    tabular ? { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] } : null,
    style,
  ]) as TextStyle;
  return <RNText style={[s, { fontFamily: s.fontFamily ?? (fontStyle === 'italic' ? Schrift.kursiv : schnitt(fontWeight)) }]} {...rest} />;
}
