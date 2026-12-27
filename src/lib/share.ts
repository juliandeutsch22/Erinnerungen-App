// share.ts — dünner Wrapper um das native Share-Sheet (RN Share). Im Web das
// Teilen-Blatt des Browsers, wo es eines gibt — sonst die Zwischenablage.
import { Platform, Share } from 'react-native';

import { melde } from '@/lib/undo';

export async function shareText(text: string, title?: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(title ? { text, title } : { text });
      } catch {
        /* abgebrochen — kein Fehler */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      melde('In die Zwischenablage kopiert.');
    } catch {
      melde('Teilen ist in diesem Browser nicht möglich.');
    }
    return;
  }
  try {
    await Share.share(title ? { message: text, title } : { message: text });
  } catch {
    /* Nutzer hat abgebrochen — kein Fehler */
  }
}
