// webStart.ts — was die Web-App beim Start beim Browser anmeldet. Nativ: nichts.
import { Platform } from 'react-native';

import { SCHLUESSEL_KEY } from '@/lib/secureKey';
import { mitteilungAusAdresse } from '@/lib/webMitteilungen';
import { useSettings } from '@/theme/settings.store';

/** Einstellungen liegen als EIN Block im localStorage. Ohne Abgleich schriebe
 *  ein zweiter Tab beim nächsten Tipp seinen alten Block darüber — samt
 *  Filtern, Tages-Sätzen und Merkzettel. */
export function einstellungenAbgleichen(): () => void {
  if (Platform.OS !== 'web') return () => {};
  const horchen = (e: StorageEvent) => {
    if (e.key === 'stille.settings' && e.newValue) void useSettings.persist.rehydrate();
    if (e.key === SCHLUESSEL_KEY) useSettings.getState().setGeminiApiKey(e.newValue ?? '');
  };
  window.addEventListener('storage', horchen);
  return () => window.removeEventListener('storage', horchen);
}

export function webStart(): void {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;

  // Immer https — sonst gibt es weder Offline-Betrieb noch Installation. Hier
  // statt in der .htaccess: hinter einem Verteiler sieht Apache jede Anfrage als
  // http, und eine Umleitung dort liefe im Kreis.
  const { protocol, hostname, href } = window.location;
  if (!__DEV__ && protocol === 'http:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    window.location.replace(href.replace(/^http:/, 'https:'));
    return;
  }

  mitteilungAusAdresse();

  // Um dauerhaften Speicher bitten. Ohne das darf der Browser den Bestand
  // wegräumen, wenn der Platz knapp wird. Ablehnen kann er trotzdem — deshalb
  // steht der Rat zum Backup weiter in den Einstellungen.
  void navigator.storage?.persist?.().catch(() => false);

  // iPhone/iPad: Safari zoomt beim Tippen in jedes Feld unter 16 px Schrift und
  // zoomt nicht zurück. `maximum-scale` unterbindet dort nur diesen Sprung,
  // das Zoomen mit zwei Fingern bleibt. Android bliebe damit ganz gesperrt,
  // deshalb nicht pauschal in der index.html.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) {
    const meta = document.querySelector('meta[name="viewport"]');
    meta?.setAttribute('content', `${meta.getAttribute('content')}, maximum-scale=1`);
  }

  // Offline-Betrieb — nur im gebauten Stand; `expo start` hat kein sw.js.
  if (!__DEV__ && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
