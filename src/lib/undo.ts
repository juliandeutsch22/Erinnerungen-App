// undo.ts — EIN Schritt zurück.
//
// Warum es das braucht: Abhaken, in den Papierkorb legen und „Überfällige auf
// heute holen" passieren mit EINEM Tipp, und zwei davon fassen mehrere Aufgaben
// auf einmal an. Bisher gab es dafür nur den Papierkorb (und für ein
// versehentlich abgehaktes Wiederholungs-Datum gar nichts) — man musste von
// Hand rekonstruieren, was man gerade angerichtet hat.
//
// Bewusst nur EIN Schritt und ohne Verlauf: Ein Undo-Stapel lädt zum
// Herumprobieren ein, und genau das soll diese App nicht sein. Es ist ein
// Sicherheitsnetz für den Fehlgriff, keine Zeitmaschine.
//
// Seit v1.57.0 gilt es AUCH für das Übernehmen von Assistenten-Vorschlägen aus
// der EINEN Zeile. Bis dahin stand hier, das sei bewusst ausgenommen, weil die
// Vorschlagskarte ja schon eine Bremse sei — das war zu kurz gedacht: die Karte
// verhindert das VERSEHENTLICHE Übernehmen, gegen ein bereutes half sie nie.
// Und ein Durchgang schreibt bis zu einem Dutzend Einträge auf einmal, deren
// Aufräumen über vier Bildschirme führt. Seit v1.87.0 gehören auch Termine dazu.
import { create } from 'zustand';

/** Wie lange das Angebot stehen bleibt. Lang genug zum Lesen, kurz genug,
 *  dass es nicht im Weg steht. */
export const UNDO_MS = 6000;

export type UndoEntry = {
  /** Was rückgängig gemacht würde — im Perfekt, so wie es passiert ist. */
  label: string;
  run: (() => Promise<void> | void) | null;
  /** Was sich danach anbietet („Eintragen“). */
  weiter?: { label: string; run: () => void };
  /** Zeitstempel; die Leiste blendet sich danach selbst aus. */
  at: number;
};

type UndoStore = {
  entry: UndoEntry | null;
  remember: (label: string, run: () => Promise<void> | void, weiter?: UndoEntry['weiter']) => void;
  clear: () => void;
};

export const useUndo = create<UndoStore>((set) => ({
  entry: null,
  remember: (label, run, weiter) => set({ entry: { label, run, weiter, at: Date.now() } }),
  clear: () => set({ entry: null }),
}));

/**
 * Einen rückgängig machbaren Schritt merken. Bewusst als freie Funktion und
 * nicht als Hook: gerufen wird sie aus den Mutationen in data/queries.ts, also
 * außerhalb der React-Baumstruktur.
 */
export function rememberUndo(label: string, run: () => Promise<void> | void, weiter?: UndoEntry['weiter']): void {
  useUndo.getState().remember(label, run, weiter);
}

/** Eine ruhige Meldung am selben Ort, ohne Weg zurück — für das, was sonst
 *  still verschwände (Speichern fehlgeschlagen, Text kopiert). */
export function melde(label: string): void {
  useUndo.setState({ entry: { label, run: null, at: Date.now() } });
}

/** Nach dem Ausführen ist das Angebot verbraucht — auch wenn es schiefging,
 *  denn ein zweiter Versuch träfe auf einen anderen Stand. */
export async function runUndo(): Promise<void> {
  const { entry, clear } = useUndo.getState();
  clear();
  await entry?.run?.();
}
