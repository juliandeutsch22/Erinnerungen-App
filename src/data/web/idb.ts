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
const DB_VERSION = 1;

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
  | 'dateien';

const TABELLEN: Tabelle[] = [
  'lists', 'tasks', 'notes', 'chats', 'chatMessages', 'documents',
  'journal', 'people', 'eventPeople', 'photos', 'events', 'dateien',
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
    t.oncomplete = () => resolve(r);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    arbeit(t.objectStore(tabelle), (x) => {
      r = x;
    });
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
