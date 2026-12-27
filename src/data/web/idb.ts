// idb.ts — der Speicher der Web-App: IndexedDB im Browser.
//
// Bis v1.78 war der Web-Build eine reine Vorschau und hielt alles im
// Arbeitsspeicher — nach dem Neuladen war es weg. Seit Stoa auch unter
// einer eigenen Adresse läuft, ist das der echte Bestand.
//
// Bewusst OHNE Zwischenspeicher im Modul: jeder Zugriff ist eine eigene
// Transaktion. Sonst überschriebe ein zweiter offener Tab mit seinem alten
// Stand, was im ersten gerade entstanden ist.
const DB_NAME = 'stoa';
const DB_VERSION = 2; // 2: `backups`

export type Tabelle =
  | 'lists'
  | 'tasks'
  | 'notes'
  | 'chats'
  | 'chatMessages'
  | 'documents'
  | 'journal'
  | 'people'
  | 'eventPeople'
  | 'photos'
  | 'events'
  | 'dateien'
  | 'backups';

const TABELLEN: Tabelle[] = [
  'lists', 'tasks', 'notes', 'chats', 'chatMessages', 'documents',
  'journal', 'people', 'eventPeople', 'photos', 'events', 'dateien',
  'backups',
];

export const idbVerfuegbar = (): boolean => typeof indexedDB !== 'undefined';

let dbPromise: Promise<IDBDatabase> | null = null;

function oeffnen(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const t of TABELLEN) {
          if (!req.result.objectStoreNames.contains(t)) req.result.createObjectStore(t, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Ein anderer Tab bringt eine neuere Fassung mit: Platz machen, sonst
        // hinge er. Safari schließt Verbindungen zudem von sich aus, wenn die
        // App lange im Hintergrund lag — beide Male beim nächsten Zugriff neu.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    }).catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

// Andere offene Tabs erfahren von jeder Änderung. (Der eigene Tab hört sich
// selbst nicht — BroadcastChannel stellt nie an den Absender zu.)
let sender: BroadcastChannel | null = null;
function kanal(): BroadcastChannel | null {
  if (!sender && typeof document !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    sender = new BroadcastChannel('stoa');
  }
  return sender;
}

export function beiFremderAenderung(tun: () => void): () => void {
  const k = kanal();
  if (!k) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Gebündelt: ein Import schreibt hunderte Male hintereinander.
  const horchen = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tun, 120);
  };
  k.addEventListener('message', horchen);
  return () => {
    if (timer) clearTimeout(timer);
    k.removeEventListener('message', horchen);
  };
}

/** Ein geworfener Fehler bricht eine Transaktion NICHT von selbst ab — was
 *  davor schon angefordert war, würde trotzdem festgeschrieben. */
function abbrechenBeiFehler(t: IDBTransaction, reject: (e: unknown) => void, arbeit: () => void): void {
  try {
    arbeit();
  } catch (e) {
    reject(e);
    t.abort();
  }
}

/** Eine Transaktion auf EINER Tabelle. Fertig ist sie erst mit `oncomplete` —
 *  vorher ist nichts sicher geschrieben. */
async function tx<R>(
  tabelle: Tabelle,
  modus: IDBTransactionMode,
  arbeit: (s: IDBObjectStore, ergebnis: (r: R) => void) => void,
): Promise<R> {
  const db = await oeffnen();
  return new Promise<R>((resolve, reject) => {
    const t = db.transaction(tabelle, modus);
    let r: R;
    t.oncomplete = () => {
      if (modus === 'readwrite' && tabelle !== 'dateien' && tabelle !== 'backups') kanal()?.postMessage(1);
      resolve(r);
    };
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    abbrechenBeiFehler(t, reject, () =>
      arbeit(t.objectStore(tabelle), (x) => {
        r = x;
      }),
    );
  });
}

export function alle<T>(tabelle: Tabelle): Promise<T[]> {
  return tx<T[]>(tabelle, 'readonly', (s, fertig) => {
    const req = s.getAll();
    req.onsuccess = () => fertig(req.result as T[]);
  });
}

export function hole<T>(tabelle: Tabelle, id: string): Promise<T | null> {
  return tx<T | null>(tabelle, 'readonly', (s, fertig) => {
    const req = s.get(id);
    req.onsuccess = () => fertig((req.result as T | undefined) ?? null);
  });
}

/**
 * Lesen, ändern, schreiben — in EINER Transaktion. `plan` sieht den ganzen
 * Bestand und nennt, was zu schreiben und zu löschen ist.
 */
export function aendere<T extends { id: string }>(
  tabelle: Tabelle,
  plan: (bestand: T[]) => { schreiben?: T[]; loeschen?: string[] },
): Promise<void> {
  return tx<void>(tabelle, 'readwrite', (s) => {
    const req = s.getAll();
    req.onsuccess = () => {
      const { schreiben = [], loeschen = [] } = plan(req.result as T[]);
      for (const id of loeschen) s.delete(id);
      for (const w of schreiben) s.put(w);
    };
  });
}

export function schreibe<T extends { id: string }>(tabelle: Tabelle, werte: T[]): Promise<void> {
  return tx<void>(tabelle, 'readwrite', (s) => {
    for (const w of werte) s.put(w);
  });
}

/** Ändert einen vorhandenen Eintrag; gibt es ihn nicht (mehr), geschieht nichts. */
export function flicke<T extends { id: string }>(tabelle: Tabelle, id: string, patch: Partial<T>): Promise<void> {
  return tx<void>(tabelle, 'readwrite', (s) => {
    const req = s.get(id);
    req.onsuccess = () => {
      if (req.result) s.put({ ...(req.result as T), ...patch, id });
    };
  });
}

export function loesche(tabelle: Tabelle, id: string): Promise<void> {
  return tx<void>(tabelle, 'readwrite', (s) => {
    s.delete(id);
  });
}

/** Leert die Tabelle und legt in derselben Transaktion den neuen Stand hinein. */
export function ersetze<T extends { id: string }>(tabelle: Tabelle, werte: T[]): Promise<void> {
  return tx<void>(tabelle, 'readwrite', (s) => {
    s.clear();
    for (const w of werte) s.put(w);
  });
}

/**
 * Ersetzt mehrere Tabellen in EINER Transaktion: ganz oder gar nicht. Wird der
 * Tab mittendrin geschlossen oder der Speicher voll, steht der alte Bestand noch.
 */
export async function ersetzeZusammen(neu: Partial<Record<Tabelle, { id: string }[]>>): Promise<void> {
  const db = await oeffnen();
  const tabellen = Object.keys(neu) as Tabelle[];
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(tabellen, 'readwrite');
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    abbrechenBeiFehler(t, reject, () => {
      for (const name of tabellen) {
        const s = t.objectStore(name);
        s.clear();
        for (const w of neu[name] ?? []) s.put(w);
      }
    });
  });
  kanal()?.postMessage(1);
}
