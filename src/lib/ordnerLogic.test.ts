import { ordnerLoeschen } from '@/data/folderQueries';
import { InMemoryFolderRepository } from '@/data/FolderRepository';
import { __setFolderRepositoryForTests, __setNoteRepositoryForTests, getFolderRepository, getNoteRepository } from '@/data/index';
import { InMemoryNoteRepository } from '@/data/NoteRepository';
import type { Note, NoteFolder, OrdnerRegeln } from '@/data/types';

import { ANSICHT_VORGABE, darunter, gruppiert, moeglicheOrte, neueNotizIn, notizenIn, ohneOrdner, ordnerBaum, ordnerPfad, passtRegeln, regelnText } from './ordnerLogic';

const z = '2026-12-20T10:00:00.000Z';
const ord = (id: string, parentId: string | null = null, smart: OrdnerRegeln | null = null): NoteFolder => ({ id, name: id.toUpperCase(), parentId, smart, sort: 0, createdAt: z });
const notiz = (id: string, x: Partial<Note> = {}): Note => ({ id, body: id, taskId: null, eventId: null, pinned: false, deletedAt: null, createdAt: z, updatedAt: z, ...x });
const alle = [ord('a'), ord('b', 'a'), ord('c', 'b'), ord('d'), ord('s', null, { alle: true, tags: ['x'] })];

it('Baum, Pfad und mögliche Orte', () => {
  expect(ordnerBaum(alle).map((x) => `${x.tiefe}${x.ordner.id}`)).toEqual(['0a', '1b', '2c', '0d', '0s']);
  expect(ordnerPfad(alle, 'c')).toBe('A / B / C');
  expect(ordnerPfad(alle, 'weg')).toBe('');
  expect(darunter(alle, 'a').map((f) => f.id)).toEqual(['b', 'c']);
  // Nicht in sich selbst und nicht in einen, der sammelt.
  expect(moeglicheOrte(alle, 'b').map((x) => x.ordner.id)).toEqual(['a', 'd']);
});

it('verwaiste und kreisende Ordner bleiben sichtbar', () => {
  const krumm = [ord('a', 'b'), ord('b', 'a'), ord('c', 'weg')];
  expect(ordnerBaum(krumm).map((x) => x.ordner.id).sort()).toEqual(['a', 'b', 'c']);
  expect(ordnerPfad(krumm, 'a')).toBe('B / A');
  expect(darunter(krumm, 'a').map((f) => f.id)).toEqual(['b']);
});

describe('intelligente Ordner', () => {
  const u = { today: '2026-12-29', mitAnhang: new Set(['foto']) };
  const passt = (n: Note, r: Partial<OrdnerRegeln>, a = true) => passtRegeln(n, { alle: a, ...r }, u);
  it('jede Regel für sich', () => {
    expect(passt(notiz('n', { body: 'Beet\nfür #Garten' }), { tags: ['garten'] })).toBe(true);
    expect(passt(notiz('n', { listId: 'l' }), { listId: 'l' })).toBe(true);
    expect(passt(notiz('n', { personId: 'p' }), { personId: 'q' })).toBe(false);
    expect(passt(notiz('n', { body: 'x\n- [ ] offen' }), { offen: true })).toBe(true);
    expect(passt(notiz('n', { body: 'x\n- [x] zu' }), { offen: true })).toBe(false);
    expect(passt(notiz('foto'), { anhang: true })).toBe(true);
    expect(passt(notiz('n', { pinned: true }), { angeheftet: true })).toBe(true);
    expect(passt(notiz('n', { updatedAt: '2026-12-29T10:00:00.000Z' }), { tage: 1 })).toBe(true);
    expect(passt(notiz('n', { updatedAt: '2026-12-28T10:00:00.000Z' }), { tage: 1 })).toBe(false);
    expect(passt(notiz('n'), {})).toBe(false);
  });
  it('alle oder eine', () => {
    const n = notiz('n', { body: '#a', pinned: false });
    expect(passt(n, { tags: ['a'], angeheftet: true })).toBe(false);
    expect(passt(n, { tags: ['a'], angeheftet: true }, false)).toBe(true);
  });
  it('was darin neu entsteht, ist darin auch zu sehen', () => {
    const f = ord('s', null, { alle: true, tags: ['a', 'b'], listId: 'l', angeheftet: true });
    const neu = neueNotizIn(f);
    expect(notizenIn(f, [notiz('n', neu)], u)).toHaveLength(1);
    expect(neueNotizIn(ord('a')).folderId).toBe('a');
    expect(regelnText(f.smart!, { liste: () => 'Haus', person: () => undefined })).toBe('#a und #b und Liste „Haus“ und angeheftet');
  });
});

it('Ansicht: sortiert, gruppiert, Angeheftetes zuerst', () => {
  const ns = [notiz('b', { updatedAt: '2026-12-29T08:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' }), notiz('a', { updatedAt: '2026-12-01T08:00:00.000Z', createdAt: '2026-12-01T08:00:00.000Z' }), notiz('c', { pinned: true })];
  const form = (a: Partial<typeof ANSICHT_VORGABE>) => gruppiert(ns, { ...ANSICHT_VORGABE, ...a }, '2026-12-29').map((g) => `${g.title}:${g.notes.map((n) => n.id).join('')}`);
  expect(form({})).toEqual(['Angeheftet:c', 'Heute:b', 'Letzte 30 Tage:a']);
  expect(form({ gruppen: false, sort: 'erstellt' })).toEqual(['Angeheftet:c', 'Weitere:ab']);
  expect(form({ sort: 'titel' })).toEqual(['Angeheftet:c', 'Weitere:ab']);
});

describe('außerhalb der Ordner', () => {
  const lose = notiz('a', { folderId: null });
  const drin = notiz('b', { folderId: 'o1' });
  const verwaist = notiz('c', { folderId: 'fort' });
  const o1 = ord('o1');

  it('steht nur, was in keinem Ordner liegt', () => {
    expect(ohneOrdner([lose, drin], [o1])).toEqual([lose]);
  });
  it('gehört eine Notiz wieder dazu, wenn es ihren Ordner nicht mehr gibt', () => {
    expect(ohneOrdner([lose, drin, verwaist], [o1])).toEqual([lose, verwaist]);
  });
  it('blitzt nichts auf, solange die Ordner noch laden', () => {
    expect(ohneOrdner([lose, drin, verwaist], undefined)).toEqual([lose]);
  });
});

describe('Ordner löschen', () => {
  beforeEach(async () => {
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    for (const f of [ord('a'), ord('b', 'a'), ord('c', 'b')]) await getFolderRepository().create(f);
    for (const n of [notiz('1', { folderId: 'b' }), notiz('2', { folderId: 'c' }), notiz('3', { folderId: 'b', deletedAt: z })]) await getNoteRepository().create(n);
  });
  const stand = async () => ({
    ordner: (await getFolderRepository().getAll()).map((f) => `${f.id}<${f.parentId}`),
    notizen: (await getNoteRepository().getAll()).map((n) => `${n.id}:${n.folderId}:${n.deletedAt ? 'weg' : 'da'}`).sort(),
  });
  it('nur den Ordner: der Inhalt rückt hinauf, und zurück', async () => {
    const vorher = await stand();
    const zurueck = await ordnerLoeschen('b', false);
    expect(await stand()).toEqual({ ordner: ['a<null', 'c<a'], notizen: ['1:a:da', '2:c:da', '3:a:weg'] });
    await zurueck();
    expect(await stand()).toEqual(vorher);
  });
  it('mit Inhalt: Notizen in den Papierkorb, und zurück', async () => {
    const vorher = await stand();
    const zurueck = await ordnerLoeschen('b', true);
    expect(await stand()).toEqual({ ordner: ['a<null'], notizen: ['1:b:weg', '2:c:weg', '3:b:weg'] });
    expect((await getNoteRepository().getAll()).find((n) => n.id === '3')?.deletedAt).toBe(z);
    await zurueck();
    expect(await stand()).toEqual(vorher);
  });
});
