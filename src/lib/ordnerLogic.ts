// ordnerLogic.ts — Ordner für Notizen: der Baum, was ein intelligenter Ordner
// sammelt, und wie eine Liste von Notizen sortiert ist. Rein und testbar.
import type { Note, NoteFolder, OrdnerRegeln } from '@/data/types';
import { addDays, toDateStr } from '@/lib/dates';
import { checklistProgress, groupNotes, type NoteGroup, noteTitle } from '@/lib/noteLogic';
import { tagsVon } from '@/lib/notizForm';

// Fotos und Dokumente liegen in denselben Ablagen wie die der Termine; der
// Vorsatz sagt, dass sie zu einer Notiz gehören.
const VORSATZ = 'notiz:';
export const anhangVon = (noteId: string): string => VORSATZ + noteId;
export const notizZuAnhang = (eventId: string): string | null => (eventId.startsWith(VORSATZ) ? eventId.slice(VORSATZ.length) : null);

export type OrdnerImBaum = { ordner: NoteFolder; tiefe: number };

/** Der Baum als Liste. Was seinen Ordner verloren hat oder im Kreis liegt (zwei
 *  Geräte haben gleichzeitig verschoben), steht ganz oben statt zu verschwinden. */
export function ordnerBaum(alle: NoteFolder[], ab: string | null = null): OrdnerImBaum[] {
  const da = new Set(alle.map((f) => f.id));
  const out: OrdnerImBaum[] = [];
  const gesehen = new Set<string>();
  const geh = (f: NoteFolder, tiefe: number) => {
    if (gesehen.has(f.id)) return;
    gesehen.add(f.id);
    out.push({ ordner: f, tiefe });
    for (const k of alle) if (k.parentId === f.id) geh(k, tiefe + 1);
  };
  if (ab !== null) {
    gesehen.add(ab);
    for (const f of alle) if (f.parentId === ab) geh(f, 0);
    return out;
  }
  for (const f of alle) if (f.parentId === null || !da.has(f.parentId)) geh(f, 0);
  for (const f of alle) geh(f, 0);
  return out;
}

export const darunter = (alle: NoteFolder[], id: string): NoteFolder[] => ordnerBaum(alle, id).map((x) => x.ordner);

/** Wohin sich ein Ordner legen lässt: nicht in sich selbst, nicht in einen, der sammelt. */
export function moeglicheOrte(alle: NoteFolder[], id: string | null): OrdnerImBaum[] {
  const weg = new Set(id ? [id, ...darunter(alle, id).map((f) => f.id)] : []);
  return ordnerBaum(alle).filter((x) => !x.ordner.smart && !weg.has(x.ordner.id));
}

/** „Reisen / Italien“ */
export function ordnerPfad(alle: NoteFolder[], id: string | null | undefined): string {
  const teile: string[] = [];
  const gesehen = new Set<string>();
  for (let f = alle.find((x) => x.id === id); f && !gesehen.has(f.id); f = alle.find((x) => x.id === f?.parentId)) {
    gesehen.add(f.id);
    teile.unshift(f.name);
  }
  return teile.join(' / ');
}

/** Vergleichsform eines Namens oder Pfads. */
export const ordnerName = (s: string) => s.trim().toLowerCase().replace(/\s*\/\s*/g, '/');

/** Ein Ordner nach Name oder Pfad („Reisen / Italien“). null bei unbekannt oder mehrdeutig. */
export function findeOrdner(name: string, alle: NoteFolder[]): NoteFolder | null {
  const n = ordnerName(name);
  const pfad = alle.filter((f) => ordnerName(ordnerPfad(alle, f.id)) === n);
  if (pfad.length === 1) return pfad[0];
  const namens = alle.filter((f) => ordnerName(f.name) === n);
  return namens.length === 1 ? namens[0] : null;
}

type Umfeld = { today: string; mitAnhang: Set<string>; tags?: (body: string) => string[] };

export function passtRegeln(n: Note, r: OrdnerRegeln, u: Umfeld): boolean {
  const pruefungen: boolean[] = [];
  if (r.tags?.length) {
    const da = (u.tags ?? tagsVon)(n.body);
    pruefungen.push(...r.tags.map((t) => da.includes(t)));
  }
  if (r.listId) pruefungen.push(n.listId === r.listId);
  if (r.personId) pruefungen.push(n.personId === r.personId);
  if (r.angeheftet) pruefungen.push(n.pinned);
  if (r.anhang) pruefungen.push(u.mitAnhang.has(n.id));
  if (r.offen) {
    const p = checklistProgress(n.body);
    pruefungen.push(p.done < p.total);
  }
  if (r.tage) pruefungen.push(toDateStr(new Date(n.updatedAt)) > addDays(u.today, -r.tage));
  if (pruefungen.length === 0) return false;
  return r.alle ? pruefungen.every(Boolean) : pruefungen.some(Boolean);
}

export const regelnLeer = (r: OrdnerRegeln): boolean => !r.tags?.length && !r.listId && !r.personId && !r.offen && !r.angeheftet && !r.anhang && !r.tage;

/** Was in einem Ordner zu sehen ist (ohne Papierkorb). */
export const notizenIn = (f: NoteFolder, notes: Note[], u: Umfeld): Note[] =>
  notes.filter((n) => n.deletedAt === null && (f.smart ? passtRegeln(n, f.smart, u) : n.folderId === f.id));

/** Was in keinem Ordner liegt: nur das steht im Tab „Notizen“ selbst. Gibt es den
 *  Ordner nicht mehr, gehört die Notiz wieder hierher — sonst wäre sie nirgends.
 *  Solange die Ordner noch laden, gilt jeder als vorhanden. */
export function ohneOrdner(notes: Note[], folders: NoteFolder[] | undefined): Note[] {
  const da = folders && new Set(folders.map((f) => f.id));
  return notes.filter((n) => !n.folderId || (da !== undefined && !da.has(n.folderId)));
}

/** Womit eine neue Notiz beginnt, damit sie in diesem Ordner auch zu sehen ist. */
export function neueNotizIn(f: NoteFolder): { body: string; folderId: string | null; listId: string | null; personId: string | null; pinned: boolean } {
  const r = f.smart;
  if (!r) return { body: '', folderId: f.id, listId: null, personId: null, pinned: false };
  return {
    body: r.tags?.length ? `\n\n${(r.alle ? r.tags : r.tags.slice(0, 1)).map((t) => `#${t}`).join(' ')}` : '',
    folderId: null,
    listId: r.listId ?? null,
    personId: r.personId ?? null,
    pinned: r.angeheftet === true,
  };
}

/** Die Regeln in Worten: „#garten und offene Punkte“. */
export function regelnText(r: OrdnerRegeln, name: { liste: (id: string) => string | undefined; person: (id: string) => string | undefined }): string {
  const teile = [
    ...(r.tags ?? []).map((t) => `#${t}`),
    ...(r.listId ? [`Liste „${name.liste(r.listId) ?? 'gelöscht'}“`] : []),
    ...(r.personId ? [`Person „${name.person(r.personId) ?? 'gelöscht'}“`] : []),
    ...(r.offen ? ['offene Punkte'] : []),
    ...(r.angeheftet ? ['angeheftet'] : []),
    ...(r.anhang ? ['mit Anhang'] : []),
    ...(r.tage ? [r.tage === 1 ? 'heute bearbeitet' : `bearbeitet in den letzten ${r.tage} Tagen`] : []),
  ];
  return teile.join(r.alle ? ' und ' : ' oder ');
}

// ——— Ansicht ———

export type NotizSort = 'bearbeitet' | 'erstellt' | 'titel';
export type NotizAnsicht = { sort: NotizSort; galerie: boolean; gruppen: boolean };
export const ANSICHT_VORGABE: NotizAnsicht = { sort: 'bearbeitet', galerie: false, gruppen: true };

/** Angeheftetes zuerst, dann nach Wahl; Datumsgruppen nur, wo nach Datum sortiert ist. */
export function gruppiert(notes: Note[], a: NotizAnsicht, today: string): NoteGroup[] {
  const zeit = (n: Note) => (a.sort === 'erstellt' ? n.createdAt : n.updatedAt);
  const titel = a.sort === 'titel' ? new Map(notes.map((n) => [n.id, noteTitle(n.body)])) : null;
  const sortiert = [...notes].sort((x, y) => (titel ? titel.get(x.id)!.localeCompare(titel.get(y.id)!, 'de', { numeric: true }) : zeit(x) < zeit(y) ? 1 : zeit(x) > zeit(y) ? -1 : 0));
  if (a.gruppen && a.sort !== 'titel') return groupNotes(sortiert, today, zeit);
  const oben = sortiert.filter((n) => n.pinned);
  const rest = sortiert.filter((n) => !n.pinned);
  return [
    { key: 'pinned', title: 'Angeheftet', notes: oben },
    { key: 'alle', title: oben.length > 0 ? 'Weitere' : '', notes: rest },
  ].filter((g) => g.notes.length > 0);
}
