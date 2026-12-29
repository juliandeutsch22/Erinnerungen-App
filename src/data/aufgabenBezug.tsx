// aufgabenBezug.tsx — was eine Aufgabenzeile von anderem wissen muss: ob eine Notiz
// an ihr hängt und wie ihre Person heißt. Einmal für alle Zeilen ausgerechnet —
// fragte jede selbst nach, stünden bei 300 Aufgaben 900 Abfragen offen, und jede
// Änderung an irgendeiner Notiz zeichnete alle neu.
import { useQuery } from '@tanstack/react-query';
import React, { createContext, useContext, useMemo } from 'react';

import { notesQuery } from './noteQueries';
import { usePeople } from './personQueries';
import type { Note, Person } from './types';

type Bezug = { mitNotiz: ReadonlySet<string>; personen: ReadonlyMap<string, Person> };
const Zusammenhang = createContext<Bezug>({ mitNotiz: new Set(), personen: new Map() });

/** Bleibt gleich, solange sich nur Texte ändern (die Abfrage vergleicht den Inhalt). */
const verknuepft = (notes: Note[]) => notes.flatMap((n) => (n.taskId && n.deletedAt === null ? [n.taskId] : [])).sort();

export function AufgabenBezug({ children }: { children: React.ReactNode }) {
  const { data: ids } = useQuery({ ...notesQuery, select: verknuepft });
  const { data: people } = usePeople();
  const wert = useMemo(() => ({ mitNotiz: new Set(ids), personen: new Map((people ?? []).map((p) => [p.id, p])) }), [ids, people]);
  return <Zusammenhang value={wert}>{children}</Zusammenhang>;
}

export const useAufgabenBezug = () => useContext(Zusammenhang);
