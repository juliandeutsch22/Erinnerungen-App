// altbestand.ts — bis v1.80 lag alles nur in diesem Browser. Beim ersten
// Anmelden zieht es ins Konto um.
import { abendeOhneDoppelte } from './abende';
import { ABLAGEN, ALTBESTAND, alle, datenbankLoeschen, dateiSchreiben, schreibe } from './idb';

function lesen(): Promise<Map<string, { id: string }[]>> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(ALTBESTAND);
    // Gab es keinen, legt das Öffnen einen leeren an; der fliegt unten mit weg.
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const namen = [...db.objectStoreNames].filter((n) => n === 'dateien' || (ABLAGEN as readonly string[]).includes(n));
      const out = new Map<string, { id: string }[]>();
      if (namen.length === 0) {
        db.close();
        resolve(out);
        return;
      }
      const t = db.transaction(namen, 'readonly');
      for (const n of namen) {
        const r = t.objectStore(n).getAll();
        r.onsuccess = () => out.set(n, r.result as { id: string }[]);
      }
      t.oncomplete = () => {
        db.close();
        resolve(out);
      };
      t.onabort = () => reject(t.error);
    };
  });
}

/** Liefert, wie viele Einträge dazugekommen sind. Was das Konto schon hat,
 *  bleibt unberührt. Der alte Bestand geht erst, wenn alles kopiert ist. */
export async function altbestandUebernehmen(): Promise<number> {
  const alt = await lesen();
  let n = 0;
  for (const { id, blob } of (alt.get('dateien') ?? []) as { id: string; blob: Blob }[]) await dateiSchreiben(id, blob);
  for (const ablage of ABLAGEN) {
    const da = await alle<{ id: string }>(ablage);
    const kennt = new Set(da.map((x) => x.id));
    const neu = (alt.get(ablage) ?? []).filter((x) => !kennt.has(x.id));
    // Die leere Standardliste legt jeder Browser von selbst an.
    n += neu.filter((x) => x.id !== 'default').length;
    await schreibe(ablage, neu);
  }
  await abendeOhneDoppelte();
  await datenbankLoeschen(ALTBESTAND);
  return n;
}
