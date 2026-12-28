// verlassen.ts — aus einem Bogen heraus woandershin gehen.
//
// Zwei Fälle, in denen Getipptes bisher still verschwand: Man schließt den
// Bogen (X, Tipp daneben, Zug nach unten) — oder man folgt aus ihm heraus einer
// Verknüpfung. Im zweiten Fall wird gesichert, im ersten gibt es einen Weg zurück.
import { useState } from 'react';

import { rememberUndo } from '@/lib/undo';

/** Adresse eines Termins. Kennungen aus dem iPhone-Kalender enthalten Doppel-
 *  punkte und Schrägstriche. `tag` wählt bei Serien das richtige Vorkommen. */
export const terminWeg = (id: string, tag?: string) =>
  `/termin/${encodeURIComponent(id)}${tag ? `?tag=${tag}` : ''}` as const;

/**
 * Merkt sich den Stand beim Öffnen. `stand` ist das, was gesichert würde; der
 * Vergleich läuft über den Text, weil jeder Stand ein neues Objekt ist.
 */
export function useEntwurf(stand: unknown) {
  const text = JSON.stringify(stand);
  const [anfang] = useState(text);
  const geaendert = text !== anfang;
  return {
    geaendert,
    /** Beim Schließen ohne Sichern: nichts fragen, aber den Weg zurück anbieten. */
    verworfen: (label: string, sichern: () => void) => {
      if (geaendert) rememberUndo(label, sichern);
    },
  };
}
