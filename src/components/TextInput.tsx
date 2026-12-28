// TextInput.tsx — das Eingabefeld in der Schrift der App.
//
// Im Browser nie unter 16 px: darunter vergrößert Safari am iPhone beim
// Antippen die ganze Seite und lässt sie so stehen.
import React, { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { Platform, StyleSheet, TextInput as RNTextInput, type TextInputProps, type TextStyle } from 'react-native';

import { haltePassend, passeAn } from '@/lib/feldhoehe';
import { schnitt } from '@/theme/schrift';
import { useColors } from '@/theme/ThemeProvider';
import { T } from '@/theme/theme.tokens';

// eslint-disable-next-line @typescript-eslint/no-redeclare -- Wert und Typ unter einem Namen, wie bei React Native
export type TextInput = RNTextInput;

export function TextInput({ style, ref, ...rest }: TextInputProps & { ref?: React.Ref<RNTextInput> }) {
  const colors = useColors();
  const { fontWeight, ...s } = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const fontSize = Platform.OS === 'web' ? Math.max(16, s.fontSize ?? T.md) : (s.fontSize ?? T.md);
  const feld = useRef<RNTextInput>(null);
  useImperativeHandle(ref, () => feld.current!, []);
  // Im Browser wächst ein mehrzeiliges Feld nicht von selbst mit (feldhoehe.web.ts).
  const waechst = !!rest.multiline;
  useLayoutEffect(() => (waechst ? haltePassend(feld.current) : undefined), [waechst]);
  useLayoutEffect(() => {
    if (waechst) passeAn(feld.current);
  }, [waechst, rest.value]);
  return (
    <RNTextInput
      ref={feld}
      selectionColor={Platform.OS === 'web' ? undefined : colors.teal}
      {...rest}
      style={[s, { fontSize, fontFamily: s.fontFamily ?? schnitt(fontWeight) }]}
    />
  );
}
