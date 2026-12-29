// BuchungRepository.ts — Interface + In-Memory-Variante (Tests) für das Haushaltsbuch.
import type { Buchung } from './types';

export interface BuchungRepository {
  getAll(): Promise<Buchung[]>;
  create(buchung: Buchung): Promise<void>;
  update(id: string, patch: Partial<Omit<Buchung, 'id'>>): Promise<void>;
  remove(id: string): Promise<void>;
  clearAll(): Promise<void>;
}

/** Zuletzt Eingetragenes zuerst — auf jedem Gerät gleich. */
export const nachEintrag = (a: Buchung, b: Buchung) => (a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.id < b.id ? 1 : -1);

export class InMemoryBuchungRepository implements BuchungRepository {
  private alle = new Map<string, Buchung>();

  async getAll(): Promise<Buchung[]> {
    return [...this.alle.values()].sort(nachEintrag);
  }
  async create(b: Buchung): Promise<void> {
    this.alle.set(b.id, { ...b });
  }
  async update(id: string, patch: Partial<Omit<Buchung, 'id'>>): Promise<void> {
    const da = this.alle.get(id);
    if (da) this.alle.set(id, { ...da, ...patch });
  }
  async remove(id: string): Promise<void> {
    this.alle.delete(id);
  }
  async clearAll(): Promise<void> {
    this.alle.clear();
  }
}
