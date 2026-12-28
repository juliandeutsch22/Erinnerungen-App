// fahrt.ts — was ein Seitenwechsel wissen muss (Seitenfahrt.web.tsx).
import { createContext } from 'react';

/** Kommt die Seite als Ganzes herein, treten ihre Abschnitte nicht noch einzeln auf. */
export const FaehrtHerein = createContext(false);

let zuletztVerlauf = -Infinity;
let zuletztZurueck = -Infinity;
const jetzt = () => Date.now();

/** Stoas eigener Zurück-Knopf. */
export const merkeZurueck = () => {
  zuletztZurueck = jetzt();
};
/** Der Browser geht im Verlauf (Wischen vom Rand, Zurück-Taste). */
export const merkeVerlauf = () => {
  zuletztVerlauf = jetzt();
};

/** Beim Wischen vom Rand hat Safari die Seite schon selbst bewegt. */
export const selbstBewegt = () => jetzt() - zuletztVerlauf < 400 && jetzt() - zuletztZurueck > 900;
export const gehtZurueck = () => jetzt() - zuletztZurueck < 900;
