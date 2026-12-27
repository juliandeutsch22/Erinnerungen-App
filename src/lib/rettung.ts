// rettung.ts — der letzte Satz vor dem Schließen des Tabs.
//
// IndexedDB arbeitet asynchron, und ein Browser wartet beim Schließen auf
// nichts: was der Autosave dann erst anstößt, geht verloren. localStorage
// schreibt sofort. Dort liegt der Entwurf, bis der nächste Start ihn nachträgt.
import { Platform } from 'react-native';

import { getJournalRepository, getNoteRepository } from '@/data/index';
import { newId } from '@/data/types';

const KEY = 'stoa.rettung';
type Entwurf = { art: 'notiz' | 'abend'; schluessel: string; text: string; at: string };

function lies(): Entwurf[] {
  if (Platform.OS !== 'web') return [];
  try {
    const roh: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(roh) ? (roh as Entwurf[]) : [];
  } catch {
    return [];
  }
}

/** Synchron vermerken. `schluessel` ist die Notiz-ID bzw. das Datum des Abends. */
export function rettungMerken(art: Entwurf['art'], schluessel: string, text: string): void {
  if (Platform.OS !== 'web') return;
  const rest = lies().filter((e) => e.art !== art || e.schluessel !== schluessel);
  try {
    localStorage.setItem(KEY, JSON.stringify([...rest, { art, schluessel, text, at: new Date().toISOString() }]));
  } catch {
    /* voll oder gesperrt — dann bleibt nur der normale Weg */
  }
}

export const rettungOffen = (): boolean => lies().length > 0;

/** Trägt nach, was fehlt. Ist der gespeicherte Stand gleich alt oder jünger,
 *  hat der normale Weg doch noch geklappt, und der Vermerk verfällt. */
export async function rettungEinloesen(): Promise<void> {
  const offen = lies();
  if (offen.length === 0) return;
  const notizen = await getNoteRepository().getAll();
  const abende = await getJournalRepository().getAll();
  for (const e of offen) {
    if (e.art === 'notiz') {
      const n = notizen.find((x) => x.id === e.schluessel);
      if (n && n.updatedAt < e.at) await getNoteRepository().update(n.id, { body: e.text, updatedAt: e.at });
    } else {
      const j = abende.find((x) => x.date === e.schluessel);
      if (j ? j.updatedAt < e.at : e.text.trim().length > 0) {
        await getJournalRepository().upsert({ id: newId(), date: e.schluessel, text: e.text, deletedAt: null, createdAt: e.at, updatedAt: e.at });
      }
    }
  }
  localStorage.removeItem(KEY);
}
