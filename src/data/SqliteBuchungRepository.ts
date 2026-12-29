// SqliteBuchungRepository.ts — das Haushaltsbuch auf dem iPhone. Ein Eintrag ist eine
// Zeile JSON: gerechnet wird ohnehin in lib/haushalt.ts, nie in SQL.
import { type BuchungRepository, nachEintrag } from './BuchungRepository';
import { getDb } from './db';
import type { Buchung } from './types';

export class SqliteBuchungRepository implements BuchungRepository {
  async getAll(): Promise<Buchung[]> {
    const db = await getDb();
    return (await db.getAllAsync<{ daten: string }>('SELECT daten FROM buchungen')).map((r) => JSON.parse(r.daten) as Buchung).sort(nachEintrag);
  }

  async create(b: Buchung): Promise<void> {
    const db = await getDb();
    await db.runAsync('INSERT OR REPLACE INTO buchungen (id, daten) VALUES (?, ?)', [b.id, JSON.stringify(b)]);
  }

  async update(id: string, patch: Partial<Omit<Buchung, 'id'>>): Promise<void> {
    const da = (await this.getAll()).find((b) => b.id === id);
    if (da) await this.create({ ...da, ...patch, id });
  }

  async remove(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM buchungen WHERE id = ?', [id]);
  }

  async clearAll(): Promise<void> {
    const db = await getDb();
    await db.execAsync('DELETE FROM buchungen;');
  }
}
