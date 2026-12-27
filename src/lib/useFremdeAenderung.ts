// useFremdeAenderung.ts — meldet, wenn ein ANDERER Tab der Web-App etwas
// gespeichert hat. Auf dem iPhone gibt es nur eine App; dort geschieht nichts.
import { useEffect, useRef } from 'react';

import { beiFremderAenderung } from '@/data/web/idb';

export function useFremdeAenderung(tun: () => void): void {
  const aktuell = useRef(tun);
  useEffect(() => {
    aktuell.current = tun;
  });
  useEffect(() => beiFremderAenderung(() => aktuell.current()), []);
}
