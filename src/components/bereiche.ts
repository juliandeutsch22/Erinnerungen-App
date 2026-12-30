// bereiche.ts — die fünf Bereiche der App, eine Quelle für Fußinsel und Leiste.
import { CalendarDays, ListTodo, type LucideIcon, NotebookPen, Search, Sun } from 'lucide-react-native';

export const BEREICHE = [
  { name: 'heute', label: 'Heute', Icon: Sun },
  { name: 'kalender', label: 'Kalender', Icon: CalendarDays },
  { name: 'notizen', label: 'Notizen', Icon: NotebookPen },
  { name: 'listen', label: 'Listen', Icon: ListTodo },
  { name: 'suche', label: 'Suche', Icon: Search },
] as const satisfies readonly { name: string; label: string; Icon: LucideIcon }[];

export type Bereich = (typeof BEREICHE)[number]['name'];

const UNTERSEITE: Record<string, Bereich> = { notiz: 'notizen', liste: 'listen', filter: 'listen', person: 'listen', personen: 'listen', haushalt: 'listen' };

/** Zu welchem Bereich gehört ein Pfad? `null`, wenn er für sich steht. */
export function bereichVon(pfad: string): Bereich | null {
  const erstes = pfad.split('/')[1] ?? '';
  return BEREICHE.find((b) => b.name === erstes)?.name ?? UNTERSEITE[erstes] ?? null;
}
