// Die IndexedDB-Repositories der Web-App müssen sich verhalten wie die
// InMemory-Varianten, gegen die alles andere geprüft ist: jede Folge läuft
// durch beide und muss dasselbe ergeben. Dazu das, worum es eigentlich geht —
// der Bestand überlebt ein Neuladen.
import 'fake-indexeddb/auto';

import { InMemoryBuchungRepository } from './BuchungRepository';
import { InMemoryChatRepository } from './ChatRepository';
import { InMemoryDocumentRepository } from './DocumentRepository';
import { InMemoryEventPersonRepository } from './EventPersonRepository';
import { InMemoryFolderRepository } from './FolderRepository';
import { InMemoryJournalRepository, type JournalEntry } from './JournalRepository';
import { DEFAULT_LIST_ID, InMemoryListRepository } from './ListRepository';
import { InMemoryNoteRepository } from './NoteRepository';
import { InMemoryPersonRepository } from './PersonRepository';
import { InMemoryPhotoRepository } from './PhotoRepository';
import { InMemoryTaskRepository } from './TaskRepository';
import type { Buchung, Chat, ChatMessage, List, Note, NoteFolder, Person, Task } from './types';
import * as idb from './web/IdbRepositories';
import { abfallEntsorgen, alleTermine, terminAendern, terminAnlegen, termineErsetzen, termineImFenster, terminLoeschen } from './web/termine';
import { parseWebEvents } from './backup';

const zeit = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const task = (id: string, x: Partial<Task> = {}) => ({ id, title: id, listId: 'a', sort: 0, createdAt: zeit(0), ...x }) as Task;

async function beide<R, E>(a: R, b: R, folge: (r: R) => Promise<E>) {
  const [x, y] = [await folge(a), await folge(b)];
  expect(x).toEqual(y);
  return x;
}

beforeEach(async () => {
  for (const R of Object.values(idb)) await new R().clearAll();
  await termineErsetzen([]);
});

it('Aufgaben: anlegen, ändern, nach Liste löschen, Sortierung', async () => {
  const ergebnis = await beide(new idb.IdbTaskRepository(), new InMemoryTaskRepository(), async (r) => {
    await r.create(task('x', { sort: 2 }));
    await r.create(task('y', { sort: 1, listId: 'b' }));
    await r.create(task('z', { sort: 3 }));
    await r.update('x', { title: 'neu' });
    await r.update('gibt-es-nicht', { title: 'nichts' });
    await r.remove('z');
    const vorher = await r.getAll();
    await r.removeByList('a');
    return [vorher, await r.getAll()];
  });
  expect(ergebnis[0].map((t) => t.title)).toEqual(['y', 'neu']);
  expect(ergebnis[1].map((t) => t.id)).toEqual(['y']);
});

it('Listen: die Standardliste ist immer da und nicht löschbar', async () => {
  const ids = await beide(new idb.IdbListRepository(), new InMemoryListRepository(), async (r) => {
    await r.create({ id: 'l', name: 'L', sort: 1 } as List);
    await r.remove(DEFAULT_LIST_ID);
    await r.update('l', { name: 'M' });
    const a = (await r.getAll()).map((l) => l.name);
    await r.clearAll();
    return [a, (await r.getAll()).map((l) => l.id)];
  });
  expect(ids).toEqual([['Erinnerungen', 'M'], [DEFAULT_LIST_ID]]);
});

it('Notizen und Personen: Reihenfolge wie im Speicher', async () => {
  await beide(new idb.IdbNoteRepository(), new InMemoryNoteRepository(), async (r) => {
    await r.create({ id: '1', body: 'a', updatedAt: zeit(1) } as Note);
    await r.create({ id: '2', body: 'b', updatedAt: zeit(2) } as Note);
    await r.update('1', { updatedAt: zeit(3) });
    return r.getAll();
  });
  await beide(new idb.IdbPersonRepository(), new InMemoryPersonRepository(), async (r) => {
    for (const name of ['Zoe', 'Ägidius', 'Berta']) await r.create({ id: name, name } as Person);
    await r.remove('Berta');
    return r.getAll();
  });
});

it('Ordner: Platz, dann Name', async () => {
  const namen = await beide(new idb.IdbFolderRepository(), new InMemoryFolderRepository(), async (r) => {
    for (const [name, sort] of [['Zebra', 1], ['Äpfel', 1], ['Reisen', 0], ['Weg', 0]] as const) {
      await r.create({ id: name, name, sort, parentId: null, smart: null, createdAt: zeit(0) } as NoteFolder);
    }
    await r.update('Reisen', { parentId: 'Zebra', smart: { alle: true, tags: ['x'] } });
    await r.remove('Weg');
    return r.getAll();
  });
  expect(namen.map((f) => f.name)).toEqual(['Reisen', 'Äpfel', 'Zebra']);
});

it('Haushaltsbuch: zuletzt Eingetragenes zuerst', async () => {
  await beide(new idb.IdbBuchungRepository(), new InMemoryBuchungRepository(), async (r) => {
    for (const n of [1, 3, 2]) await r.create({ id: `${n}`, betrag: n, ausnahmen: {}, createdAt: zeit(n) } as Buchung);
    await r.update('1', { ausnahmen: { '2026-01-01': null } });
    await r.remove('2');
    return r.getAll();
  });
});

it('Chats: Löschen nimmt genau die eigenen Nachrichten mit', async () => {
  const rest = await beide(new idb.IdbChatRepository(), new InMemoryChatRepository(), async (r) => {
    for (const id of ['c1', 'c2']) {
      await r.create({ id, title: id, updatedAt: zeit(1) } as Chat);
      for (const n of [2, 1]) await r.addMessage({ id: `${id}-${n}`, chatId: id, createdAt: zeit(n) } as ChatMessage);
    }
    const eigene = await r.getMessages('c2');
    await r.remove('c1');
    return [eigene, await r.getAllMessages()].map((l) => l.map((m) => m.id));
  });
  expect(rest).toEqual([['c2-1', 'c2-2'], ['c2-1', 'c2-2']]);
});

it('Abendbetrachtung: ein Eintrag pro Tag, erneutes Schreiben holt ihn zurück', async () => {
  const e = (id: string, text: string): JournalEntry => ({ id, date: '2026-01-01', text, deletedAt: null, createdAt: zeit(1), updatedAt: zeit(1) });
  const [einer] = await beide(new idb.IdbJournalRepository(), new InMemoryJournalRepository(), async (r) => {
    await r.upsert(e('abend-2026-01-01', 'erst'));
    await r.setDeletedAt('abend-2026-01-01', zeit(5));
    await r.upsert(e('j2', 'dann'));
    return r.getAll();
  });
  expect(einer).toMatchObject({ id: 'abend-2026-01-01', text: 'dann', deletedAt: null });
});

it('Personen am Termin: doppelt verknüpfen tut nichts', async () => {
  await beide(new idb.IdbEventPersonRepository(), new InMemoryEventPersonRepository(), async (r) => {
    const erst = await r.link('t', 'p');
    const nochmal = await r.link('t', 'p');
    await r.link('t', 'q');
    await r.link('u', 'q');
    await r.unlink('t', 'p');
    const a = (await r.getAll()).map((l) => `${l.eventId}${l.personId}`).sort();
    await r.removeForPerson('q');
    return [erst !== null, nochmal, a, await r.getAll()];
  });
});

it('Fotos und Dokumente: anhängen, entfernen, wiederherstellen', async () => {
  await beide(new idb.IdbPhotoRepository(), new InMemoryPhotoRepository(), async (r) => {
    const [p] = await r.add('t', ['u1', 'u2']);
    await r.add('anderer', ['u3']);
    await r.remove(p.id);
    const a = (await r.getForEvent('t')).map((x) => x.uri);
    await r.clearAll();
    await r.restore([{ id: 'f', eventId: 't', uri: 'u', addedAt: zeit(1) }]);
    return [a, await r.getAll()];
  });
  await beide(new idb.IdbDocumentRepository(), new InMemoryDocumentRepository(), async (r) => {
    await r.add({ id: 'd1', eventId: 't', name: 'A', uri: 'u', addedAt: zeit(1) });
    await r.restore([{ id: 'd2', eventId: 't', name: 'B', uri: 'u', addedAt: zeit(2) }]);
    return r.getAll();
  });
});

it('ein zweiter Tab sieht den Bestand und überschreibt ihn nicht', async () => {
  const [tab1, tab2] = [new idb.IdbTaskRepository(), new idb.IdbTaskRepository()];
  await tab1.getAll();
  await tab2.create(task('aus-tab-2'));
  await tab1.create(task('aus-tab-1'));
  expect((await tab2.getAll()).map((t) => t.id).sort()).toEqual(['aus-tab-1', 'aus-tab-2']);
});

it('der Bestand überlebt ein Neuladen', async () => {
  await new idb.IdbTaskRepository().create(task('bleibt'));
  let danach: Task[] = [];
  await jest.isolateModulesAsync(async () => {
    const frisch = require('./web/IdbRepositories') as typeof idb;
    danach = await new frisch.IdbTaskRepository().getAll();
  });
  expect(danach.map((t) => t.id)).toEqual(['bleibt']);
});

describe('Termine der Web-App', () => {
  const t = (title: string, start: string, end: string, allDay = false) =>
    terminAnlegen({ title, start: new Date(start).toISOString(), end: new Date(end).toISOString(), allDay, notes: null, location: null });
  const tag = (d: string) => termineImFenster(new Date(`${d}T00:00:00`), new Date(`${d}T23:59:59`)).then((x) => x.map((e) => e.title));

  it('liefert genau, was das Fenster berührt', async () => {
    await t('spät', '2026-03-02T18:00:00', '2026-03-02T19:00:00');
    await t('früh', '2026-03-02T08:00:00', '2026-03-02T09:00:00');
    await t('ganztägig', '2026-03-01T00:00:00', '2026-03-02T00:00:00', true);
    await t('Reise', '2026-02-27T10:00:00', '2026-03-05T10:00:00');
    expect(await tag('2026-03-02')).toEqual(['Reise', 'früh', 'spät']);
    expect(await tag('2026-03-01')).toEqual(['Reise', 'ganztägig']);
  });

  it('Löschen nimmt Dokumente und Personen mit, Fotos bleiben', async () => {
    const id = await t('weg', '2026-03-02T08:00:00', '2026-03-02T09:00:00');
    await terminAendern(id, { title: 'gleich weg' });
    expect((await alleTermine())[0]).toMatchObject({ id, title: 'gleich weg' });
    await new idb.IdbEventPersonRepository().link(id, 'p');
    await new idb.IdbDocumentRepository().add({ id: 'd', eventId: id, name: 'A', uri: 'u', addedAt: zeit(1) });
    await new idb.IdbDocumentRepository().add({ id: 'fremd', eventId: 'x', name: 'B', uri: 'u', addedAt: zeit(1) });
    await new idb.IdbPhotoRepository().add(id, ['foto']);
    await terminLoeschen(id);
    expect(await alleTermine()).toEqual([]);
    expect(await new idb.IdbEventPersonRepository().getAll()).toEqual([]);
    expect((await new idb.IdbDocumentRepository().getAll()).map((d) => d.id)).toEqual(['fremd']);
    expect(await new idb.IdbPhotoRepository().getAll()).toHaveLength(1);
  });

  it('ein gelöschter Termin kommt mit allem zurück; seine Dateien warten so lange', async () => {
    const dateien = jest.requireActual<typeof import('./web/dateien')>('./web/dateien');
    const id = await t('weg', '2026-03-02T08:00:00', '2026-03-02T09:00:00');
    const vorher = await alleTermine();
    const uri = await dateien.dateiAblegen(new Blob(['x']), 'pdf');
    await new idb.IdbEventPersonRepository().link(id, 'p');
    await new idb.IdbDocumentRepository().add({ id: 'd', eventId: id, name: 'A', uri, addedAt: zeit(1) });
    const zurueck = await terminLoeschen(id);
    await zurueck();
    expect(await alleTermine()).toEqual(vorher);
    expect((await new idb.IdbEventPersonRepository().getAll()).map((l) => l.personId)).toEqual(['p']);
    expect(await new idb.IdbDocumentRepository().getAll()).toHaveLength(1);
    // Zurückgeholt: die Datei wird wieder gebraucht und bleibt.
    const spaeter = Date.now() + 600_000;
    await abfallEntsorgen(spaeter);
    expect(await dateien.dateiLesen(uri)).not.toBeNull();
    await terminLoeschen(id);
    await abfallEntsorgen();
    expect(await dateien.dateiLesen(uri)).not.toBeNull();
    await abfallEntsorgen(spaeter);
    expect(await dateien.dateiLesen(uri)).toBeNull();
  });

  it('Backup: unlesbare Termine fallen weg, der Rest kommt heil zurück', () => {
    const gut = { id: '1', title: 'A', notes: null, location: 'Wien', allDay: false, start: zeit(1), end: zeit(2) };
    expect(parseWebEvents([gut, { ...gut, start: 'morgen' }, { id: '2' }, null])).toEqual([gut]);
  });
});
