// mail.ts — neue Nachricht im Mailprogramm. react-native-web öffnet jede
// Adresse in einem neuen Tab; bei `mailto:` bliebe davon ein leerer übrig.
import { Linking, Platform } from 'react-native';

export async function oeffneMail(adresse: string): Promise<void> {
  const url = `mailto:${adresse}`;
  if (Platform.OS === 'web') window.location.href = url;
  else await Linking.openURL(url);
}
