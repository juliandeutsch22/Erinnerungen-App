// useBeimVerlassen.ts — sichert, was noch im Autosave-Puffer liegt, sobald die
// App in den Hintergrund geht oder der Tab geschlossen wird. Das Abbauen der
// Komponente allein reicht nicht: weder ein geschlossener Tab noch eine vom
// System beendete App baut etwas ab.
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

export function useBeimVerlassen(sichern: () => void): void {
  const aktuell = useRef(sichern);
  useEffect(() => {
    aktuell.current = sichern;
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') aktuell.current();
    });
    // `visibilitychange` (dahinter steht AppState im Web) kommt beim Schließen
    // nicht in jedem Browser an, `pagehide` schon.
    const weg = () => aktuell.current();
    if (Platform.OS === 'web') window.addEventListener('pagehide', weg);
    return () => {
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('pagehide', weg);
    };
  }, []);
}
