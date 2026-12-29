// SqliteFolderRepository.ts — expo-sqlite-Persistenz der Notiz-Ordner (nativ).
import { getDb } from './db';
import { type FolderRepository, nachPlatz } from './FolderRepository';
import type { NoteFolder, OrdnerRegeln } from './types';

type FolderRow = { id: string; name: string; parent_id: string | null; smart: string | null; sort: number; created_at: string };

const toFolder = (r: FolderRow): NoteFolder => ({
  id: r.id,
  name: r.name,
  parentId: r.parent_id,
  smart: r.smart ? (JSON.parse(r.smart) as OrdnerRegeln) : null,
  sort: r.sort,
  createdAt: r.created_at,
});

export class SqliteFolderRepository implements FolderRepository {
  async getAll(): Promise<NoteFolder[]> {
    const db = await getDb();
    return (await db.getAllAsync<FolderRow>('SELECT * FROM note_folders')).map(toFolder).sort(nachPlatz);
  }

  async create(f: NoteFolder): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR REPLACE INTO note_folders (id, name, parent_id, smart, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      f.id, f.name, f.parentId, f.smart ? JSON.stringify(f.smart) : null, f.sort, f.createdAt,
    ]);
  }

  async update(id: string, patch: Partial<Omit<NoteFolder, 'id'>>): Promise<void> {
    const da = (await this.getAll()).find((f) => f.id === id);
    if (da) await this.create({ ...da, ...patch, id });
  }

  async remove(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM note_folders WHERE id = ?', [id]);
  }

  async clearAll(): Promise<void> {
    const db = await getDb();
    await db.execAsync('DELETE FROM note_folders;');
  }
}
