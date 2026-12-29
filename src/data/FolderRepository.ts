// FolderRepository.ts — Interface + In-Memory-Variante (Tests) für die Ordner der
// Notizen. Was in einem Ordner liegt, steht an der Notiz (`folderId`).
import type { NoteFolder } from './types';

export interface FolderRepository {
  getAll(): Promise<NoteFolder[]>;
  create(folder: NoteFolder): Promise<void>;
  update(id: string, patch: Partial<Omit<NoteFolder, 'id'>>): Promise<void>;
  remove(id: string): Promise<void>;
  clearAll(): Promise<void>;
}

/** Nach Platz, bei gleichem Platz nach Namen — auf jedem Gerät gleich. */
export const nachPlatz = (a: NoteFolder, b: NoteFolder) => a.sort - b.sort || a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1);

export class InMemoryFolderRepository implements FolderRepository {
  private folders = new Map<string, NoteFolder>();

  async getAll(): Promise<NoteFolder[]> {
    return [...this.folders.values()].sort(nachPlatz);
  }
  async create(folder: NoteFolder): Promise<void> {
    this.folders.set(folder.id, { ...folder });
  }
  async update(id: string, patch: Partial<Omit<NoteFolder, 'id'>>): Promise<void> {
    const da = this.folders.get(id);
    if (da) this.folders.set(id, { ...da, ...patch });
  }
  async remove(id: string): Promise<void> {
    this.folders.delete(id);
  }
  async clearAll(): Promise<void> {
    this.folders.clear();
  }
}
