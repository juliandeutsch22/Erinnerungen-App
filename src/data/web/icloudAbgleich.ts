// icloudAbgleich.ts — hält eine Kopie des iPhone-Kalenders im Browser und bringt
// Änderungen hinüber.
//
// Wie beim eigenen Bestand gilt eine Änderung sofort, auch ohne Netz, und geht
// danach von selbst hinüber. Jede Zeile kennt den Stand bei Apple (`ics`, `etag`)
// und, solange etwas offen ist, den gewünschten (`soll`) samt den Schritten
// dorthin: hat das iPhone denselben Termin inzwischen auch geändert, gelten die
// Schritte für dessen neuen Stand, statt ihn zu überschreiben.
import { Fehlersatz } from '@/lib/fehlersatz';

import type { EventPerson } from '../EventPersonRepository';
import { newId } from '../types';
import { aendere, alle, hole, meldeFremdes, schreibe, transaktion } from './idb';
import { anwenden, lesen, neu as neueDatei, type Felder, type Gelesen, type Schritt, type Vorkommen } from './ical';
import { type IcloudKalender, useIcloud } from './icloudTyp';
import { ServerFehler } from './serverTyp';
import { alleTermine, type WebTermin } from './termine';

export type Rufen = <T>(daten: object) => Promise<T & { fehler?: Art }>;
type Art = 'getrennt' | 'kennwort' | 'konflikt' | 'abgelehnt' | 'netz';

type Soll = { ics: string | null; schritte: Schritt[]; nr: string; gesendet?: boolean };
type Zeile = { id: string; kalender: string; etag: string | null; ics: string | null; soll?: Soll };
type Kopf = { id: 'icloud'; nr: string; benutzer: string; kalender: IcloudKalender[]; marken: Record<string, string>; zuletzt: number; luecken?: Record<string, string>; fassung?: number };

/** Der Vorgang braucht einen Eingriff oder später einen neuen Versuch. */
class Halt extends Error {
  constructor(readonly art: 'getrennt' | 'kennwort' | 'netz') {
    super(art);
  }
}

/** Steigt, wenn eine neue Fassung mehr versteht oder holt: dann gilt keine Marke
 *  mehr, und jeder Kalender wird einmal ganz durchgesehen. */
const FASSUNG = 2;

const kopf = () => hole<Kopf>('meta', 'icloud');
const PAKET = 50;
const ZUGLEICH = 3;

/** Eine Änderung an der Kopie. Die Nummer wechselt mit, sonst läse ein anderer
 *  Tab weiter aus seinem Gedächtnis. */
function buche<R = void>(tun: (zeilen: IDBObjectStore, setzeKopf: (p: Partial<Kopf>) => void, sicher: (f: () => void) => () => void, ergebnis: (r: R) => void) => void): Promise<R> {
  return transaktion<R>(['icloud', 'meta'], 'readwrite', (s, ergebnis, sicher) => {
    const req = s('meta').get('icloud');
    req.onsuccess = sicher(() => {
      let k = req.result as Kopf | undefined;
      if (!k) return; // inzwischen getrennt
      k = { ...k, nr: newId() };
      tun(s('icloud'), (p) => s('meta').put((k = { ...(k as Kopf), ...p })), sicher, ergebnis);
      s('meta').put(k);
    });
  });
}

async function zeigen(): Promise<void> {
  const k = await kopf();
  const offen = k ? (await alle<Zeile>('icloud')).filter((z) => z.soll).length : 0;
  useIcloud.setState({ benutzer: k?.benutzer ?? null, kalender: k?.kalender ?? [], zuletzt: k?.zuletzt ?? 0, offen, luecken: k?.luecken ?? {} });
}
/** Beim Öffnen der App: was beim letzten Mal galt, steht gleich da. */
export const icloudLaden = zeigen;

// ─── Lesen ──────────────────────────────────────────────────────────────────

export type IcloudTermin = Vorkommen & { key: string; id: string; pfad: string; kalender: string };

type Gelesene = { quelle: string; termine: Gelesen | null };
let gedaechtnis: { nr: string; benutzer: string; zeilen: Zeile[]; gelesen: Map<string, Gelesene> } | null = null;

async function bestand(): Promise<typeof gedaechtnis> {
  const k = await kopf();
  if (!k) return (gedaechtnis = null);
  if (gedaechtnis?.nr === k.nr) return gedaechtnis;
  const alt = gedaechtnis?.gelesen;
  const zeilen = await alle<Zeile>('icloud');
  const gelesen = new Map<string, Gelesene>();
  for (const z of zeilen) {
    const quelle = z.soll ? z.soll.ics : z.ics;
    if (quelle === null) continue;
    const da = alt?.get(z.id);
    if (da?.quelle === quelle) {
      gelesen.set(z.id, da);
      continue;
    }
    let termine: Gelesen | null = null;
    try {
      termine = lesen(quelle, k.benutzer);
    } catch {
      // Eine kaputte Datei darf nicht den ganzen Kalender verdecken.
    }
    gelesen.set(z.id, { quelle, termine });
  }
  return (gedaechtnis = { nr: k.nr, benutzer: k.benutzer, zeilen, gelesen });
}

/** Wie viele Dateien je Kalender hier liegen, und wie viele davon niemand lesen
 *  konnte. Damit lässt sich sehen, ob ein leerer Kalender bei Apple leer ist. */
export async function icloudZahlen(): Promise<Record<string, { da: number; unlesbar: number }>> {
  const b = await bestand();
  const aus: Record<string, { da: number; unlesbar: number }> = {};
  for (const z of b?.zeilen ?? []) {
    const g = b?.gelesen.get(z.id);
    if (!g) continue;
    const zahl = (aus[z.kalender] ??= { da: 0, unlesbar: 0 });
    zahl.da += 1;
    if (!g.termine) zahl.unlesbar += 1;
  }
  return aus;
}

export async function icloudTermine(from: Date, to: Date, ohne: readonly string[] = []): Promise<IcloudTermin[]> {
  const b = await bestand();
  if (!b) return [];
  const aus: IcloudTermin[] = [];
  const belegt = new Set<string>();
  for (const z of b.zeilen) {
    if (ohne.includes(z.kalender)) continue;
    for (const v of b.gelesen.get(z.id)?.termine?.bis(to, from) ?? []) {
      if (+v.start > +to || !(+v.end > +from || +v.start >= +from)) continue;
      const id = v.uid || z.id;
      let key = v.rid === null ? id : `${id}:${v.rid}`;
      // Derselbe Termin in zwei Kalendern (selbst kopiert oder geteilt).
      while (belegt.has(key)) key += '+';
      belegt.add(key);
      aus.push({ ...v, id, key, pfad: z.id, kalender: z.kalender });
    }
  }
  return aus.sort((x, y) => +x.start - +y.start);
}

// ─── Ändern ─────────────────────────────────────────────────────────────────

const nachAenderung = async () => {
  await zeigen();
  meldeFremdes();
};

/** Setzt den gewünschten Stand. Entspricht er dem bei Apple, ist nichts offen. */
function wuensche(s: IDBObjectStore, z: Zeile, ics: string | null, schritt: Schritt | null): void {
  // Neu und nie abgeschickt: dann weiß auch Apple nichts davon.
  if (ics === null && z.etag === null && !z.soll?.gesendet) s.delete(z.id);
  else if (ics === z.ics && !z.soll?.gesendet) s.put({ id: z.id, kalender: z.kalender, etag: z.etag, ics: z.ics } satisfies Zeile);
  else s.put({ ...z, soll: { ics, schritte: schritt ? [...(z.soll?.schritte ?? []), schritt] : (z.soll?.schritte ?? []), nr: newId(), gesendet: z.soll?.gesendet } } satisfies Zeile);
}

/** Liefert den Weg zurück, oder null: den Termin gibt es nicht mehr. */
async function aendern(pfad: string, tun: (ics: string) => { ics: string | null; schritt: Schritt | null }): Promise<(() => Promise<void>) | null> {
  const vorher = await buche<{ ics: string; kalender: string } | null>((s, _, sicher, ergebnis) => {
    ergebnis(null);
    const req = s.get(pfad);
    req.onsuccess = sicher(() => {
      const z = req.result as Zeile | undefined;
      const jetzt = z?.soll ? z.soll.ics : z?.ics;
      if (!z || !jetzt) return;
      const neu = tun(jetzt);
      wuensche(s, z, neu.ics, neu.schritt);
      ergebnis({ ics: jetzt, kalender: z.kalender });
    });
  });
  if (!vorher) return null;
  await nachAenderung();
  return () => zuruecksetzen(pfad, vorher.kalender, vorher.ics);
}

async function zuruecksetzen(pfad: string, kalender: string, ics: string): Promise<void> {
  await buche((s, _, sicher) => {
    const req = s.get(pfad);
    req.onsuccess = sicher(() => wuensche(s, (req.result as Zeile | undefined) ?? { id: pfad, kalender, etag: null, ics: null }, ics, { art: 'ganz', ics }));
  });
  await nachAenderung();
}

export const icloudAendern = (pfad: string, rid: number | null, felder: Felder) =>
  Object.keys(felder).length === 0
    ? Promise.resolve(async () => {})
    : aendern(pfad, (ics) => {
        const schritt: Schritt = { art: 'felder', rid, felder };
        return { ics: anwenden(ics, schritt), schritt };
      });

/** Bei einer Serie geht nur dieses eine Mal. */
export const icloudLoeschen = (pfad: string, rid: number | null) =>
  aendern(pfad, (ics) => {
    if (rid === null) return { ics: null, schritt: null };
    const schritt: Schritt = { art: 'ohne', rid };
    return { ics: anwenden(ics, schritt), schritt };
  });

/** Legt an und liefert die Kennung — dieselbe, die das iPhone als UID führt. */
export async function icloudAnlegen(kalender: string, felder: Required<Felder>, id: string = newId()): Promise<string> {
  await icloudAnlegenAlle(kalender, [{ id, felder }]);
  return id;
}

async function icloudAnlegenAlle(kalender: string, neue: { id: string; felder: Required<Felder> }[]): Promise<string[]> {
  const zeilen = neue.map(({ id, felder }): Zeile => {
    const ics = neueDatei(id, felder);
    return { id: `${kalender}${encodeURIComponent(id)}.ics`, kalender, etag: null, ics: null, soll: { ics, schritte: [{ art: 'ganz', ics }], nr: newId() } };
  });
  const da = await buche<boolean>((s, _, __, ergebnis) => {
    ergebnis(true);
    for (const z of zeilen) s.put(z);
  });
  if (!da) throw new Fehlersatz('Der iPhone-Kalender ist nicht mehr verbunden.');
  await nachAenderung();
  return zeilen.map((z) => z.id);
}

// ─── Schicken ───────────────────────────────────────────────────────────────

async function frage<T extends object>(rufe: Rufen, daten: object): Promise<(T & { fehler?: undefined }) | { fehler: 'konflikt' | 'abgelehnt'; grund?: string }> {
  let r: T & { fehler?: Art; grund?: string };
  try {
    r = await rufe<T>(daten);
  } catch (e) {
    // Diese Function nimmt den Inhalt nie an — warten hülfe nicht.
    if (e instanceof ServerFehler && e.art === 'abgelehnt') return { fehler: 'abgelehnt' };
    throw new Halt('netz');
  }
  if (r.fehler === 'getrennt' || r.fehler === 'kennwort' || r.fehler === 'netz') throw new Halt(r.fehler);
  return r as T & { fehler?: undefined };
}

type Datei = { id: string; etag: string; ics: string };

/** Nach einer Antwort: der Stand bei Apple ist jetzt `da`. Was währenddessen
 *  dazukam, bleibt offen. */
const bestaetigen = (z: Zeile, da: Datei | null) =>
  buche((s, _, sicher) => {
    const req = s.get(z.id);
    req.onsuccess = sicher(() => {
      const jetzt = req.result as Zeile | undefined;
      if (!jetzt) return;
      const stand = { id: z.id, kalender: z.kalender, etag: da?.etag ?? null, ics: da?.ics ?? null };
      if (jetzt.soll && jetzt.soll.nr !== z.soll?.nr) {
        s.put({ ...stand, soll: { ...jetzt.soll, schritte: jetzt.soll.schritte.slice(z.soll?.schritte.length ?? 0), gesendet: undefined } } satisfies Zeile);
      } else if (da) s.put(stand satisfies Zeile);
      else s.delete(z.id);
    });
  });

/** Was Apple endgültig nicht nimmt, darf hier nicht still verschwinden: ein neuer
 *  Termin kommt in Stoas eigenen Kalender, mit derselben Kennung. */
async function inStoaBehalten(z: Zeile): Promise<boolean> {
  if (z.etag !== null || !z.soll?.ics) return false;
  const [v] = lesen(z.soll.ics).bis(new Date());
  if (!v || v.rid !== null) return false;
  await schreibe<WebTermin>('events', [
    { id: v.uid, title: v.title, notes: v.notes, location: v.location, allDay: v.allDay, start: v.start.toISOString(), end: v.end.toISOString() },
  ]);
  return true;
}

const titelVon = (z: Zeile): string => {
  try {
    return lesen(z.soll?.ics ?? z.ics ?? '').bis(new Date())[0]?.title || 'Ein Termin';
  } catch {
    return 'Ein Termin';
  }
};

async function eineSchicken(rufe: Rufen, id: string, melde: (text: string) => void): Promise<void> {
  for (let versuch = 0; versuch < 4; versuch += 1) {
    const z = await hole<Zeile>('icloud', id);
    if (!z?.soll) return;
    // Vor dem Abschicken festhalten: bleibt die Antwort aus, kann der Termin
    // trotzdem schon bei Apple liegen.
    await buche((s, _, sicher) => {
      const req = s.get(id);
      req.onsuccess = sicher(() => {
        const da = req.result as Zeile | undefined;
        if (da?.soll) s.put({ ...da, soll: { ...da.soll, gesendet: true } });
      });
    });
    const r =
      z.soll.ics === null
        ? await frage<{ da?: Datei | null }>(rufe, { was: 'loeschen', pfad: id, etag: z.etag })
        : await frage<{ da?: Datei | null }>(rufe, { was: 'schreiben', pfad: id, ics: z.soll.ics, etag: z.etag });
    if (!r.fehler) {
      // Geschrieben, aber nicht zurückbekommen: die leere Fassung sorgt dafür,
      // dass die nächste Runde den Termin frisch holt.
      await bestaetigen(z, z.soll.ics === null ? null : (r.da ?? { id, etag: '', ics: z.soll.ics }));
      return;
    }
    const antwort = r.fehler === 'konflikt' ? await frage<{ da: Datei[] }>(rufe, { was: 'holen', pfade: [id] }) : null;
    const ihre = antwort && !antwort.fehler ? (antwort.da[0] ?? null) : null;
    if (ihre) {
      // Beide Seiten haben etwas geändert: die eigenen Schritte noch einmal, auf
      // dem Stand von dort. Ganze Dateien nicht — sie nähmen Fremdes zurück.
      const schritte = z.soll.schritte.filter((x) => x.art !== 'ganz');
      let ics: string | null = z.soll.ics === null ? null : ihre.ics;
      for (const x of schritte) if (ics !== null) ics = anwenden(ics, x);
      await buche((s, _, sicher) => {
        const req = s.get(id);
        req.onsuccess = sicher(() => {
          const da = req.result as Zeile | undefined;
          if (!da?.soll || da.soll.nr !== z.soll?.nr) return; // gleich noch einmal
          const stand = { id, kalender: z.kalender, etag: ihre.etag, ics: ihre.ics };
          s.put((ics === ihre.ics ? stand : { ...stand, soll: { ics, schritte, nr: newId() } }) satisfies Zeile);
        });
      });
      continue;
    }
    if (r.fehler === 'konflikt' && z.etag !== null) {
      // Am iPhone gelöscht: dort war es gewollt, hier war es eine Änderung daran.
      if (z.soll.ics !== null) melde(`„${titelVon(z)}“ wurde inzwischen am iPhone gelöscht.`);
      await bestaetigen(z, null);
      return;
    }
    if (await inStoaBehalten(z)) melde(`Der iPhone-Kalender nimmt „${titelVon(z)}“ nicht an. Der Termin steht jetzt im Stoa-Kalender.`);
    else melde(`„${titelVon(z)}“ ließ sich im iPhone-Kalender nicht ändern.`);
    await bestaetigen(z, z.etag !== null && z.ics !== null ? { id, etag: z.etag, ics: z.ics } : null);
    return;
  }
}

async function mehrere<T>(liste: T[], tun: (x: T) => Promise<void>): Promise<void> {
  const rest = [...liste];
  await Promise.all(Array.from({ length: Math.min(ZUGLEICH, rest.length) }, async () => {
    for (let x = rest.shift(); x !== undefined; x = rest.shift()) await tun(x);
  }));
}

// ─── Holen ──────────────────────────────────────────────────────────────────

async function kalenderHolen(rufe: Rufen, kalender: string, marke: string | null, zaehle: (da: number, von: number) => void): Promise<{ neues: boolean; luecke: string | null }> {
  const r = await frage<{ da: { id: string; etag: string }[] }>(rufe, { was: 'inhalt', kalender });
  // Dieser eine gibt gerade nichts her; die anderen schon. Gesagt wird es trotzdem.
  if (r.fehler) return { neues: false, luecke: r.grund || r.fehler };
  const hier = new Map((await alle<Zeile>('icloud')).filter((z) => z.kalender === kalender).map((z) => [z.id, z]));
  const dort = new Set(r.da.map((x) => x.id));
  const fehlt = r.da.filter((x) => !hier.get(x.id)?.soll && (!x.etag || hier.get(x.id)?.etag !== x.etag)).map((x) => x.id);
  const weg = [...hier.values()].filter((z) => !z.soll && !dort.has(z.id)).map((z) => z.id);
  const pakete = Array.from({ length: Math.ceil(fehlt.length / PAKET) }, (_, i) => fehlt.slice(i * PAKET, (i + 1) * PAKET));
  let fertig = 0;
  let offen = 0;
  zaehle(0, fehlt.length);
  await mehrere(pakete, async (pfade) => {
    const p = await frage<{ da: Datei[]; offen?: string[] }>(rufe, { was: 'holen', pfade });
    if (p.fehler) {
      offen += pfade.length;
      return;
    }
    offen += p.offen?.length ?? 0;
    await buche((s, _, sicher) => {
      for (const d of p.da) {
        const req = s.get(d.id);
        req.onsuccess = sicher(() => {
          // Währenddessen hier geändert: das klärt erst das Schicken.
          if (!(req.result as Zeile | undefined)?.soll) s.put({ id: d.id, kalender, etag: d.etag, ics: d.ics } satisfies Zeile);
        });
      }
    });
    fertig += pfade.length;
    zaehle(fertig, fehlt.length);
  });
  await buche((s, _, sicher) => {
    for (const id of weg) {
      const req = s.get(id);
      req.onsuccess = sicher(() => {
        if (!(req.result as Zeile | undefined)?.soll) s.delete(id);
      });
    }
  });
  if (offen === 0 && marke) {
    const k = await kopf();
    if (k) await buche((_, setze) => setze({ marken: { ...k.marken, [kalender]: marke } }));
  }
  return { neues: fehlt.length > 0 || weg.length > 0, luecke: offen === 0 ? null : offen === 1 ? 'ein Termin fehlt' : `${offen} Termine fehlen` };
}

async function holen(rufe: Rufen): Promise<void> {
  const r = await frage<{ benutzer: string; kalender: IcloudKalender[] }>(rufe, { was: 'kalender' });
  if (r.fehler) throw new Halt('netz');
  const vorher = await kopf();
  const kennt = new Set(r.kalender.map((k) => k.id));
  // Auf einem anderen Gerät verbunden — oder dort mit einem anderen Apple-Account.
  if (vorher?.benutzer !== r.benutzer) await kopfAnlegen(r.benutzer, r.kalender);
  else {
    await buche((s, setze, sicher) => {
      setze({
        kalender: r.kalender,
        fassung: FASSUNG,
        marken: vorher.fassung === FASSUNG ? Object.fromEntries(Object.entries(vorher.marken).filter(([id]) => kennt.has(id))) : {},
      });
      const req = s.getAll();
      req.onsuccess = sicher(() => {
        for (const z of req.result as Zeile[]) if (!kennt.has(z.kalender)) s.delete(z.id);
      });
    });
  }
  await zeigen();
  const marken = (await kopf())?.marken ?? {};
  const zahlen = new Map<string, [number, number]>();
  const erstes = Object.keys(marken).length === 0;
  let anders = JSON.stringify(vorher?.kalender.map((k) => [k.id, k.name, k.farbe, k.schreibbar])) !== JSON.stringify(r.kalender.map((k) => [k.id, k.name, k.farbe, k.schreibbar]));
  const luecken: Record<string, string> = {};
  for (const k of r.kalender) {
    if (k.marke && marken[k.id] === k.marke) continue;
    const { neues, luecke } = await kalenderHolen(rufe, k.id, k.marke, (da, von) => {
      zahlen.set(k.id, [da, von]);
      const summe = [...zahlen.values()].reduce((s, [a, b]) => [s[0] + a, s[1] + b], [0, 0]);
      if (erstes) useIcloud.setState({ fortschritt: { da: summe[0], von: summe[1] } });
    });
    if (luecke) luecken[k.id] = luecke;
    if (neues) meldeFremdes();
    anders = anders || neues;
  }
  await buche((_, setze) => setze({ zuletzt: Date.now(), luecken }));
  if (anders) meldeFremdes();
}

// ─── Doppeltes und Übernahme ────────────────────────────────────────────────

const abdruck = (t: { title: string; allDay: boolean; start: Date; end: Date }) => JSON.stringify([t.title.trim().toLowerCase(), t.allDay, +t.start, +t.end]);

/** Hängt Aufgaben, Notizen, Chats, Personen, Fotos und Dokumente um. */
async function umhaengen(auf: Map<string, string>): Promise<void> {
  for (const ablage of ['tasks', 'notes', 'chats', 'documents', 'photos'] as const) {
    await aendere<{ id: string; eventId?: string | null }>(ablage, (da) => ({
      schreiben: da.filter((x) => x.eventId && auf.has(x.eventId)).map((x) => ({ ...x, eventId: auf.get(x.eventId as string) })),
    }));
  }
  await aendere<EventPerson>('eventPeople', (da) => {
    const hat = new Set(da.map((l) => `${l.eventId} ${l.personId}`));
    const betroffen = da.filter((l) => auf.has(l.eventId)).map((l) => ({ ...l, eventId: auf.get(l.eventId) as string }));
    const doppelt = betroffen.filter((l) => hat.has(`${l.eventId} ${l.personId}`));
    return { loeschen: doppelt.map((l) => l.id), schreiben: betroffen.filter((l) => !doppelt.includes(l)) };
  });
}

/**
 * Was gleich in Stoas eigenem Kalender UND im iPhone-Kalender steht (Abschrift aus
 * einem iPhone-Backup, beidseits eingetragen), steht danach nur noch dort. Gleich
 * heißt: Titel, Beginn, Ende — und Stoa weiß nichts, was das iPhone nicht weiß.
 */
export async function doppelteAufloesen(ohne: readonly string[]): Promise<number> {
  const eigene = await alleTermine();
  if (eigene.length === 0) return 0;
  const bis = new Date(Math.max(...eigene.map((t) => Date.parse(t.end))));
  const dort = new Map((await icloudTermine(new Date(Math.min(...eigene.map((t) => Date.parse(t.start)))), bis, ohne)).map((t) => [abdruck(t), t]));
  const auf = new Map<string, string>();
  const weg: string[] = [];
  const passt = (a: string | null, b: string | null) => !a?.trim() || a.trim() === b?.trim();
  for (const t of eigene) {
    const d = dort.get(abdruck({ ...t, start: new Date(t.start), end: new Date(t.end) }));
    if (!d || !passt(t.notes, d.notes) || !passt(t.location, d.location)) continue;
    const id = t.serie ?? t.id;
    if ((auf.get(id) ?? d.id) !== d.id) continue;
    auf.set(id, d.id);
    weg.push(t.id);
  }
  if (weg.length === 0) return 0;
  // Erst umhängen, dann löschen: bricht es dazwischen ab, hängt nichts ins Leere.
  await umhaengen(new Map([...auf].filter(([von, nach]) => von !== nach)));
  await aendere<WebTermin>('events', () => ({ loeschen: weg }));
  meldeFremdes();
  return weg.length;
}

/** Was noch nur in Stoa steht. Abgeschriebene Serien bleiben, wo sie sind: aus
 *  ihren einzelnen Malen würde am iPhone keine Serie mehr. */
export const nurInStoa = async (): Promise<WebTermin[]> => (await alleTermine()).filter((t) => !t.serie);

/** Bringt Stoas eigene Termine in den iPhone-Kalender. Die Kennung bleibt, und
 *  mit ihr alles, was daran hängt. */
export async function insIphone(kalender: string): Promise<{ zahl: number; zurueck: () => Promise<void> }> {
  const eigene = await nurInStoa();
  const pfade = await icloudAnlegenAlle(
    kalender,
    eigene.map((t) => ({ id: t.id, felder: { title: t.title, notes: t.notes, location: t.location, zeit: { allDay: t.allDay, start: new Date(t.start), end: new Date(t.end) } } })),
  );
  const ids = eigene.map((t) => t.id);
  await aendere<WebTermin>('events', () => ({ loeschen: ids }));
  meldeFremdes();
  return {
    zahl: ids.length,
    zurueck: async () => {
      await aendere<WebTermin>('events', () => ({ schreiben: eigene }));
      await buche((s, _, sicher) => {
        for (const p of pfade) {
          const req = s.get(p);
          req.onsuccess = sicher(() => {
            if (req.result) wuensche(s, req.result as Zeile, null, null);
          });
        }
      });
      await nachAenderung();
    },
  };
}

// ─── Runden, verbinden, trennen ─────────────────────────────────────────────

const kopfAnlegen = (benutzer: string, kalender: IcloudKalender[]) =>
  transaktion<void>(['icloud', 'meta'], 'readwrite', (s) => {
    s('icloud').clear();
    s('meta').put({ id: 'icloud', nr: newId(), benutzer, kalender, marken: {}, zuletzt: 0, fassung: FASSUNG } satisfies Kopf);
  });

/** Die Kopie geht; bei Apple bleibt alles, wie es ist. Neues, das noch nicht dort
 *  war, behält Stoa. */
async function vergessen(): Promise<void> {
  if (!(await kopf())) return;
  for (const z of await alle<Zeile>('icloud')) if (z.soll) await inStoaBehalten(z);
  await transaktion<void>(['icloud', 'meta'], 'readwrite', (s) => {
    s('icloud').clear();
    s('meta').delete('icloud');
  });
  gedaechtnis = null;
  await nachAenderung();
}

/** Eine vollständige Runde: Eigenes hinüber, dann holen. Wirft nie. */
export async function icloudRunde(rufe: Rufen, ohne: readonly string[], melde: (text: string) => void): Promise<void> {
  useIcloud.setState({ laeuft: true });
  try {
    const offen = (await alle<Zeile>('icloud')).filter((z) => z.soll);
    await mehrere(offen, (z) => eineSchicken(rufe, z.id, melde));
    if (offen.length > 0) await nachAenderung();
    await holen(rufe);
    const n = await doppelteAufloesen(ohne);
    if (n > 0) melde(n === 1 ? 'Ein Termin stand auch im iPhone-Kalender und steht jetzt nur noch dort.' : `${n} Termine standen auch im iPhone-Kalender und stehen jetzt nur noch dort.`);
    useIcloud.setState({ problem: null });
  } catch (e) {
    const art = e instanceof Halt ? e.art : 'netz';
    if (art === 'getrennt') await vergessen().catch(() => {});
    useIcloud.setState({ problem: art === 'getrennt' ? null : art });
  } finally {
    useIcloud.setState({ laeuft: false, fortschritt: null });
    await zeigen().catch(() => {});
  }
}

/** null = verbunden, sonst der Satz für die Maske. */
export async function icloudVerbinden(rufe: Rufen, benutzer: string, kennwort: string): Promise<string | null> {
  let r: { benutzer: string; kalender: IcloudKalender[]; fehler?: Art };
  try {
    r = await rufe<{ benutzer: string; kalender: IcloudKalender[] }>({ was: 'verbinden', benutzer, kennwort });
  } catch {
    return 'Der Server ist gerade nicht erreichbar.';
  }
  if (r.fehler === 'kennwort') return 'Apple nimmt das nicht an. Es braucht die E-Mail deines Apple-Accounts und das app-spezifische Passwort, nicht dein gewöhnliches.';
  if (r.fehler) return 'Apple antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.';
  // Dasselbe Konto mit neuem Passwort: die Kopie und Offenes bleiben.
  if ((await kopf())?.benutzer !== r.benutzer) {
    await vergessen();
    await kopfAnlegen(r.benutzer, r.kalender);
  }
  useIcloud.setState({ problem: null });
  await zeigen();
  return null;
}

/** Liefert false, wenn der Server nicht zu erreichen war: dann bliebe das
 *  Passwort dort liegen, und „getrennt“ wäre gelogen. */
export async function icloudTrennen(rufe: Rufen): Promise<boolean> {
  try {
    await rufe({ was: 'trennen' });
  } catch {
    return false;
  }
  await vergessen();
  useIcloud.setState({ problem: null });
  return true;
}
