// webStart.ts — was die Web-App beim Start beim Browser anmeldet. Nativ: nichts.
import { Platform } from 'react-native';

export function webStart(): void {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return;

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
