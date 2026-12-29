// idb.ts — die Arbeitskopie der Web-App: IndexedDB im Browser.
//
// Der Bestand gehört dem Konto und liegt bei Firebase. Hier steht die Kopie,
// mit der die App arbeitet: sie ist sofort da und trägt auch ohne Netz. Jede
// Änderung wird in DERSELBEN Transaktion im Ausgangskorb vermerkt — so kann
// zwischen „gespeichert" und „zu übertragen" nichts verloren gehen. Übertragen
// und abgeholt wird in abgleich.ts.
//
// Bewusst OHNE Zwischenspeicher im Modul: jeder Zugriff ist eine eigene
// Transaktion. Sonst überschriebe ein zweiter offener Tab mit seinem alten
// Stand, was im ersten gerade entstanden ist.
import { newId } from '../types';
import { gleich } from './zusammenfuehren';

/** Bis v1.80 lag der Bestand unter diesem Namen und nur im Browser. */
export const ALTBESTAND = 'stoa';
const DB_VERSION = 8; // 2: `backups`, 3: Abgleich mit dem Konto, 4: `icloud`, 5: `google`, 6: `googleKonto`, 7: `folders`, 8: `buchungen`

/** Was abgeglichen wird. Die Namen stehen auch in functions/src/bestand.ts. */
export const ABLAGEN = [
  'lists', 'tasks', 'notes', 'chats', 'chatMessages', 'documents', 'journal',
  'people', 'eventPeople', 'photos', 'events', 'einstellungen', 'schlummer', 'folders', 'buchungen',
] as const;
export type Ablage = (typeof ABLAGEN)[number];
/** `dateien` sind Blobs und gehen einen eigenen Weg. `icloud`, `googleKonto`
 *  und `google` sind Kopien fremder Kalender (fremde.web.ts); der Rest bleibt hier. */
export type Tabelle = Ablage | 'dateien' | 'backups' | 'ausgang' | 'meta' | 'icloud' | 'google' | 'googleKonto';
const TABELLEN: Tabelle[] = [...ABLAGEN, 'dateien', 'backups', 'ausgang', 'meta', 'icloud', 'google', 'googleKonto'];

const istAblage = (t: Tabelle): t is Ablage => (ABLAGEN as readonly string[]).includes(t);

export type Zeile = { id: string } & Record<string, unknown>;

/** Ein Vermerk im Ausgangskorb: was sich an EINEM Eintrag geändert hat. */
export type Vermerk = {
  id: string; // `<ablage>/<zid>`
  ablage: Ablage | 'dateien';
  zid: string;
  felder: Record<string, unknown>;
  weg: string[];
  /** Wert vor der ersten offenen Änderung — daran erkennt der Abgleich, ob ein
   *  anderes Gerät dasselbe Feld inzwischen auch geändert hat. */
  basis: Record<string, unknown>;
  /** Zuletzt abgeschickter Stand, solange die Bestätigung aussteht. */
  gesendet?: Record<string, unknown>;
  neu?: boolean;
  geloescht?: boolean;
  /** Vom Server endgültig abgelehnt; ruht, bis sich der Eintrag wieder ändert. */
  abgelehnt?: boolean;
  /** Wechselt mit jeder Änderung: hat sich während des Sendens etwas getan? */
  nr: string;
};

export const idbVerfuegbar = (): boolean => typeof indexedDB !== 'undefined';

let dbPromise: Promise<IDBDatabase> | null = null;
let konto: string | null = null;
const dbName = () => (konto ? `${ALTBESTAND}-${konto}` : ALTBESTAND);

/** Jedes Konto hat seine eigene Datenbank. Ohne Konto wird nichts vermerkt. */
export async function setzeKonto(id: string | null): Promise<void> {
  if (id === konto) return;
  await schliessen();
  sender?.close();
  sender = null;
  konto = id;
}

async function schliessen(): Promise<void> {
  const offen = dbPromise;
  dbPromise = null;
  (await offen?.catch(() => null))?.close();
}

export const datenbankLoeschen = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    // Ein anderer Tab hält sie noch; gelöscht wird, sobald er loslässt.
    req.onblocked = () => resolve();
  });

/** Beim Abmelden: die Kopie dieses Kontos verlässt den Browser. */
export async function kontoVergessen(): Promise<void> {
  const name = dbName();
  await setzeKonto(null);
  await datenbankLoeschen(name);
}

function oeffnen(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName(), DB_VERSION);
      req.onupgradeneeded = (e) => {
        const neu = TABELLEN.filter((t) => !req.result.objectStoreNames.contains(t));
        for (const t of neu) req.result.createObjectStore(t, { keyPath: 'id' });
        // Was ein anderes Gerät in eine neue Ablage schrieb, hat die vorige Fassung
        // übersprungen und ihren Stand trotzdem weitergezählt: einmal alles neu lesen.
        if (e.oldVersion === 0 || !neu.some(istAblage)) return;
        const meta = req.transaction!.objectStore('meta');
        const stand = meta.get('stand');
        stand.onsuccess = () => {
          if (stand.result) meta.put({ ...stand.result, stand: 0 });
        };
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
    sender = new BroadcastChannel(dbName());
  }
  return sender;
}

const vomServer = new Set<() => void>();
/** Der Abgleich hat etwas geholt: für die Bildschirme so fremd wie ein Tab. */
export function meldeFremdes(): void {
  kanal()?.postMessage(1);
  for (const f of vomServer) f();
}

const beimVermerk = new Set<() => void>();
export function beiVermerk(tun: () => void): () => void {
  beimVermerk.add(tun);
  return () => void beimVermerk.delete(tun);
}

export function beiFremderAenderung(tun: () => void): () => void {
  const k = kanal();
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Gebündelt: ein Import schreibt hunderte Male hintereinander.
  const horchen = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tun, 120);
  };
  k?.addEventListener('message', horchen);
  vomServer.add(horchen);
  return () => {
    if (timer) clearTimeout(timer);
    k?.removeEventListener('message', horchen);
    vomServer.delete(horchen);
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

/**
 * EINE Transaktion über die genannten Tabellen. Fertig ist sie erst mit
 * `oncomplete` — vorher ist nichts sicher geschrieben. `sicher` umhüllt jeden
 * Rückruf darin: ein Fehler bricht dann alles ab, statt halb stehen zu bleiben.
 */
export async function transaktion<R>(
  tabellen: Tabelle[],
  modus: IDBTransactionMode,
  arbeit: (s: (t: Tabelle) => IDBObjectStore, ergebnis: (r: R) => void, sicher: (f: () => void) => () => void) => void,
): Promise<R> {
  const db = await oeffnen();
  return new Promise<R>((resolve, reject) => {
    const t = db.transaction(tabellen, modus);
    let r: R;
    t.oncomplete = () => resolve(r);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    const sicher = (f: () => void) => () => abbrechenBeiFehler(t, reject, f);
    sicher(() => arbeit((n) => t.objectStore(n), (x) => { r = x; }, sicher))();
  });
}

/** Hält fest, worin sich `neu` von `alt` unterscheidet (null = gibt es nicht). */
function vermerke(ausgang: IDBObjectStore, ablage: Vermerk['ablage'], zid: string, alt: Zeile | null, neu: Zeile | null, sicher: (f: () => void) => () => void): void {
  const felder: Record<string, unknown> = {};
  const basis: Record<string, unknown> = {};
  const weg: string[] = [];
  if (neu) {
    for (const [k, wert] of Object.entries(neu)) {
      if (k === 'id' || wert === undefined || (alt && gleich(alt[k], wert))) continue;
      felder[k] = wert;
      if (alt) basis[k] = alt[k];
    }
    for (const k of Object.keys(alt ?? {})) if (alt?.[k] !== undefined && neu[k] === undefined) weg.push(k);
    if (alt && Object.keys(felder).length === 0 && weg.length === 0) return;
  } else if (!alt) return;

  const id = `${ablage}/${zid}`;
  const req = ausgang.get(id);
  req.onsuccess = sicher(() => {
    const da = req.result as Vermerk | undefined;
    const rumpf = { id, ablage, zid, nr: newId(), gesendet: da?.gesendet };
    if (!neu) ausgang.put({ ...rumpf, felder: {}, weg: [], basis: {}, geloescht: true } satisfies Vermerk);
    else {
      const wiederDa = Object.keys(felder);
      ausgang.put({
        ...rumpf,
        felder: Object.fromEntries(Object.entries({ ...da?.felder, ...felder }).filter(([k]) => !weg.includes(k))),
        weg: [...new Set([...(da?.weg ?? []), ...weg])].filter((k) => !wiederDa.includes(k)),
        basis: { ...basis, ...da?.basis },
        neu: !alt || da?.neu || undefined,
      } satisfies Vermerk);
    }
  });
}

type Plan<T> = { schreiben?: T[]; loeschen?: string[] };

/** Alles Schreiben läuft hier durch. `lesen` holt, was der Plan sehen muss. */
async function schreibTx<T extends { id: string }>(
  tabellen: Tabelle[],
  lesen: (s: IDBObjectStore, t: Tabelle) => IDBRequest<T[]>,
  plan: (bestand: T[], t: Tabelle) => Plan<T>,
): Promise<void> {
  const mitVermerk = konto !== null;
  await transaktion<void>([...tabellen, 'ausgang'], 'readwrite', (s, _, sicher) => {
    for (const t of tabellen) {
      const req = lesen(s(t), t);
      req.onsuccess = sicher(() => {
        const alt = new Map(req.result.map((x) => [x.id, x]));
        const { schreiben = [], loeschen = [] } = plan(req.result, t);
        const bleibt = new Set(schreiben.map((w) => w.id));
        const merken = (id: string, neu: T | null) => {
          if (mitVermerk && istAblage(t)) vermerke(s('ausgang'), t, id, (alt.get(id) as Zeile | undefined) ?? null, neu as Zeile | null, sicher);
        };
        for (const id of loeschen) {
          s(t).delete(id);
          if (!bleibt.has(id)) merken(id, null);
        }
        for (const w of schreiben) {
          s(t).put(w);
          merken(w.id, w);
        }
      });
    }
  });
  if (tabellen.some(istAblage)) {
    kanal()?.postMessage(1);
    if (mitVermerk) for (const f of beimVermerk) f();
  }
}

export function alle<T>(tabelle: Tabelle): Promise<T[]> {
  return transaktion<T[]>([tabelle], 'readonly', (s, fertig) => {
    const req = s(tabelle).getAll();
    req.onsuccess = () => fertig(req.result as T[]);
  });
}

export function hole<T>(tabelle: Tabelle, id: string): Promise<T | null> {
  return transaktion<T | null>([tabelle], 'readonly', (s, fertig) => {
    const req = s(tabelle).get(id);
    req.onsuccess = () => fertig((req.result as T | undefined) ?? null);
  });
}

/**
 * Lesen, ändern, schreiben — in EINER Transaktion. `plan` sieht den ganzen
 * Bestand und nennt, was zu schreiben und zu löschen ist.
 */
export function aendere<T extends { id: string }>(tabelle: Tabelle, plan: (bestand: T[]) => Plan<T>): Promise<void> {
  return schreibTx<T>([tabelle], (s) => s.getAll() as IDBRequest<T[]>, plan);
}

export async function schreibe<T extends { id: string }>(tabelle: Tabelle, werte: T[]): Promise<void> {
  if (werte.length === 0) return;
  // Für einen einzelnen Eintrag nicht die ganze Tabelle lesen.
  const nur = werte.length === 1 ? werte[0].id : undefined;
  await schreibTx<T>([tabelle], (s) => s.getAll(nur) as IDBRequest<T[]>, () => ({ schreiben: werte }));
}

/** Ändert einen vorhandenen Eintrag; gibt es ihn nicht (mehr), geschieht nichts. */
export function flicke<T extends { id: string }>(tabelle: Tabelle, id: string, patch: Partial<T>): Promise<void> {
  return schreibTx<T>([tabelle], (s) => s.getAll(id) as IDBRequest<T[]>, ([da]) => (da ? { schreiben: [{ ...da, ...patch, id }] } : {}));
}

export function loesche(tabelle: Tabelle, id: string): Promise<void> {
  return schreibTx([tabelle], (s) => s.getAll(id) as IDBRequest<{ id: string }[]>, () => ({ loeschen: [id] }));
}

/** Leert die Tabelle und legt in derselben Transaktion den neuen Stand hinein. */
export function ersetze<T extends { id: string }>(tabelle: Tabelle, werte: T[]): Promise<void> {
  return ersetzeZusammen({ [tabelle]: werte });
}

/**
 * Ersetzt mehrere Tabellen in EINER Transaktion: ganz oder gar nicht. Wird der
 * Tab mittendrin geschlossen oder der Speicher voll, steht der alte Bestand noch.
 */
export function ersetzeZusammen(neu: Partial<Record<Tabelle, { id: string }[]>>): Promise<void> {
  return schreibTx(
    Object.keys(neu) as Tabelle[],
    (s) => s.getAll() as IDBRequest<{ id: string }[]>,
    (da, t) => ({ loeschen: da.map((x) => x.id), schreiben: neu[t] ?? [] }),
  );
}

/** Eine Datei ablegen (`blob`) oder entfernen (null) — samt Vermerk. */
export async function dateiSchreiben(id: string, blob: Blob | null): Promise<void> {
  const mitVermerk = konto !== null;
  await transaktion<void>(['dateien', 'ausgang'], 'readwrite', (s, _, sicher) => {
    if (blob) s('dateien').put({ id, blob });
    else s('dateien').delete(id);
    if (mitVermerk) vermerke(s('ausgang'), 'dateien', id, blob ? null : { id }, blob ? { id } : null, sicher);
  });
  if (mitVermerk) for (const f of beimVermerk) f();
}

/** Nur in die Kopie — für das, was ohnehin schon beim Server liegt. */
export const nurHier = (tabelle: 'dateien' | 'backups' | 'meta', wert: { id: string }): Promise<void> =>
  transaktion<void>([tabelle], 'readwrite', (s) => {
    s(tabelle).put(wert);
  });
