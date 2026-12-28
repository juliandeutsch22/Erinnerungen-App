// DurchStrich.ts — der Titel von etwas Erledigtem: gedämpft und durchgestrichen.
// Im Browser wechselt beides weich, dafür steht der Strich dort immer schon da,
// nur unsichtbar.
import { Platform, type TextStyle } from 'react-native';

import { uebergang } from '@/lib/uebergang';
import { useColors } from '@/theme/ThemeProvider';

export function useStrich(): (erledigt: boolean) => TextStyle {
  const colors = useColors();
  return (erledigt) => ({
    color: erledigt ? colors.text3 : colors.text,
    ...(Platform.OS === 'web'
      ? {
          textDecorationLine: 'line-through',
          textDecorationColor: erledigt ? colors.text3 : 'transparent',
          ...uebergang('color, text-decoration-color'),
        }
      : { textDecorationLine: erledigt ? 'line-through' : 'none' }),
  });
}
