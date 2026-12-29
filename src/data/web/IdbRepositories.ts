// IdbRepositories.ts — die Repositories der Web-App über IndexedDB.
// Sortierung und Sonderfälle folgen den InMemory-Varianten Zeile für Zeile;
// `idbRepositories.test.ts` lässt beide gegeneinander laufen.
import { type BuchungRepository, nachEintrag } from '../BuchungRepository';
import type { ChatRepository } from '../ChatRepository';
import type { DocumentRepository, EventDocument } from '../DocumentRepository';
import type { EventPerson, EventPersonRepository } from '../EventPersonRepository';
import { type FolderRepository, nachPlatz } from '../FolderRepository';
import type { JournalEntry, JournalRepository } from '../JournalRepository';
import { DEFAULT_LIST_ID, defaultList, type ListRepository } from '../ListRepository';
import type { NoteRepository } from '../NoteRepository';
import type { PersonRepository } from '../PersonRepository';
import { type EventPhoto, makePhotos, type PhotoRepository } from '../PhotoRepository';
import type { TaskRepository } from '../TaskRepository';
import { type Buchung, type Chat, type ChatMessage, type List, type Note, type NoteFolder, type Person, type Task } from '../types';
import { aendere, alle, ersetze, flicke, loesche, schreibe } from './idb';

export class IdbListRepository implements ListRepository {
  async getAll(): Promise<List[]> {
    let lists = await alle<List>('lists');
    if (!lists.some((l) => l.id === DEFAULT_LIST_ID)) {
      // Standardliste anlegen — im selben Zug geprüft, damit zwei Tabs beim
      // ersten Start einander nichts überschreiben.
      await aendere<List>('lists', (da) =>
        da.some((l) => l.id === DEFAULT_LIST_ID) ? {} : { schreiben: [defaultList()] },
      );
      lists = await alle<List>('lists');
    }
    return lists.sort((a, b) => a.sort - b.sort);
  }
  create(list: List) {
    return schreibe('lists', [list]);
  }
  async update(id: string, patch: Partial<Omit<List, 'id'>>) {
    await flicke<List>('lists', id, patch);
  }
  async remove(id: string) {
    if (id !== DEFAULT_LIST_ID) await loesche('lists', id);
  }
  clearAll() {
    return ersetze('lists', [defaultList()]);
  }
}

export class IdbTaskRepository implements TaskRepository {
  async getAll(): Promise<Task[]> {
    return (await alle<Task>('tasks')).sort((a, b) => a.sort - b.sort);
  }
  create(task: Task) {
    return schreibe('tasks', [task]);
  }
  update(id: string, patch: Partial<Omit<Task, 'id'>>) {
    return flicke<Task>('tasks', id, patch);
  }
  remove(id: string) {
    return loesche('tasks', id);
  }
  removeByList(listId: string) {
    return aendere<Task>('tasks', (da) => ({ loeschen: da.filter((t) => t.listId === listId).map((t) => t.id) }));
  }
  clearAll() {
    return ersetze('tasks', []);
  }
}

export class IdbNoteRepository implements NoteRepository {
  async getAll(): Promise<Note[]> {
    return (await alle<Note>('notes')).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }
  create(note: Note) {
    return schreibe('notes', [note]);
  }
  update(id: string, patch: Partial<Omit<Note, 'id'>>) {
    return flicke<Note>('notes', id, patch);
  }
  remove(id: string) {
    return loesche('notes', id);
  }
  clearAll() {
    return ersetze('notes', []);
  }
}

export class IdbFolderRepository implements FolderRepository {
  async getAll(): Promise<NoteFolder[]> {
    return (await alle<NoteFolder>('folders')).sort(nachPlatz);
  }
  create(folder: NoteFolder) {
    return schreibe('folders', [folder]);
  }
  update(id: string, patch: Partial<Omit<NoteFolder, 'id'>>) {
    return flicke<NoteFolder>('folders', id, patch);
  }
  remove(id: string) {
    return loesche('folders', id);
  }
  clearAll() {
    return ersetze('folders', []);
  }
}

export class IdbBuchungRepository implements BuchungRepository {
  async getAll(): Promise<Buchung[]> {
    return (await alle<Buchung>('buchungen')).sort(nachEintrag);
  }
  create(buchung: Buchung) {
    return schreibe('buchungen', [buchung]);
  }
  update(id: string, patch: Partial<Omit<Buchung, 'id'>>) {
    return flicke<Buchung>('buchungen', id, patch);
  }
  remove(id: string) {
    return loesche('buchungen', id);
  }
  clearAll() {
    return ersetze('buchungen', []);
  }
}

const nachZeit = (a: ChatMessage, b: ChatMessage) => (a.createdAt < b.createdAt ? -1 : 1);

export class IdbChatRepository implements ChatRepository {
  async getAll(): Promise<Chat[]> {
    return (await alle<Chat>('chats')).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }
  create(chat: Chat) {
    return schreibe('chats', [chat]);
  }
  update(id: string, patch: Partial<Omit<Chat, 'id'>>) {
    return flicke<Chat>('chats', id, patch);
  }
  async remove(id: string) {
    await loesche('chats', id);
    await aendere<ChatMessage>('chatMessages', (da) => ({
      loeschen: da.filter((m) => m.chatId === id).map((m) => m.id),
    }));
  }
  async getMessages(chatId: string): Promise<ChatMessage[]> {
    return (await this.getAllMessages()).filter((m) => m.chatId === chatId);
  }
  async getAllMessages(): Promise<ChatMessage[]> {
    return (await alle<ChatMessage>('chatMessages')).sort(nachZeit);
  }
  addMessage(message: ChatMessage) {
    return schreibe('chatMessages', [message]);
  }
  async clearAll() {
    await ersetze('chats', []);
    await ersetze('chatMessages', []);
  }
}

export class IdbDocumentRepository implements DocumentRepository {
  async getAll(): Promise<EventDocument[]> {
    return (await alle<EventDocument>('documents')).sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1));
  }
  add(doc: EventDocument) {
    return schreibe('documents', [doc]);
  }
  remove(id: string) {
    return loesche('documents', id);
  }
  clearAll() {
    return ersetze('documents', []);
  }
  restore(docs: EventDocument[]) {
    return ersetze('documents', docs);
  }
}

export class IdbJournalRepository implements JournalRepository {
  async getAll(): Promise<JournalEntry[]> {
    return (await alle<JournalEntry>('journal')).sort((a, b) => (a.date < b.date ? 1 : -1));
  }
  upsert(entry: JournalEntry) {
    return aendere<JournalEntry>('journal', (da) => {
      const vorhanden = da.find((e) => e.date === entry.date);
      return {
        schreiben: [
          vorhanden
            ? { ...entry, id: vorhanden.id, createdAt: vorhanden.createdAt, deletedAt: null }
            : // Der Tag als Kennung: beginnen zwei Geräte denselben Abend, ist es ein Eintrag.
              { ...entry, id: `abend-${entry.date}`, deletedAt: null },
        ],
      };
    });
  }
  setDeletedAt(id: string, deletedAt: string | null) {
    return flicke<JournalEntry>('journal', id, { deletedAt });
  }
  remove(id: string) {
    return loesche('journal', id);
  }
  clearAll() {
    return ersetze('journal', []);
  }
}

export class IdbPersonRepository implements PersonRepository {
  async getAll(): Promise<Person[]> {
    return (await alle<Person>('people')).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  create(person: Person) {
    return schreibe('people', [person]);
  }
  update(id: string, patch: Partial<Omit<Person, 'id'>>) {
    return flicke<Person>('people', id, patch);
  }
  /** Das Lösen der Zuordnungen macht `useDeletePerson` — wie bei InMemory. */
  remove(id: string) {
    return loesche('people', id);
  }
  clearAll() {
    return ersetze('people', []);
  }
}

const entknuepfe = (passt: (l: EventPerson) => boolean) =>
  aendere<EventPerson>('eventPeople', (da) => ({ loeschen: da.filter(passt).map((l) => l.id) }));

export class IdbEventPersonRepository implements EventPersonRepository {
  async getAll(): Promise<EventPerson[]> {
    return (await alle<EventPerson>('eventPeople')).sort((a, b) => (a.addedAt < b.addedAt ? -1 : 1));
  }
  async link(eventId: string, personId: string): Promise<EventPerson | null> {
    const neu: EventPerson = { id: `${eventId}:${personId}`.slice(0, 300), eventId, personId, addedAt: new Date().toISOString() };
    let doppelt = false;
    await aendere<EventPerson>('eventPeople', (da) => {
      doppelt = da.some((l) => l.eventId === eventId && l.personId === personId);
      return doppelt ? {} : { schreiben: [neu] };
    });
    return doppelt ? null : neu;
  }
  unlink(eventId: string, personId: string) {
    return entknuepfe((l) => l.eventId === eventId && l.personId === personId);
  }
  removeForPerson(personId: string) {
    return entknuepfe((l) => l.personId === personId);
  }
  clearAll() {
    return ersetze('eventPeople', []);
  }
  restore(links: EventPerson[]) {
    return schreibe('eventPeople', links);
  }
}

export class IdbPhotoRepository implements PhotoRepository {
  async getForEvent(eventId: string): Promise<EventPhoto[]> {
    return (await alle<EventPhoto>('photos'))
      .filter((p) => p.eventId === eventId)
      .sort((a, b) => (a.addedAt < b.addedAt ? -1 : 1));
  }
  async getAll(): Promise<EventPhoto[]> {
    return (await alle<EventPhoto>('photos')).sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1));
  }
  async add(eventId: string, uris: string[]): Promise<EventPhoto[]> {
    const neu = makePhotos(eventId, uris);
    await schreibe('photos', neu);
    return neu;
  }
  remove(id: string) {
    return loesche('photos', id);
  }
  clearAll() {
    return ersetze('photos', []);
  }
  restore(photos: EventPhoto[]) {
    return schreibe('photos', photos);
  }
}
