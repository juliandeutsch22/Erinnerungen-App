// feldTyp.ts — was die Schreibfläche einer Notiz kann. Zwei Fassungen teilen sich
// das: NotizFeld.web.tsx (Form direkt im Text) und NotizFeld.tsx (iPhone-App).
import type { Ref } from 'react';

import type { Stil } from '@/lib/notizForm';
import type { Wahl } from '@/lib/notizWahl';

export type Zeilenform = 'absatz' | 'titel1' | 'titel2' | 'zitat' | 'check' | 'strich' | 'nummer' | 'tabelle' | 'linie';

export type Befehl =
  | Stil
  | Exclude<Zeilenform, 'tabelle' | 'linie'>
  | 'linie'
  | 'tabelle'
  | 'einruecken'
  | 'ausruecken'
  | 'verknuepfen'
  | 'zurueck'
  | 'vor'
  | 'zeileDazu'
  | 'spalteDazu'
  | 'zeileWeg'
  | 'spalteWeg'
  | 'tabelleWeg'
  | 'erledigteNachUnten'
  | 'erledigteWeg'
  | 'alleOffen'
  | 'alleZu'
  | 'alleAuf';

export type FeldStand = {
  fokus: boolean;
  form: Zeilenform;
  stile: Stil[];
  zurueck: boolean;
  vor: boolean;
  /** Der Cursor steht in einem Punkt, der noch keine Aufgabe ist. */
  punkt: boolean;
  erledigte: number;
  ueberschriften: number;
};
export const LEERER_STAND: FeldStand = { fokus: false, form: 'absatz', stile: [], zurueck: false, vor: false, punkt: false, erledigte: 0, ueberschriften: 0 };

export type Aufgeloest = { titel: string; fehlt?: boolean };

export type NotizFeldGriff = {
  befehl: (b: Befehl) => void;
  /** Ein neuer Stand von anderswo. Der Cursor bleibt, wo er war. */
  setze: (body: string) => void;
  fokus: () => void;
  blur: () => void;
  /** Ersetzt, was die Auswahl geöffnet hat, und schreibt danach weiter. */
  waehle: (was: { ziel: string; titel: string } | { tag: string }) => void;
  wahlZu: () => void;
  /** Der Punkt, in dem der Cursor steht. */
  punkt: () => string | null;
  /** Der Punkt mit diesem Text wird zur Verknüpfung. false: es gibt ihn nicht mehr. */
  punktWird: (text: string, ziel: string, titel: string) => boolean;
  suche: (q: string) => number;
  /** Rollt zum n-ten Treffer. */
  zeige: (n: number) => void;
  /** Rollt zu einer Überschrift. */
  zuAbschnitt: (name: string) => void;
};

export type NotizFeldProps = {
  ref?: Ref<NotizFeldGriff>;
  anfang: string;
  autoFocus?: boolean;
  onAendern: (body: string) => void;
  onStand: (s: FeldStand) => void;
  onWahl: (w: Wahl | null) => void;
  /** Tasten, solange eine Auswahl offen ist; true = verbraucht. */
  wahlTaste: (taste: 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Escape') => boolean;
  /** Titel eines Verweises, wie er jetzt lautet. */
  loese: (ziel: string, titel: string) => Aufgeloest;
  onZiel: (ziel: string) => void;
  onTag: (tag: string) => void;
  /** Ein Punkt, der eine Aufgabe ist, wurde angetippt. false: gibt es nicht mehr. */
  onAufgabe: (id: string) => boolean;
  onDateien: (dateien: File[]) => void;
  /** Zugeklappte Überschriften (siehe `abschnittSchluessel`). */
  zu: string[];
  onZu: (zu: string[]) => void;
};
