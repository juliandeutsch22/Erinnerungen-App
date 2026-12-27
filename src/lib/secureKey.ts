// secureKey.ts — der Gemini-API-Schlüssel gehört in die iOS-Keychain
// (expo-secure-store), nicht in den normalen App-Speicher. Web-App:
// localStorage dieses Browsers (die Einstellungen sagen das dazu). Lazy require, damit der Web-Bundle das native Modul
// nicht zieht.
import { Platform } from 'react-native';

export const SCHLUESSEL_KEY = 'stoa.gemini-key';

function store(): typeof import('expo-secure-store') {
  return require('expo-secure-store') as typeof import('expo-secure-store');
}

export async function getSecureKey(): Promise<string> {
  try {
    if (Platform.OS === 'web') {
      return globalThis.localStorage?.getItem(SCHLUESSEL_KEY) ?? '';
    }
    return (await store().getItemAsync(SCHLUESSEL_KEY)) ?? '';
  } catch {
    return '';
  }
}

export async function setSecureKey(value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (value) globalThis.localStorage?.setItem(SCHLUESSEL_KEY, value);
      else globalThis.localStorage?.removeItem(SCHLUESSEL_KEY);
      return;
    }
    if (value) await store().setItemAsync(SCHLUESSEL_KEY, value);
    else await store().deleteItemAsync(SCHLUESSEL_KEY);
  } catch {
    /* Keychain nicht verfügbar — Schlüssel bleibt dann nur im Speicher. */
  }
}
