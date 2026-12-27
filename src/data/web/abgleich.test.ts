// Zwei Geräte, ein Konto: der Abgleich gegen einen nachgebauten Server, der
// sich verhält wie `aendern` in der Migration (gegen die echte Datenbank prüft
// scripts/supabase-pruefen.mjs).
import 'fake-indexeddb/auto';

import type { JournalEntry } from '../JournalRepository';
import { newId, type Note, type Task } from '../types';
import { bereinigt, dateiVomServer, kopieVollstaendig, runde, useAbgleich } from './abgleich';
import { altbestandUebernehmen } from './altbestand';
import { alle, dateiSchreiben, ersetzeZusammen, flicke, loesche, schreibe, setzeKonto, type Vermerk } from './idb';
import { IdbEventPersonRepository, IdbJournalRepository, IdbListRepository } from './IdbRepositories';
import { type Aenderung, type Server, ServerFehler, type ServerZeile } from './serverTyp';
import { beideTexte } from './zusammenfuehren';

class Nachbau implements Server {
  zeilen = new Map<string, ServerZeile>();
  dateien = new Map<string, Blob>();
  stand = 0;
  pakete: number[] = [];
  /** Einmaliger Zwischenfall vor bzw. nach dem Schreiben. */
  davor: (() => void) | null = null;
  danach: (() => void) | null = null;

  async senden(liste: Aenderung[]) {
    const einmal = (f: 'davor' | 'danach') => {
      const tun = this[f];
      this[f] = null;
      tun?.();
    };
    einmal('davor');
    if (liste.some((a) => a.felder?.faul)) throw new ServerFehler('abgelehnt', 'faul');
    this.pakete.push(liste.length);
    for (const a of structuredClone(liste)) {
      const k = `${a.ablage}/${a.id}`;
      const da = this.zeilen.get(k);
      this.stand += 1;
      const rumpf = { ablage: a.ablage, id: a.id, stand: this.stand };
      if (a.geloescht) this.zeilen.set(k, { ...rumpf, daten: {}, geloescht: true });
      else if (a.neu || (da && !da.geloescht)) {
        const daten: Record<string, unknown> = da && !da.geloescht ? { ...da.daten } : {};
        for (const w of a.weg ?? []) delete daten[w];
        this.zeilen.set(k, { ...rumpf, daten: { ...daten, ...a.felder }, geloescht: false });
      }
    }
    einmal('danach');
  }
  async holen(ab: number, limit: number) {
    return structuredClone([...this.zeilen.values()].filter((z) => z.stand > ab).sort((a, b) => a.stand - b.stand).slice(0, limit));
  }
  async dateiHochladen(n: string, b: Blob) {
    this.dateien.set(n, b);
  }
  async dateiHolen(n: string) {
    return this.dateien.get(n) ?? null;
  }
  async dateienLoeschen(ns: string[]) {
    for (const n of ns) this.dateien.delete(n);
  }
  async dateienAuflisten() {
    return [];
  }
}

const z = '2026-01-01T00:00:00.000Z';
const aufgabe = (o: Partial<Task> = {}) => ({ id: 'a', listId: 'default', title: 'Milch', note: null, dueDate: null, tags: [], sort: 0, createdAt: z, ...o }) as Task;
const notiz = (body: string) => ({ id: 'n', body, pinned: false, updatedAt: z, createdAt: z }) as Note;
const netzWeg = () => {
  throw new ServerFehler('netz', 'weg');
};

let server: Nachbau;
let A: string;
let B: string;
const an = (geraet: string) => setzeKonto(geraet);
const gleiche = async (geraet: string) => {
  await an(geraet);
  await runde(server);
};
const lies = async <T>(geraet: string, t: Parameters<typeof alle>[0]) => {
  await an(geraet);
  return alle<T>(t);
};

beforeEach(async () => {
  server = new Nachbau();
  A = newId();
  B = newId();
  await an(A);
  await schreibe('tasks', [aufgabe()]);
  await schreibe('notes', [notiz('Anfang')]);
  await gleiche(A);
  await gleiche(B);
});

it('bringt den Bestand aufs zweite Gerät und leert den Ausgangskorb', async () => {
  expect(await lies(B, 'tasks')).toEqual([aufgabe()]);
  expect(await lies(A, 'ausgang')).toEqual([]);
  expect(await kopieVollstaendig()).toBe(true);
  expect(useAbgleich.getState()).toMatchObject({ offen: 0, problem: null, laeuft: false });
});

it('führt feldweise zusammen: Titel hier, Datum dort', async () => {
  await an(A);
  await flicke<Task>('tasks', 'a', { title: 'Hafermilch' });
  await an(B);
  await flicke<Task>('tasks', 'a', { dueDate: '2026-02-01' });
  for (const g of [A, B, A]) await gleiche(g);
  for (const g of [A, B]) expect(await lies(g, 'tasks')).toMatchObject([{ title: 'Hafermilch', dueDate: '2026-02-01' }]);
});

it('behält beide Texte, wenn beide Geräte an derselben Notiz schrieben', async () => {
  await an(A);
  await flicke<Note>('notes', 'n', { body: 'Anfang vom Telefon' });
  await an(B);
  await flicke<Note>('notes', 'n', { body: 'Anfang vom Rechner' });
  for (const g of [A, B, A]) await gleiche(g);
  const [a] = await lies<Note>(A, 'notes');
  const [b] = await lies<Note>(B, 'notes');
  expect(a.body).toBe(b.body);
  expect(a.body).toContain('vom Telefon');
  expect(a.body).toContain('vom Rechner');
  await gleiche(B);
  expect((await lies<Note>(B, 'notes'))[0].body).toBe(a.body);
});

it('hält das eigene Paket nicht für fremd, wenn die Bestätigung ausblieb', async () => {
  await an(A);
  await flicke<Note>('notes', 'n', { body: 'eins' });
  server.danach = netzWeg;
  await expect(runde(server)).rejects.toThrow('weg');
  expect(useAbgleich.getState()).toMatchObject({ problem: 'netz', offen: 1 });
  await flicke<Note>('notes', 'n', { body: 'zwei ganz anders' });
  await runde(server);
  expect(server.zeilen.get('notes/n')?.daten.body).toBe('zwei ganz anders');
});

it('verliert nichts, was während des Sendens getippt wird', async () => {
  await an(A);
  await flicke<Note>('notes', 'n', { body: 'eins' });
  let tippen: Promise<void> | null = null;
  server.danach = () => {
    tippen = flicke<Note>('notes', 'n', { body: 'eins zwei' });
  };
  await runde(server);
  await tippen;
  await runde(server);
  expect(server.zeilen.get('notes/n')?.daten.body).toBe('eins zwei');
  expect(await lies(A, 'ausgang')).toEqual([]);
});

it('Löschen gewinnt gegen eine späte Änderung, Zurückholen gegen das Löschen', async () => {
  await an(A);
  await loesche('tasks', 'a');
  await an(B);
  await flicke<Task>('tasks', 'a', { title: 'spät' });
  for (const g of [A, B, A]) await gleiche(g);
  expect(await lies(A, 'tasks')).toEqual([]);
  expect(await lies(B, 'tasks')).toEqual([]);
  expect(await lies(B, 'ausgang')).toEqual([]);
  await an(A);
  await schreibe('tasks', [aufgabe()]); // „Rückgängig"
  for (const g of [A, B]) await gleiche(g);
  expect(await lies(B, 'tasks')).toEqual([aufgabe()]);
});

it('entfallene Felder verschwinden auch drüben', async () => {
  await an(A);
  await schreibe('tasks', [{ ...aufgabe(), startDate: '2026-03-01' }]);
  await gleiche(A);
  await schreibe('tasks', [aufgabe()]);
  await gleiche(A);
  await gleiche(B);
  expect(await lies(B, 'tasks')).toEqual([aufgabe()]);
});

it('ein abgelehnter Eintrag hält die anderen nicht auf', async () => {
  await an(A);
  await schreibe('tasks', Array.from({ length: 9 }, (_, i) => ({ ...aufgabe({ id: `t${i}` }), ...(i === 4 ? { faul: 1 } : {}) })));
  await runde(server);
  expect([...server.zeilen.keys()].filter((k) => k.startsWith('tasks/t'))).toHaveLength(8);
  expect(useAbgleich.getState()).toMatchObject({ offen: 1, abgelehnt: 1, problem: null });
  await flicke('tasks', 't4', { faul: undefined } as never);
  await runde(server);
  expect(useAbgleich.getState().offen).toBe(0);
});

it('große Bestände gehen in Paketen, und zwar vollständig', async () => {
  await an(A);
  server.pakete = [];
  await ersetzeZusammen({ tasks: Array.from({ length: 1201 }, (_, i) => aufgabe({ id: `x${i}` })) });
  await runde(server);
  expect(Math.max(...server.pakete)).toBeLessThanOrEqual(200);
  await gleiche(B);
  expect(await lies(B, 'tasks')).toHaveLength(1201); // die alte Aufgabe ist weg
});

it('Dateien: erst hochladen, dann eintragen; drüben auf Abruf', async () => {
  await an(A);
  await dateiSchreiben('f', new Blob(['bild']));
  await schreibe('photos', [{ id: 'p', uri: 'stoa-datei:f.jpg' }]);
  const reihenfolge: string[] = [];
  const hoch = server.dateiHochladen.bind(server);
  server.dateiHochladen = async (n, b) => (reihenfolge.push('datei'), hoch(n, b));
  const senden = server.senden.bind(server);
  server.senden = async (l) => (reihenfolge.push(l[0].ablage), senden(l));
  await runde(server);
  expect(reihenfolge).toEqual(['datei', 'photos']);
  await gleiche(B);
  expect(await dateiVomServer(server, 'f')).not.toBeNull();
  expect(await alle('dateien')).toHaveLength(1);
  expect(await alle('ausgang')).toEqual([]); // Heruntergeladenes geht nicht wieder hoch
  await gleiche(A);
  await dateiSchreiben('f', null);
  await runde(server);
  expect(server.dateien.size).toBe(0);
});

it('derselbe Abend auf zwei Geräten bleibt ein Eintrag', async () => {
  const eintrag = (text: string) => ({ id: newId(), date: '2026-01-05', text, deletedAt: null, createdAt: z, updatedAt: z });
  for (const [g, text] of [[A, 'am Telefon'], [B, 'am Rechner']]) {
    await an(g);
    await new IdbJournalRepository().upsert(eintrag(text));
  }
  // Ein Altbestand mit anderer Kennung für denselben Tag
  await schreibe('journal', [eintrag('aus dem Backup')]);
  for (const g of [A, B, A, B]) await gleiche(g);
  const a = await lies<JournalEntry>(A, 'journal');
  expect(a).toHaveLength(1);
  for (const t of ['am Telefon', 'am Rechner', 'aus dem Backup']) expect(a[0].text).toContain(t);
  expect(await lies(B, 'journal')).toEqual(a);
});

it('dieselbe Person, auf zwei Geräten angehängt, steht einmal da', async () => {
  for (const g of [A, B]) {
    await an(g);
    await new IdbEventPersonRepository().link('e', 'p');
  }
  for (const g of [A, B, A]) await gleiche(g);
  expect(await lies(A, 'eventPeople')).toHaveLength(1);
});

it('zieht den Bestand aus der Zeit vor dem Konto um — und nur einmal', async () => {
  await setzeKonto(null);
  await schreibe('tasks', [aufgabe({ id: 'alt' }), aufgabe({ title: 'veraltet' })]);
  await dateiSchreiben('altfoto', new Blob(['x']));
  await new IdbListRepository().getAll();
  await an(A);
  expect(await altbestandUebernehmen()).toBe(1);
  await runde(server);
  expect(server.zeilen.has('tasks/alt')).toBe(true);
  expect(server.zeilen.get('tasks/a')?.daten.title).toBe('Milch');
  expect(server.dateien.has('altfoto')).toBe(true);
  expect(await altbestandUebernehmen()).toBe(0);
});

it('ohne Konto wird nichts vermerkt', async () => {
  await setzeKonto(null);
  await schreibe('tasks', [aufgabe()]);
  expect(await alle<Vermerk>('ausgang')).toEqual([]);
});

it('Zeichen, die Postgres nicht annimmt, halten nichts auf', () => {
  expect(bereinigt({ a: 'x\0y', b: ['\uD83D', '😀'] })).toEqual({ a: 'xy', b: ['\uFFFD', '😀'] });
});

it('beideTexte wiederholt nichts', () => {
  expect(beideTexte('a b', 'a')).toBe('a b');
  expect(beideTexte('', 'a')).toBe('a');
});
