// data/index.ts — Repository-Factory. Wählt Persistenz nach Plattform:
// nativ → expo-sqlite (offline-first), Web → IndexedDB (die Web-App; ohne
// IndexedDB bleibt der Bestand nur im Arbeitsspeicher).
import { Platform } from 'react-native';

import { type BuchungRepository, InMemoryBuchungRepository } from './BuchungRepository';
import { ChatRepository, InMemoryChatRepository } from './ChatRepository';
import { DocumentRepository, InMemoryDocumentRepository } from './DocumentRepository';
import { type FolderRepository, InMemoryFolderRepository } from './FolderRepository';
import { InMemoryJournalRepository, JournalRepository } from './JournalRepository';
import { InMemoryListRepository, ListRepository } from './ListRepository';
import { InMemoryNoteRepository, NoteRepository } from './NoteRepository';
import { EventPersonRepository, InMemoryEventPersonRepository } from './EventPersonRepository';
import { InMemoryPersonRepository, PersonRepository } from './PersonRepository';
import { InMemoryPhotoRepository, PhotoRepository } from './PhotoRepository';
import { InMemoryTaskRepository, TaskRepository } from './TaskRepository';
import { idbVerfuegbar } from './web/idb';
import * as web from './web/IdbRepositories';

let listSingleton: ListRepository | null = null;
let taskSingleton: TaskRepository | null = null;
let photoSingleton: PhotoRepository | null = null;
let noteSingleton: NoteRepository | null = null;
let folderSingleton: FolderRepository | null = null;
let buchungSingleton: BuchungRepository | null = null;
let chatSingleton: ChatRepository | null = null;
let documentSingleton: DocumentRepository | null = null;
let journalSingleton: JournalRepository | null = null;
let personSingleton: PersonRepository | null = null;
let eventPersonSingleton: EventPersonRepository | null = null;

export function getListRepository(): ListRepository {
  if (listSingleton) return listSingleton;
  if (Platform.OS === 'web') {
    listSingleton = idbVerfuegbar() ? new web.IdbListRepository() : new InMemoryListRepository();
  } else {
    // Lazy require, damit der Web-Bundle expo-sqlite nicht zieht.
    const { SqliteListRepository } = require('./SqliteListRepository') as typeof import('./SqliteListRepository');
    listSingleton = new SqliteListRepository();
  }
  return listSingleton;
}

export function getTaskRepository(): TaskRepository {
  if (taskSingleton) return taskSingleton;
  if (Platform.OS === 'web') {
    taskSingleton = idbVerfuegbar() ? new web.IdbTaskRepository() : new InMemoryTaskRepository();
  } else {
    const { SqliteTaskRepository } = require('./SqliteTaskRepository') as typeof import('./SqliteTaskRepository');
    taskSingleton = new SqliteTaskRepository();
  }
  return taskSingleton;
}

export function getPhotoRepository(): PhotoRepository {
  if (photoSingleton) return photoSingleton;
  if (Platform.OS === 'web') {
    photoSingleton = idbVerfuegbar() ? new web.IdbPhotoRepository() : new InMemoryPhotoRepository();
  } else {
    const { SqlitePhotoRepository } = require('./SqlitePhotoRepository') as typeof import('./SqlitePhotoRepository');
    photoSingleton = new SqlitePhotoRepository();
  }
  return photoSingleton;
}

export function getNoteRepository(): NoteRepository {
  if (noteSingleton) return noteSingleton;
  if (Platform.OS === 'web') {
    noteSingleton = idbVerfuegbar() ? new web.IdbNoteRepository() : new InMemoryNoteRepository();
  } else {
    const { SqliteNoteRepository } = require('./SqliteNoteRepository') as typeof import('./SqliteNoteRepository');
    noteSingleton = new SqliteNoteRepository();
  }
  return noteSingleton;
}

export function getFolderRepository(): FolderRepository {
  if (folderSingleton) return folderSingleton;
  if (Platform.OS === 'web') {
    folderSingleton = idbVerfuegbar() ? new web.IdbFolderRepository() : new InMemoryFolderRepository();
  } else {
    const { SqliteFolderRepository } = require('./SqliteFolderRepository') as typeof import('./SqliteFolderRepository');
    folderSingleton = new SqliteFolderRepository();
  }
  return folderSingleton;
}

export function getBuchungRepository(): BuchungRepository {
  if (buchungSingleton) return buchungSingleton;
  if (Platform.OS === 'web') {
    buchungSingleton = idbVerfuegbar() ? new web.IdbBuchungRepository() : new InMemoryBuchungRepository();
  } else {
    const { SqliteBuchungRepository } = require('./SqliteBuchungRepository') as typeof import('./SqliteBuchungRepository');
    buchungSingleton = new SqliteBuchungRepository();
  }
  return buchungSingleton;
}

export function getChatRepository(): ChatRepository {
  if (chatSingleton) return chatSingleton;
  if (Platform.OS === 'web') {
    chatSingleton = idbVerfuegbar() ? new web.IdbChatRepository() : new InMemoryChatRepository();
  } else {
    const { SqliteChatRepository } = require('./SqliteChatRepository') as typeof import('./SqliteChatRepository');
    chatSingleton = new SqliteChatRepository();
  }
  return chatSingleton;
}

export function getDocumentRepository(): DocumentRepository {
  if (documentSingleton) return documentSingleton;
  if (Platform.OS === 'web') {
    documentSingleton = idbVerfuegbar() ? new web.IdbDocumentRepository() : new InMemoryDocumentRepository();
  } else {
    const { SqliteDocumentRepository } = require('./SqliteDocumentRepository') as typeof import('./SqliteDocumentRepository');
    documentSingleton = new SqliteDocumentRepository();
  }
  return documentSingleton;
}

export function getJournalRepository(): JournalRepository {
  if (journalSingleton) return journalSingleton;
  if (Platform.OS === 'web') {
    journalSingleton = idbVerfuegbar() ? new web.IdbJournalRepository() : new InMemoryJournalRepository();
  } else {
    const { SqliteJournalRepository } = require('./SqliteJournalRepository') as typeof import('./SqliteJournalRepository');
    journalSingleton = new SqliteJournalRepository();
  }
  return journalSingleton;
}

export function getPersonRepository(): PersonRepository {
  if (personSingleton) return personSingleton;
  if (Platform.OS === 'web') {
    personSingleton = idbVerfuegbar() ? new web.IdbPersonRepository() : new InMemoryPersonRepository();
  } else {
    const { SqlitePersonRepository } = require('./SqlitePersonRepository') as typeof import('./SqlitePersonRepository');
    personSingleton = new SqlitePersonRepository();
  }
  return personSingleton;
}

export function getEventPersonRepository(): EventPersonRepository {
  if (eventPersonSingleton) return eventPersonSingleton;
  if (Platform.OS === 'web') {
    eventPersonSingleton = idbVerfuegbar() ? new web.IdbEventPersonRepository() : new InMemoryEventPersonRepository();
  } else {
    const { SqliteEventPersonRepository } = require('./SqliteEventPersonRepository') as typeof import('./SqliteEventPersonRepository');
    eventPersonSingleton = new SqliteEventPersonRepository();
  }
  return eventPersonSingleton;
}

/** Nur für Tests: erlaubt das Einsetzen eigener Repository-Instanzen. */
export function __setListRepositoryForTests(repo: ListRepository | null) {
  listSingleton = repo;
}
export function __setTaskRepositoryForTests(repo: TaskRepository | null) {
  taskSingleton = repo;
}
export function __setPhotoRepositoryForTests(repo: PhotoRepository | null) {
  photoSingleton = repo;
}
export function __setNoteRepositoryForTests(repo: NoteRepository | null) {
  noteSingleton = repo;
}
export function __setFolderRepositoryForTests(repo: FolderRepository | null) {
  folderSingleton = repo;
}
export function __setBuchungRepositoryForTests(repo: BuchungRepository | null) {
  buchungSingleton = repo;
}
export function __setChatRepositoryForTests(repo: ChatRepository | null) {
  chatSingleton = repo;
}
export function __setDocumentRepositoryForTests(repo: DocumentRepository | null) {
  documentSingleton = repo;
}
export function __setJournalRepositoryForTests(repo: JournalRepository | null) {
  journalSingleton = repo;
}
export function __setPersonRepositoryForTests(repo: PersonRepository | null) {
  personSingleton = repo;
}
export function __setEventPersonRepositoryForTests(repo: EventPersonRepository | null) {
  eventPersonSingleton = repo;
}

export type { ListRepository } from './ListRepository';
export type { TaskRepository } from './TaskRepository';
export type { PhotoRepository } from './PhotoRepository';
export type { NoteRepository } from './NoteRepository';
export type { FolderRepository } from './FolderRepository';
export type { BuchungRepository } from './BuchungRepository';
export type { ChatRepository } from './ChatRepository';
export type { DocumentRepository } from './DocumentRepository';
export type { JournalRepository } from './JournalRepository';
export type { PersonRepository } from './PersonRepository';
export type { EventPersonRepository } from './EventPersonRepository';
