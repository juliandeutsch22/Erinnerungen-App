// backup.test.ts — Export/Import-Roundtrip (Fahrplan §3.8) über die InMemory-Repos.
import { type BackupBundle, describeSummary, exportToJsonString, importBackup, summarizeBundle } from './backup';
import {
  __setBuchungRepositoryForTests,
  __setChatRepositoryForTests,
  __setDocumentRepositoryForTests,
  __setJournalRepositoryForTests,
  __setListRepositoryForTests,
  __setEventPersonRepositoryForTests,
  __setFolderRepositoryForTests,
  __setNoteRepositoryForTests,
  __setPersonRepositoryForTests,
  __setPhotoRepositoryForTests,
  __setTaskRepositoryForTests,
 getBuchungRepository, getChatRepository, getDocumentRepository, getEventPersonRepository, getFolderRepository, getJournalRepository, getListRepository, getNoteRepository, getPersonRepository, getPhotoRepository, getTaskRepository } from './index';
import { InMemoryBuchungRepository } from './BuchungRepository';
import { InMemoryChatRepository } from './ChatRepository';
import { InMemoryDocumentRepository } from './DocumentRepository';
import { InMemoryFolderRepository } from './FolderRepository';
import { InMemoryJournalRepository } from './JournalRepository';
import { InMemoryListRepository } from './ListRepository';
import { InMemoryNoteRepository } from './NoteRepository';
import { InMemoryEventPersonRepository } from './EventPersonRepository';
import { InMemoryPersonRepository } from './PersonRepository';
import { InMemoryPhotoRepository } from './PhotoRepository';
import { InMemoryTaskRepository } from './TaskRepository';
import type { SavedFilter } from '@/lib/taskFilters';
import type { Task } from './types';

function task(overrides: Partial<Task>): Task {
  return {
    id: 't1',
    listId: 'default',
    title: 'Test',
    note: null,
    dueDate: null,
    dueTime: null,
    rrule: null,
    flagged: false,
    eventId: null,
    completedAt: null,
    notificationId: null,
    tags: [],
    subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z',
    sort: 1,
    ...overrides,
  };
}

const noPhotos = { savedFilters: [] as SavedFilter[], dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [], assistantMemory: '' };

describe('Backup', () => {
  beforeEach(() => {
    __setListRepositoryForTests(new InMemoryListRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
    __setChatRepositoryForTests(new InMemoryChatRepository());
    __setDocumentRepositoryForTests(new InMemoryDocumentRepository());
    __setJournalRepositoryForTests(new InMemoryJournalRepository());
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());
  });

  afterEach(() => {
    __setListRepositoryForTests(null);
    __setTaskRepositoryForTests(null);
    __setPhotoRepositoryForTests(null);
    __setNoteRepositoryForTests(null);
    __setFolderRepositoryForTests(null);
    __setBuchungRepositoryForTests(null);
    __setChatRepositoryForTests(null);
    __setDocumentRepositoryForTests(null);
    __setJournalRepositoryForTests(null);
    __setPersonRepositoryForTests(null);
    __setEventPersonRepositoryForTests(null);
  });

  it('Roundtrip: Export → Import stellt Listen + Aufgaben wieder her', async () => {
    await getListRepository().create({ id: 'l1', name: 'Einkauf', icon: 'shopping-cart', color: '#5B6CFF', goal: null, deadline: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' });
    await getTaskRepository().create(task({ id: 't1', listId: 'l1', title: 'Milch', dueDate: '2026-07-04', dueTime: '09:00', rrule: 'weekly', notificationId: 'notif-alt' }));
    await getTaskRepository().create(task({ id: 't2', title: 'Steuer', completedAt: '2026-07-02T10:00:00.000Z' }));
    await getTaskRepository().create(task({ id: 't3', title: 'Agenda vorbereiten', eventId: 'evt-42' }));
    await getNoteRepository().create({
      id: 'n1',
      body: 'Meeting-Notizen\nPunkte für Q3',
      taskId: 't3',
      eventId: 'evt-42',
      pinned: true,
      deletedAt: null,
      createdAt: '2026-07-02T09:00:00.000Z',
      updatedAt: '2026-07-02T09:30:00.000Z',
    });
    await getChatRepository().create({
      id: 'c1', title: 'Airbnb für Rom', eventId: 'evt-42', taskId: null, noteId: null, deletedAt: null,
      context: 'Termin: Rom-Reise', createdAt: '2026-07-02T09:00:00.000Z', updatedAt: '2026-07-02T09:30:00.000Z',
    });
    await getChatRepository().addMessage({
      id: 'cm1', chatId: 'c1', role: 'user', content: 'Such mir was Zentrales', createdAt: '2026-07-02T09:05:00.000Z',
    });

    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));

    // Frische Repos = neues Gerät.
    __setListRepositoryForTests(new InMemoryListRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
    __setChatRepositoryForTests(new InMemoryChatRepository());

    const result = await importBackup(json);
    expect(result).toEqual({ lists: 2, tasks: 3, notes: 1, filters: 0, photos: 0, chats: 1, documents: 0, journal: 0, buchungen: 0, termine: 0, ohneInhalt: 0 }); // Standardliste + Einkauf

    // Chat samt Verlauf und Kontext überlebt den Roundtrip.
    const restoredChats = await getChatRepository().getAll();
    expect(restoredChats[0].context).toBe('Termin: Rom-Reise');
    const restoredMsgs = await getChatRepository().getMessages('c1');
    expect(restoredMsgs).toHaveLength(1);
    expect(restoredMsgs[0].content).toContain('Zentrales');

    const tasks = await getTaskRepository().getAll();
    const milch = tasks.find((t) => t.id === 't1')!;
    expect(milch.title).toBe('Milch');
    expect(milch.listId).toBe('l1');
    expect(milch.dueDate).toBe('2026-07-04');
    expect(milch.rrule).toBe('weekly');
    // Notification-IDs gehören zum alten Install → zurückgesetzt.
    expect(milch.notificationId).toBeNull();
    expect(tasks.find((t) => t.id === 't2')!.completedAt).toBe('2026-07-02T10:00:00.000Z');
    // Termin-Verknüpfung überlebt den Roundtrip.
    expect(tasks.find((t) => t.id === 't3')!.eventId).toBe('evt-42');

    const lists = await getListRepository().getAll();
    expect(lists.map((l) => l.name).sort()).toEqual(['Einkauf', 'Erinnerungen']);
    // Alte Marken-Farbe (Indigo) zieht über die Kette auf die Ägäis-Palette um.
    expect(lists.find((l) => l.id === 'l1')!.color).toBe('#7E8C5C');

    // Notiz überlebt den Roundtrip samt Verknüpfungen.
    const restoredNotes = await getNoteRepository().getAll();
    expect(restoredNotes).toHaveLength(1);
    expect(restoredNotes[0].body).toContain('Meeting-Notizen');
    expect(restoredNotes[0].taskId).toBe('t3');
    expect(restoredNotes[0].eventId).toBe('evt-42');
    // Anheften überlebt; ältere Backups ohne das Feld → false (siehe Import-Defaults).
    expect(restoredNotes[0].pinned).toBe(true);
    expect(restoredNotes[0].deletedAt).toBeNull();
  });

  it('Roundtrip: Projekt-Ziel, Deadline und „abgeschlossen" bleiben erhalten', async () => {
    await getListRepository().create({ id: 'p1', name: 'Umzug', icon: 'briefcase', color: '#5B6CFF', goal: 'Bis Ende Juli umziehen', deadline: '2026-07-31', completedAt: '2026-07-30T18:00:00.000Z', sort: 2, createdAt: '2026-07-01T08:00:00.000Z' });
    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));

    __setListRepositoryForTests(new InMemoryListRepository());
    await importBackup(json);

    const p = (await getListRepository().getAll()).find((l) => l.id === 'p1')!;
    expect(p.goal).toBe('Bis Ende Juli umziehen');
    expect(p.deadline).toBe('2026-07-31');
    expect(p.completedAt).toBe('2026-07-30T18:00:00.000Z');
  });

  it('Roundtrip: Smart-Filter und Fotos (mit Datei-IO) werden wiederhergestellt', async () => {
    const filter: SavedFilter = { id: 'f1', name: 'Arbeit heute', tags: ['arbeit'], flagged: true, range: 'today', includeCompleted: false };
    await getPhotoRepository().restore([
      { id: 'p1', eventId: 'ev-9', uri: 'file:///old/a.png', addedAt: '2026-07-02T10:00:00.000Z' },
      { id: 'p2', eventId: 'ev-9', uri: 'file:///old/b.jpg', addedAt: '2026-07-02T10:00:01.000Z' },
    ]);

    // Fake-IO: Base64 pro URI beim Export, neue URI beim Import.
    const bytes: Record<string, string> = { 'file:///old/a.png': 'AAAA', 'file:///old/b.jpg': 'BBBB' };
    const written: { ext: string; data: string }[] = [];
    const json = await exportToJsonString(
      { savedFilters: [filter], dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [], assistantMemory: '', readPhotoBase64: async (uri) => bytes[uri] ?? null, extFromUri: (uri) => uri.split('.').pop()! },
      new Date('2026-07-03T12:00:00.000Z'),
    );

    // Neues Gerät.
    __setListRepositoryForTests(new InMemoryListRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    const restoredFilters: SavedFilter[][] = [];

    const result = await importBackup(json, {
      setSavedFilters: (f) => restoredFilters.push(f),
      writePhotoFromBase64: async (ext, data) => {
        written.push({ ext, data });
        return `file:///new/${written.length}.${ext}`;
      },
    });

    expect(result.filters).toBe(1);
    expect(result.photos).toBe(2);
    expect(restoredFilters[0]).toEqual([filter]);
    // Bytes wurden korrekt durchgereicht (png/jpg unterschieden). getAll liefert
    // die neuesten zuerst → b.jpg (10:00:01) vor a.png (10:00:00).
    expect(written).toEqual([
      { ext: 'jpg', data: 'BBBB' },
      { ext: 'png', data: 'AAAA' },
    ]);
    const photos = await getPhotoRepository().getAll();
    expect(photos.map((p) => p.eventId)).toEqual(['ev-9', 'ev-9']);
    expect(photos.every((p) => p.uri.startsWith('file:///new/'))).toBe(true);
  });

  it('Roundtrip: Dokumente (mit Datei-IO) und Abendbetrachtungen überleben', async () => {
    await getDocumentRepository().restore([
      { id: 'd1', eventId: 'ev-9', name: 'Flugticket Rom.pdf', uri: 'file:///old/t.pdf', addedAt: '2026-07-02T10:00:00.000Z' },
      { id: 'd2', eventId: 'ev-9', name: 'Riesig.zip', uri: 'file:///old/big.zip', addedAt: '2026-07-02T10:00:01.000Z' },
    ]);
    await getJournalRepository().upsert({ id: 'j1', date: '2026-07-02', text: 'Ruhiger Tag.', deletedAt: null, createdAt: '2026-07-02T21:00:00.000Z', updatedAt: '2026-07-02T21:00:00.000Z' });

    // Fake-IO: das große Dokument liefert null (Limit) → nur Verknüpfung im Export.
    const bytes: Record<string, string | null> = { 'file:///old/t.pdf': 'PDFDATA', 'file:///old/big.zip': null };
    const json = await exportToJsonString(
      { savedFilters: [], dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [], assistantMemory: '', readDocumentBase64: async (uri) => bytes[uri] ?? null, extFromUri: (uri) => uri.split('.').pop()! },
      new Date('2026-07-03T12:00:00.000Z'),
    );

    // Neues Gerät.
    __setDocumentRepositoryForTests(new InMemoryDocumentRepository());
    __setJournalRepositoryForTests(new InMemoryJournalRepository());
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());

    const result = await importBackup(json, {
      writeDocumentFromBase64: async (ext, data) => `file:///new/doc.${ext}#${data.length}`,
    });

    // Nur das eingebettete Dokument kommt zurück — das übergroße war reine Verknüpfung.
    expect(result.documents).toBe(1);
    expect(result.journal).toBe(1);
    const docs = await getDocumentRepository().getAll();
    expect(docs).toHaveLength(1);
    expect(docs[0].name).toBe('Flugticket Rom.pdf');
    expect(docs[0].uri).toBe('file:///new/doc.pdf#7');
    const journal = await getJournalRepository().getAll();
    expect(journal[0].text).toBe('Ruhiger Tag.');
    expect(journal[0].date).toBe('2026-07-02');
  });

  it('ohne Datei-Senke werden Fotos übersprungen (Web/Einfügen)', async () => {
    await getPhotoRepository().restore([
      { id: 'p1', eventId: 'ev-9', uri: 'file:///old/a.png', addedAt: '2026-07-02T10:00:00.000Z' },
    ]);
    const json = await exportToJsonString({ savedFilters: [], dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [], assistantMemory: '', readPhotoBase64: async () => 'AAAA' });

    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    const result = await importBackup(json); // keine Senken
    expect(result.photos).toBe(0);
    expect(await getPhotoRepository().getAll()).toEqual([]);
  });

  it('liest ältere schemaVersion-1-Backups (ohne Filter/Fotos)', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 1,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      tasks: [{ id: 'x', listId: 'default', title: 'Alt' }],
    });
    const result = await importBackup(json);
    expect(result).toEqual({ lists: 0, tasks: 1, notes: 0, filters: 0, photos: 0, chats: 0, documents: 0, journal: 0, buchungen: 0, termine: 0, ohneInhalt: 0 });
  });

  it('Aufgaben mit unbekannter Liste fallen in die Standardliste', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 1,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      tasks: [{ id: 'x', listId: 'weg', title: 'Verwaist' }],
    });
    await importBackup(json);
    const tasks = await getTaskRepository().getAll();
    expect(tasks[0].listId).toBe('default');
  });

  it('nimmt die Listen-Zuordnung von Notizen und Chats mit', async () => {
    await getListRepository().create({ id: 'l1', name: 'Umzug', icon: 'inbox', color: '#5B6CFF', goal: null, deadline: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' });
    await getNoteRepository().create({
      id: 'n1', body: 'Maße der Küche', taskId: null, eventId: null, listId: 'l1',
      pinned: false, deletedAt: null, createdAt: '2026-07-02T09:00:00.000Z', updatedAt: '2026-07-02T09:00:00.000Z',
    });
    await getChatRepository().create({
      id: 'c1', title: 'Kellerregal', eventId: null, taskId: null, noteId: null, listId: 'l1',
      context: null, deletedAt: null, createdAt: '2026-07-02T09:00:00.000Z', updatedAt: '2026-07-02T09:00:00.000Z',
    });

    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    __setListRepositoryForTests(new InMemoryListRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
    __setChatRepositoryForTests(new InMemoryChatRepository());
    await importBackup(json);

    expect((await getNoteRepository().getAll())[0].listId).toBe('l1');
    expect((await getChatRepository().getAll())[0].listId).toBe('l1');
  });

  it('sichert Ordner samt Regeln und was darin liegt', async () => {
    const f = { id: 'f', name: 'Reisen', parentId: null, smart: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' };
    const k = { ...f, id: 'k', name: 'Italien', parentId: 'f' };
    const s = { ...f, id: 's', name: 'Offen', sort: 2, smart: { alle: false, tags: ['garten'], offen: true, tage: 7 } };
    for (const x of [f, k, s]) await getFolderRepository().create(x);
    const n = { taskId: null, eventId: null, pinned: false, deletedAt: null, createdAt: f.createdAt, updatedAt: f.createdAt };
    await getNoteRepository().create({ id: 'n1', body: 'Rom', folderId: 'k', ...n });
    await getNoteRepository().create({ id: 'n2', body: 'Lose', folderId: 'weg', ...n });
    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    expect(describeSummary(summarizeBundle(JSON.parse(json) as BackupBundle))).toContain('3 Ordner');
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    await importBackup(json);
    expect(await getFolderRepository().getAll()).toEqual([k, f, s]);
    expect(Object.fromEntries((await getNoteRepository().getAll()).map((x) => [x.id, x.folderId]))).toEqual({ n1: 'k', n2: null });
  });

  it('sichert das Haushaltsbuch, Geburtstage und den Soll-Tag einer Serie', async () => {
    const b = {
      id: 'b1', betrag: 80000, art: 'aus' as const, titel: 'Miete', kategorie: 'wohnen', datum: '2026-07-31', rrule: 'monthly' as const, bis: '2027-06-30',
      ausnahmen: { '2026-09-30': null, '2026-10-31': 70000 }, notiz: 'Dauerauftrag', personId: 'p1', listId: 'default', taskId: 't1', createdAt: '2026-07-01T08:00:00.000Z', deletedAt: null,
    };
    await getPersonRepository().create({ id: 'p1', name: 'Anna', note: null, geburtstag: '--02-29', sort: 1, createdAt: b.createdAt });
    await getTaskRepository().create(task({ id: 't1', dueDate: '2026-09-30', serienTag: '2026-09-31', rrule: 'monthly' }));
    await getBuchungRepository().create(b);
    await getBuchungRepository().create({ ...b, id: 'b2', personId: 'weg', listId: 'weg', taskId: 'weg', deletedAt: b.createdAt });
    const kategorien = [{ id: 'hund', name: 'Hund', icon: 'punkte', art: 'aus' as const, budget: 5000 }];
    const json = await exportToJsonString({ ...noPhotos, haushaltKategorien: kategorien }, new Date('2026-07-03T12:00:00.000Z'));
    expect(describeSummary(summarizeBundle(JSON.parse(json) as BackupBundle))).toContain('1 Buchungen');

    const kaputt = [{ ...b, id: 'x', betrag: -5 }, { ...b, id: 'y', datum: 'bald' }, { ...b, id: 'z', rrule: 'after:m:1', bis: 'nie', ausnahmen: { '2026-09-30': 'viel', egal: 1 } }];
    const roh = JSON.parse(json) as BackupBundle;
    let da: unknown = null;
    const { buchungen } = await importBackup(JSON.stringify({ ...roh, buchungen: [...roh.buchungen!, ...kaputt] }), { setHaushaltKategorien: (k) => { da = k; } });
    expect(buchungen).toBe(3);
    const alle = Object.fromEntries((await getBuchungRepository().getAll()).map((x) => [x.id, x]));
    expect(alle.b1).toEqual(b);
    expect(alle.b2).toEqual({ ...b, id: 'b2', personId: null, listId: null, taskId: null, deletedAt: b.createdAt });
    expect(alle.z).toMatchObject({ rrule: null, bis: null, ausnahmen: {} });
    expect((da as { id: string }[]).map((k) => k.id)).toEqual(['hund', 'sonstiges', 'einnahme']);
    expect((await getPersonRepository().getAll())[0].geburtstag).toBe('--02-29');
    expect((await getTaskRepository().getAll())[0].serienTag).toBe('2026-09-31');

    // Ein älteres Backup kennt keine Kategorien: die eigenen bleiben.
    da = 'unberührt';
    await importBackup(JSON.stringify({ ...roh, buchungen: undefined, haushaltKategorien: undefined }), { setHaushaltKategorien: (k) => { da = k; } });
    expect([da, await getBuchungRepository().getAll()]).toEqual(['unberührt', []]);
  });

  it('wirft eine Zuordnung weg, deren Liste im Backup fehlt — sonst hinge sie an einem Projekt, das nie aufgeht', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 1,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      tasks: [],
      notes: [{ id: 'n1', body: 'Verwaist', listId: 'weg' }],
      chats: [{ id: 'c1', title: 'Auch verwaist', listId: 'weg' }],
    });
    await importBackup(json);
    expect((await getNoteRepository().getAll())[0].listId).toBeNull();
    expect((await getChatRepository().getAll())[0].listId).toBeNull();
  });

  it('sichert Personen und alles, was an ihnen hängt', async () => {
    await getPersonRepository().create({ id: 'p1', name: 'Anna', note: '0170…', sort: 1, createdAt: '2026-07-01T08:00:00.000Z' });
    await getTaskRepository().create(task({ id: 't1', title: 'Urlaub abstimmen', personId: 'p1', waiting: true, waitingFor: 'Rückmeldung' }));
    await getNoteRepository().create({
      id: 'n1', body: 'Urlaubswünsche', taskId: null, eventId: null, personId: 'p1',
      pinned: false, deletedAt: null, createdAt: '2026-07-02T09:00:00.000Z', updatedAt: '2026-07-02T09:00:00.000Z',
    });

    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    await importBackup(json);

    const leute = await getPersonRepository().getAll();
    expect(leute.map((p) => p.name)).toEqual(['Anna']);
    expect(leute[0].note).toBe('0170…');

    const t = (await getTaskRepository().getAll())[0];
    expect(t.personId).toBe('p1');
    expect(t.waiting).toBe(true);
    expect(t.waitingFor).toBe('Rückmeldung');
    expect((await getNoteRepository().getAll())[0].personId).toBe('p1');
  });

  it('wirft eine Person-Zuordnung weg, die im Backup niemanden trifft', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 3,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      people: [],
      tasks: [{ id: 'x', listId: 'default', title: 'Verwaist', personId: 'weg', waiting: true }],
      notes: [{ id: 'n1', body: 'Auch verwaist', personId: 'weg' }],
    });
    await importBackup(json);
    const t = (await getTaskRepository().getAll())[0];
    expect(t.personId).toBeNull();
    // Der WARTEZUSTAND bleibt — er hängt nicht an der Person.
    expect(t.waiting).toBe(true);
    expect((await getNoteRepository().getAll())[0].personId).toBeNull();
  });

  it('schluckt doppelte Namen — zwei „Anna" wären zwei Ansichten für eine Person', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 3,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      people: [
        { id: 'p1', name: 'Anna', createdAt: 'A' },
        { id: 'p2', name: ' anna ', createdAt: 'B' },
      ],
      tasks: [],
    });
    await importBackup(json);
    expect((await getPersonRepository().getAll()).map((p) => p.id)).toEqual(['p1']);
  });

  it('liest Backups ohne Personen (vor v1.73.0) ohne Fehler', async () => {
    const json = JSON.stringify({
      app: 'stille', schemaVersion: 2, exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [], tasks: [{ id: 'x', listId: 'default', title: 'Alt' }],
    });
    await expect(importBackup(json)).resolves.toBeTruthy();
    expect((await getPersonRepository().getAll())).toEqual([]);
    expect((await getTaskRepository().getAll())[0].waiting).toBe(false);
  });

  it('sichert, wer bei welchem Termin dabei ist', async () => {
    await getPersonRepository().create({ id: 'p1', name: 'Anna', note: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' });
    await getEventPersonRepository().restore([
      { id: 'l1', eventId: 'ev-9', personId: 'p1', addedAt: '2026-07-02T09:00:00.000Z' },
    ]);

    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());
    await importBackup(json);

    const links = await getEventPersonRepository().getAll();
    expect(links).toHaveLength(1);
    // Die eventId zeigt auf den Gerätekalender und bleibt wie bei Fotos stehen.
    expect(links[0].eventId).toBe('ev-9');
    expect(links[0].personId).toBe('p1');
  });

  it('wirft eine Termin-Verknüpfung weg, deren Person im Backup fehlt', async () => {
    const json = JSON.stringify({
      app: 'stille',
      schemaVersion: 3,
      exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [],
      tasks: [],
      people: [],
      eventPeople: [{ id: 'l1', eventId: 'ev-9', personId: 'weg' }],
    });
    await importBackup(json);
    expect(await getEventPersonRepository().getAll()).toEqual([]);
  });

  it('sichert Telefon, E-Mail und Adressbuch-Herkunft einer Person', async () => {
    await getPersonRepository().create({
      id: 'p1', name: 'Herr Brandt', note: 'Dachdecker',
      phone: '+49 170 1234567', email: 'brandt@example.org', contactId: 'ABC-123',
      sort: 1, createdAt: '2026-07-01T08:00:00.000Z',
    });
    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    await importBackup(json);

    const [p] = await getPersonRepository().getAll();
    expect(p.phone).toBe('+49 170 1234567');
    expect(p.email).toBe('brandt@example.org');
    // Die Kennung wandert mit — sie taugt auf einem anderen iPhone zwar
    // nichts, aber genau dafür liegen Name und Nummer als eigene Felder da.
    expect(p.contactId).toBe('ABC-123');
  });

  it('liest Personen aus Backups vor v1.75.0 ohne die neuen Felder', async () => {
    const json = JSON.stringify({
      app: 'stille', schemaVersion: 3, exportedAt: '2026-07-03T12:00:00.000Z',
      lists: [], tasks: [], people: [{ id: 'p1', name: 'Anna', createdAt: 'A' }],
    });
    await importBackup(json);
    const [p] = await getPersonRepository().getAll();
    expect(p.name).toBe('Anna');
    expect(p.phone).toBeNull();
    expect(p.contactId).toBeNull();
  });

  it('lehnt fremdes/ungültiges JSON ab', async () => {
    await expect(importBackup('kein json')).rejects.toThrow('Das ist kein Backup von Stoa.');
    await expect(importBackup('{"app":"cairn","schemaVersion":1}')).rejects.toThrow('Das ist kein Backup von Stoa');
  });
});

describe('Papierkorb im Backup', () => {
  beforeEach(() => {
    __setListRepositoryForTests(new InMemoryListRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
    __setChatRepositoryForTests(new InMemoryChatRepository());
    __setDocumentRepositoryForTests(new InMemoryDocumentRepository());
    __setJournalRepositoryForTests(new InMemoryJournalRepository());
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());
  });

  it('deletedAt überlebt den Export/Import-Roundtrip', async () => {
    await getTaskRepository().create(task({ id: 'aktiv' }));
    await getTaskRepository().create(task({ id: 'weg', deletedAt: '2026-07-20T10:00:00.000Z' }));
    const json = await exportToJsonString(noPhotos);
    await importBackup(json);
    const tasks = await getTaskRepository().getAll();
    expect(tasks.find((t) => t.id === 'aktiv')?.deletedAt ?? null).toBeNull();
    expect(tasks.find((t) => t.id === 'weg')?.deletedAt).toBe('2026-07-20T10:00:00.000Z');
  });

  it('Roundtrip: die Tages-Sätze des Bogens werden gesichert und zurückgespielt', async () => {
    const json = await exportToJsonString({
      savedFilters: [],
      dayIntentions: { '2026-07-27': { text: 'Ruhig bleiben', done: true }, '2026-07-26': { text: 'Zuhören', done: false } }, terminErinnerungen: {}, haushaltKategorien: [],
      assistantMemory: '',
    });
    expect(JSON.parse(json).dayIntentions['2026-07-27'].text).toBe('Ruhig bleiben');

    let restored: Record<string, { text: string; done: boolean }> | null = null;
    await importBackup(json, { setDayIntentions: (v) => { restored = v; } });
    expect(restored).toEqual({
      '2026-07-26': { text: 'Zuhören', done: false },
      '2026-07-27': { text: 'Ruhig bleiben', done: true },
    });
  });

  it('eigene Erinnerungen an Terminen kommen wieder, Unsinn nicht', async () => {
    const json = await exportToJsonString({ savedFilters: [], dayIntentions: {}, assistantMemory: '', terminErinnerungen: { a: 60, b: null, c: '1@18:00' }, haushaltKategorien: [] });
    let da: unknown = null;
    const lesen = (j: string) => importBackup(j, { setTerminErinnerungen: (v) => { da = v; } });
    await lesen(json);
    expect(da).toEqual({ a: 60, b: null, c: '1@18:00' });
    await lesen(JSON.stringify({ ...JSON.parse(json), terminErinnerungen: { a: 'bald', b: 5, c: -3 } }));
    expect(da).toEqual({ b: 5 });
  });

  it('Backups ohne Tages-Sätze (vor v1.33.0) liefern ein leeres Objekt, keinen Fehler', async () => {
    const json = await exportToJsonString(noPhotos);
    const stripped = JSON.parse(json);
    delete stripped.dayIntentions;
    let restored: Record<string, { text: string; done: boolean }> | null = null;
    await importBackup(JSON.stringify(stripped), { setDayIntentions: (v) => { restored = v; } });
    expect(restored).toEqual({});
  });

  it('Roundtrip: der Merkzettel des Assistenten wird gesichert', async () => {
    const json = await exportToJsonString({
      savedFilters: [],
      dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [],
      assistantMemory: 'Besorgungen kommen in die Liste Erledigungen.',
    });
    let restored: string | null = null;
    await importBackup(json, { setAssistantMemory: (v) => { restored = v; } });
    expect(restored).toBe('Besorgungen kommen in die Liste Erledigungen.');
  });

  it('alte Backups ohne deletedAt bleiben aktiv', async () => {
    await getTaskRepository().create(task({ id: 'alt' }));
    const json = await exportToJsonString(noPhotos);
    const stripped = JSON.parse(json);
    for (const t of stripped.tasks) delete t.deletedAt;
    await importBackup(JSON.stringify(stripped));
    const restored = (await getTaskRepository().getAll()).find((t) => t.id === 'alt');
    expect(restored?.deletedAt ?? null).toBeNull();
  });
});

describe('summarizeBundle / describeSummary — ehrlicher Bericht', () => {
  beforeEach(() => {
    __setListRepositoryForTests(new InMemoryListRepository());
    __setTaskRepositoryForTests(new InMemoryTaskRepository());
    __setPhotoRepositoryForTests(new InMemoryPhotoRepository());
    __setNoteRepositoryForTests(new InMemoryNoteRepository());
    __setFolderRepositoryForTests(new InMemoryFolderRepository());
    __setBuchungRepositoryForTests(new InMemoryBuchungRepository());
    __setChatRepositoryForTests(new InMemoryChatRepository());
    __setDocumentRepositoryForTests(new InMemoryDocumentRepository());
    __setJournalRepositoryForTests(new InMemoryJournalRepository());
    __setPersonRepositoryForTests(new InMemoryPersonRepository());
    __setEventPersonRepositoryForTests(new InMemoryEventPersonRepository());
  });

  it('zählt aktive Einträge und weist Dokumente ohne Inhalt aus', async () => {
    await getTaskRepository().create(task({ id: 'a' }));
    await getTaskRepository().create(task({ id: 'b', deletedAt: '2026-07-20T10:00:00.000Z' }));
    await getDocumentRepository().add({ id: 'd1', eventId: 'e1', name: 'Vertrag.pdf', uri: 'file:///x.pdf', addedAt: '2026-07-01T08:00:00.000Z' });
    const json = await exportToJsonString({
      savedFilters: [],
      dayIntentions: {}, terminErinnerungen: {}, haushaltKategorien: [],
      assistantMemory: '',
      // Reader vorhanden, liefert aber null → „zu groß/nicht lesbar".
      readDocumentBase64: async () => null,
    });
    const summary = summarizeBundle(JSON.parse(json) as BackupBundle);
    expect(summary.tasks).toBe(1); // Papierkorb zählt nicht mit
    expect(summary.documents).toBe(1);
    expect(summary.skippedDocuments).toEqual(['Vertrag.pdf']);
    const text = describeSummary(summary);
    expect(text).toContain('1 Aufgaben');
    expect(text).toContain('Vertrag.pdf');
    expect(text).toContain('größer als 10 MB');
  });

  it('ohne Lücken bleibt der Bericht ein einziger ruhiger Satz', () => {
    const text = describeSummary({ lists: 2, tasks: 5, notes: 1, folders: 0, buchungen: 0, chats: 0, people: 2, journal: 3, photos: 4, documents: 0, skippedDocuments: [] });
    expect(text).toBe('Gesichert: 5 Aufgaben, 2 Listen, 1 Notizen, 0 Chats, 2 Personen, 3 Betrachtungen, 4 Fotos, 0 Dokumente.');
  });

  it('nennt die Personen — ein Bericht, der sie verschweigt, ist nicht ehrlich', async () => {
    await getPersonRepository().create({ id: 'p1', name: 'Anna', note: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' });
    const json = await exportToJsonString(noPhotos, new Date('2026-07-03T12:00:00.000Z'));
    const summary = summarizeBundle(JSON.parse(json) as BackupBundle);
    expect(summary.people).toBe(1);
    expect(describeSummary(summary)).toContain('1 Personen');
  });
});
