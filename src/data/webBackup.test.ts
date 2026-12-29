// Wiederherstellen im Browser: ganz oder gar nicht, und Gelöschtes bleibt gelöscht.
import 'fake-indexeddb/auto';
import { Platform } from 'react-native';

import { rettungEinloesen, rettungMerken, rettungOffen } from '@/lib/rettung';

import { importBackup } from './backup';
import type { Note } from './types';
import { __setJournalRepositoryForTests, __setNoteRepositoryForTests } from './index';
import * as idb from './web/IdbRepositories';
import { alle } from './web/idb';
import { alleTermine, terminAnlegen, termineErsetzen, terminLoeschen } from './web/termine';

const paket = (x: object) => JSON.stringify({ app: 'stille', schemaVersion: 3, lists: [], tasks: [], ...x });
const z = '2026-01-01T00:00:00.000Z';
const termin = { title: 'Chor', notes: null, location: null, allDay: false, start: z, end: '2026-01-01T01:00:00.000Z' };
const nativ = Platform.OS;

beforeAll(() => {
  Platform.OS = 'web';
});
afterAll(() => {
  Platform.OS = nativ;
});
beforeEach(async () => {
  for (const R of Object.values(idb)) await new R().clearAll();
  await termineErsetzen([]);
  __setNoteRepositoryForTests(new idb.IdbNoteRepository());
  __setJournalRepositoryForTests(new idb.IdbJournalRepository());
});

it('behält den alten Bestand, wenn das Schreiben mittendrin scheitert', async () => {
  await importBackup(paket({ tasks: [{ id: 'alt', title: 'Alt' }] }));
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
    if (this.name === 'journal') throw new DOMException('voll', 'QuotaExceededError');
    return put.apply(this, a);
  };
  try {
    const neu = paket({ tasks: [{ id: 'neu', title: 'Neu' }], journal: [{ id: 'j', date: '2026-01-01', text: 'x' }] });
    await expect(importBackup(neu)).rejects.toThrow('voll');
  } finally {
    IDBObjectStore.prototype.put = put;
  }
  expect((await alle<{ id: string }>('tasks')).map((t) => t.id)).toEqual(['alt']);
});

it('stellt Ordner samt ihren Notizen wieder her', async () => {
  const f = { id: 'f', name: 'Reisen', parentId: null, smart: null, sort: 1, createdAt: z };
  await importBackup(paket({ folders: [f, { id: 'kaputt' }], notes: [{ id: 'n', body: 'Rom', folderId: 'f' }] }));
  expect(await new idb.IdbFolderRepository().getAll()).toEqual([f]);
  expect((await new idb.IdbNoteRepository().getAll())[0].folderId).toBe('f');
});

it('stellt das Haushaltsbuch wieder her und leert, was das Backup nicht kennt', async () => {
  await importBackup(paket({ buchungen: [{ id: 'b', titel: 'Billa', betrag: 1250, datum: '2026-12-01' }] }));
  expect((await new idb.IdbBuchungRepository().getAll()).map((b) => [b.id, b.art, b.rrule])).toEqual([['b', 'aus', null]]);
  await importBackup(paket({}));
  expect(await new idb.IdbBuchungRepository().getAll()).toEqual([]);
});

it('legt die Standardliste an und lässt Betrachtungen im Papierkorb', async () => {
  await importBackup(paket({ journal: [{ id: 'j', date: '2026-01-01', text: 'x', deletedAt: z }] }));
  expect((await new idb.IdbListRepository().getAll()).map((l) => l.id)).toEqual(['default']);
  expect((await new idb.IdbJournalRepository().getAll())[0].deletedAt).toBe(z);
});

it('ersetzt Termine nur, wenn das Backup welche kennt', async () => {
  await terminAnlegen(termin);
  await importBackup(paket({}));
  expect(await alleTermine()).toHaveLength(1);
  await importBackup(paket({ webEvents: [] }));
  expect(await alleTermine()).toHaveLength(0);
});

it('Serie vom iPhone: Anhänge bleiben, bis der letzte Termin weg ist', async () => {
  const dok = [{ id: 'd', eventId: 'S', name: 'Noten', ext: 'pdf', data: 'AAAA', addedAt: z }];
  await importBackup(paket({ webEvents: [{ ...termin, id: 'S-1', serie: 'S' }, { ...termin, id: 'S-2', serie: 'S' }], documents: dok }), {
    writeDocumentFromBase64: async () => 'stoa-datei:x.pdf',
  });
  await terminLoeschen('S-1');
  expect(await new idb.IdbDocumentRepository().getAll()).toHaveLength(1);
  await terminLoeschen('S-2');
  expect(await new idb.IdbDocumentRepository().getAll()).toHaveLength(0);
});

describe('Rettung beim Schließen des Tabs', () => {
  const speicher = new Map<string, string>();
  beforeEach(() => {
    speicher.clear();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => speicher.get(k) ?? null,
      setItem: (k: string, v: string) => void speicher.set(k, v),
      removeItem: (k: string) => void speicher.delete(k),
    };
  });
  const notiz = (updatedAt: string) => ({ id: 'n', body: 'alt', taskId: null, eventId: null, pinned: false, deletedAt: null, createdAt: z, updatedAt }) as Note;

  it('trägt den letzten Stand nach und räumt auf', async () => {
    await new idb.IdbNoteRepository().create(notiz(z));
    rettungMerken('notiz', 'n', 'zwischen');
    rettungMerken('notiz', 'n', 'letzter Satz');
    rettungMerken('abend', '2026-01-02', 'guter Tag');
    await rettungEinloesen();
    expect((await new idb.IdbNoteRepository().getAll())[0].body).toBe('letzter Satz');
    expect((await new idb.IdbJournalRepository().getAll())[0]).toMatchObject({ date: '2026-01-02', text: 'guter Tag' });
    expect(rettungOffen()).toBe(false);
  });

  it('überschreibt nichts Jüngeres', async () => {
    rettungMerken('notiz', 'n', 'veraltet');
    await new idb.IdbNoteRepository().create(notiz('2999-01-01T00:00:00.000Z'));
    await rettungEinloesen();
    expect((await new idb.IdbNoteRepository().getAll())[0].body).toBe('alt');
  });
});
