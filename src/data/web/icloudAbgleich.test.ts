// Stoa und iPhone, ein Kalender: der Abgleich gegen einen nachgebauten Server,
// der sich verhält wie functions/src/icloud.ts (gegen den echten prüft
// scripts/server-pruefen.mjs).
import 'fake-indexeddb/auto';

import { aendere, alle, schreibe, setzeKonto } from './idb';
import { IdbEventPersonRepository } from './IdbRepositories';
import { davAbgleich, type Rufen } from './davAbgleich';
import { ausKonto, useGoogleKonto } from './googleKontoTyp';
import { icloudAbgleich, icloudVerbinden } from './icloudAbgleich';
import { useIcloud } from './icloudTyp';
import { vorgabe } from './davTyp';
import { anwenden, neu } from './ical';
import { ServerFehler } from './serverTyp';
import { alleTermine } from './termine';

const { aendern: icloudAendern, anlegen: icloudAnlegen, loeschen: icloudLoeschen, runde: icloudRunde, termine: icloudTermine, trennen: icloudTrennen, zahlen: icloudZahlen, uebernehmen: insIphone } = icloudAbgleich;
const HEIM = '/1/calendars/';
const PRIVAT = `${HEIM}home/`;
const ARBEIT = `${HEIM}arbeit/`;

class Apple {
  verbunden = false;
  kennwort = 'gut';
  dateien = new Map<string, { ics: string; etag: string }>();
  nr = 0;
  marken = new Map([[PRIVAT, 0], [ARBEIT, 0]]);
  rufe: string[] = [];
  weg = false; // kein Netz
  lehntAb = false;
  gibtNichtHer: string[] = [];
  danach: (() => void) | null = null;
  setze(id: string, ics: string) {
    this.nr += 1;
    this.dateien.set(id, { ics, etag: `"${this.nr}"` });
    this.beruehrt(id);
  }
  loesche(id: string) {
    this.dateien.delete(id);
    this.beruehrt(id);
  }
  private beruehrt(id: string) {
    for (const [k, n] of this.marken) if (id.startsWith(k)) this.marken.set(k, n + 1);
  }
  private tun(d: Record<string, any>): object {
    if (d.was === 'verbinden') {
      if (d.kennwort !== this.kennwort) return { fehler: 'kennwort' };
      this.verbunden = true;
      return { benutzer: d.benutzer, kalender: this.kalender() };
    }
    if (d.was === 'trennen') {
      this.verbunden = false;
      return {};
    }
    if (!this.verbunden) return { fehler: 'getrennt' };
    if (this.kennwort !== 'gut') return { fehler: 'kennwort' };
    const da = this.dateien.get(d.pfad);
    switch (d.was) {
      case 'kalender':
        return { benutzer: 'ich@example.com', kalender: this.kalender() };
      case 'inhalt':
        if (this.gibtNichtHer.includes(d.kalender)) return { fehler: 'abgelehnt', grund: 'REPORT 403' };
        return { da: [...this.dateien].filter(([id]) => id.startsWith(d.kalender)).map(([id, x]) => ({ id, etag: x.etag })) };
      case 'holen':
        if (d.pfade.some((id: string) => this.gibtNichtHer.includes(id))) return { da: [], offen: d.pfade };
        return { da: d.pfade.flatMap((id: string) => (this.dateien.has(id) ? [{ id, ...this.dateien.get(id) }] : [])) };
      case 'schreiben':
        if (this.lehntAb) return { fehler: 'abgelehnt' };
        if ((da?.etag ?? null) !== d.etag) return { fehler: 'konflikt' };
        this.setze(d.pfad, d.ics);
        return { da: { id: d.pfad, ...this.dateien.get(d.pfad) } };
      default:
        if (da && d.etag && da.etag !== d.etag) return { fehler: 'konflikt' };
        this.loesche(d.pfad);
        return {};
    }
  }
  private kalender() {
    return [
      { id: ARBEIT, name: 'Arbeit', farbe: '#FF0000', schreibbar: true, marke: String(this.marken.get(ARBEIT)) },
      { id: PRIVAT, name: 'Privat', farbe: null, schreibbar: true, marke: String(this.marken.get(PRIVAT)) },
    ];
  }
  rufen: Rufen = async (daten) => {
    const d = daten as Record<string, any>;
    if (this.weg) throw new ServerFehler('netz', 'weg');
    this.rufe.push(d.was);
    const r = structuredClone(this.tun(d));
    const danach = this.danach;
    this.danach = null;
    danach?.();
    return r as never;
  };
}

const zeit = (iso: string, h = 1) => ({ allDay: false, start: new Date(iso), end: new Date(Date.parse(iso) + h * 3_600_000) });
const f = (title: string, iso: string) => ({ title, notes: null, location: null, zeit: zeit(iso) });
const VON = new Date('2027-01-01');
const BIS = new Date('2027-12-31');
const titel = async () => (await icloudTermine(VON, BIS)).map((t) => t.title);
const amIphone = (a: Apple, id: string) => a.dateien.get(id)?.ics ?? '';

let apple: Apple;
let gemeldet: string[];
let n = 0;
const runde = () => icloudRunde(apple.rufen, [], (t) => void gemeldet.push(t));

beforeEach(async () => {
  setzeKonto(`kalender-${(n += 1)}`);
  apple = new Apple();
  gemeldet = [];
  apple.setze(`${PRIVAT}a.ics`, neu('a', f('Zahnarzt', '2027-02-01T09:00:00Z')));
  apple.setze(`${ARBEIT}b.ics`, neu('b', f('Sitzung', '2027-02-02T09:00:00Z')));
  expect(await icloudVerbinden(apple.rufen, 'ich@example.com', 'gut')).toBeNull();
  await runde();
});

it('verbinden holt alles, danach nur noch, was sich geändert hat', async () => {
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
  expect(useIcloud.getState()).toMatchObject({ benutzer: 'ich@example.com', offen: 0, problem: null, laeuft: false });
  apple.rufe = [];
  await runde();
  expect(apple.rufe).toEqual(['kalender']);
  apple.setze(`${PRIVAT}c.ics`, neu('c', f('Neu am iPhone', '2027-03-01T09:00:00Z')));
  apple.loesche(`${PRIVAT}a.ics`);
  apple.rufe = [];
  await runde();
  expect(apple.rufe).toEqual(['kalender', 'inhalt', 'holen']);
  expect(await titel()).toEqual(['Sitzung', 'Neu am iPhone']);
  expect(await icloudTermine(VON, BIS, [ARBEIT])).toHaveLength(1);
});

it('ein unlesbarer oder unausrechenbarer Termin verdeckt die anderen nicht', async () => {
  const kopf = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:k\r\nSUMMARY:Seltsam\r\nDTSTART:20270203T090000Z\r\n';
  apple.setze(`${PRIVAT}k.ics`, `${kopf}RRULE:FREQ=WEEKLY;COUNT=1\r\nEXDATE:\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
  apple.setze(`${PRIVAT}l.ics`, 'nichts davon ist ein Kalender');
  await runde();
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung', 'Seltsam']);
  expect(await icloudZahlen()).toEqual({ [PRIVAT]: { da: 3, unlesbar: 1 }, [ARBEIT]: { da: 1, unlesbar: 0 } });
});

it('was Apple nicht hergibt, wird gesagt und beim nächsten Mal wieder versucht', async () => {
  apple.setze(`${PRIVAT}c.ics`, neu('c', f('Später', '2027-03-01T09:00:00Z')));
  apple.setze(`${ARBEIT}d.ics`, neu('d', f('Auch später', '2027-03-02T09:00:00Z')));
  apple.gibtNichtHer = [`${PRIVAT}c.ics`, ARBEIT];
  await runde();
  expect(useIcloud.getState().luecken).toEqual({ [PRIVAT]: 'ein Termin fehlt', [ARBEIT]: 'REPORT 403' });
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
  apple.gibtNichtHer = [];
  await runde();
  expect(useIcloud.getState().luecken).toEqual({});
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung', 'Später', 'Auch später']);
});

it('eine neue Fassung der App sieht jeden Kalender einmal ganz durch', async () => {
  // So hinterließ es 1.89: abgehakt, aber ein Termin fehlt.
  const { fassung: _, ...alt } = (await alle<any>('meta')).find((m) => m.id === 'icloud');
  await aendere<any>('icloud', () => ({ loeschen: [`${PRIVAT}a.ics`] }));
  await schreibe('meta', [{ ...alt, nr: 'alt' }]);
  expect(await titel()).toEqual(['Sitzung']);
  await runde();
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
});

it('ein falsches Passwort verbindet nicht, ein widerrufenes behält die Kopie', async () => {
  expect(await icloudVerbinden(apple.rufen, 'x@example.com', 'schlecht')).toMatch(/app-spezifische Passwort/);
  expect(await titel()).toHaveLength(2);
  apple.kennwort = 'widerrufen';
  await runde();
  expect(useIcloud.getState().problem).toBe('kennwort');
  expect(await titel()).toHaveLength(2);
});

it('anlegen, ändern und löschen gelten sofort und gehen später hinüber', async () => {
  apple.weg = true;
  const id = await icloudAnlegen(PRIVAT, f('Aus Stoa', '2027-04-01T09:00:00Z'));
  const pfad = `${PRIVAT}${id}.ics`;
  await icloudAendern(`${PRIVAT}a.ics`, null, { title: 'Zahnarzt neu' });
  await icloudLoeschen(`${ARBEIT}b.ics`, null);
  expect(await titel()).toEqual(['Zahnarzt neu', 'Aus Stoa']);
  await runde();
  expect(useIcloud.getState()).toMatchObject({ offen: 3, problem: 'netz' });
  apple.weg = false;
  await runde();
  expect(useIcloud.getState()).toMatchObject({ offen: 0, problem: null });
  expect(amIphone(apple, pfad)).toContain('SUMMARY:Aus Stoa');
  expect(amIphone(apple, `${PRIVAT}a.ics`)).toContain('SUMMARY:Zahnarzt neu');
  expect(apple.dateien.has(`${ARBEIT}b.ics`)).toBe(false);
  expect(await titel()).toEqual(['Zahnarzt neu', 'Aus Stoa']);
});

it('angelegt und wieder verworfen: Apple erfährt nichts', async () => {
  const id = await icloudAnlegen(PRIVAT, f('Doch nicht', '2027-04-01T09:00:00Z'));
  await icloudLoeschen(`${PRIVAT}${id}.ics`, null);
  apple.rufe = [];
  await runde();
  expect(apple.rufe).toEqual(['kalender']);
});

it('Rückgängig: vor und nach dem Hinüberschicken', async () => {
  const pfad = `${PRIVAT}a.ics`;
  const vorher = amIphone(apple, pfad);
  await (await icloudLoeschen(pfad, null))?.();
  expect(useIcloud.getState().offen).toBe(0);
  const zurueck = await icloudLoeschen(pfad, null);
  await runde();
  expect(apple.dateien.has(pfad)).toBe(false);
  await zurueck?.();
  await runde();
  expect(amIphone(apple, pfad)).toBe(vorher);
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
});

it('beide ändern denselben Termin: beides bleibt', async () => {
  const pfad = `${PRIVAT}a.ics`;
  await icloudAendern(pfad, null, { title: 'Zahnarzt Dr. Berg' });
  apple.setze(pfad, anwenden(amIphone(apple, pfad), { art: 'felder', rid: null, felder: { location: 'Ring 5' } }) as string);
  await runde();
  expect((await icloudTermine(VON, BIS))[0]).toMatchObject({ title: 'Zahnarzt Dr. Berg', location: 'Ring 5' });
  expect(amIphone(apple, pfad)).toContain('LOCATION:Ring 5');
  expect(gemeldet).toEqual([]);
});

it('am iPhone gelöscht, hier geändert: bleibt weg, und man erfährt es', async () => {
  await icloudAendern(`${PRIVAT}a.ics`, null, { title: 'Zahnarzt neu' });
  apple.loesche(`${PRIVAT}a.ics`);
  await runde();
  expect(await titel()).toEqual(['Sitzung']);
  expect(gemeldet).toEqual(['„Zahnarzt neu“ wurde inzwischen am iPhone gelöscht.']);
  expect(useIcloud.getState().offen).toBe(0);
});

it('hier gelöscht, am iPhone geändert: bleibt gelöscht', async () => {
  const pfad = `${PRIVAT}a.ics`;
  await icloudLoeschen(pfad, null);
  apple.setze(pfad, neu('a', f('Anders', '2027-02-01T09:00:00Z')));
  await runde();
  expect(apple.dateien.has(pfad)).toBe(false);
  expect(await titel()).toEqual(['Sitzung']);
});

it('was während des Schickens dazukommt, geht nicht verloren', async () => {
  const pfad = `${PRIVAT}a.ics`;
  await icloudAendern(pfad, null, { title: 'eins' });
  let dazu: Promise<unknown> = Promise.resolve();
  apple.danach = () => (dazu = icloudAendern(pfad, null, { location: 'zwei' }));
  await runde();
  await dazu;
  await runde();
  expect(amIphone(apple, pfad)).toMatch(/SUMMARY:eins/);
  expect(amIphone(apple, pfad)).toMatch(/LOCATION:zwei/);
  expect(useIcloud.getState().offen).toBe(0);
});

it('die Antwort ging verloren: kein zweiter Termin, kein Fehlalarm', async () => {
  const id = await icloudAnlegen(PRIVAT, f('Einmal', '2027-04-01T09:00:00Z'));
  apple.danach = () => {
    throw new ServerFehler('netz', 'weg');
  };
  await runde();
  expect(useIcloud.getState()).toMatchObject({ problem: 'netz', offen: 1 });
  await runde();
  expect([...apple.dateien.keys()].filter((k) => k.includes(id))).toHaveLength(1);
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung', 'Einmal']);
  expect([gemeldet, useIcloud.getState().offen]).toEqual([[], 0]);
});

it('ein Mal einer Serie: ändern, löschen, und die Serie bleibt', async () => {
  const serie = neu('s', f('Chor', '2027-05-03T16:00:00Z'), 'Europe/Vienna').replace('SUMMARY:Chor', 'RRULE:FREQ=WEEKLY;COUNT=4\r\nSUMMARY:Chor');
  apple.setze(`${PRIVAT}s.ics`, serie);
  await runde();
  const chor = async () => (await icloudTermine(new Date('2027-05-01'), BIS)).map((t) => [t.title, t.start.getUTCDate(), t.key]);
  const vorher = await chor();
  expect(new Set(vorher.map((x) => x[2])).size).toBe(4);
  const rid = (i: number) => Number((vorher[i][2] as string).split(':')[1]);
  await icloudAendern(`${PRIVAT}s.ics`, rid(1), { title: 'Probe' });
  await icloudLoeschen(`${PRIVAT}s.ics`, rid(2));
  await runde();
  expect((await chor()).map((x) => x.slice(0, 2))).toEqual([['Chor', 3], ['Probe', 10], ['Chor', 24]]);
  expect(amIphone(apple, `${PRIVAT}s.ics`)).toContain('RRULE:FREQ=WEEKLY;COUNT=4');
});

it('Abgelehntes verschwindet nicht: Neues kommt in den Stoa-Kalender, Geändertes springt zurück', async () => {
  apple.lehntAb = true;
  const id = await icloudAnlegen(PRIVAT, f('Bleibt da', '2027-04-01T09:00:00Z'));
  await icloudAendern(`${PRIVAT}a.ics`, null, { title: 'geht nicht' });
  await runde();
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
  expect((await alleTermine()).map((t) => [t.id, t.title])).toEqual([[id, 'Bleibt da']]);
  expect(gemeldet).toHaveLength(2);
});

it('doppelt Eingetragenes steht danach einmal da, mit allem, was daran hing', async () => {
  const eigen = { notes: null, location: null, allDay: false, start: '2027-02-01T09:00:00.000Z', end: '2027-02-01T10:00:00.000Z' };
  await schreibe('events', [
    { id: 'x1', title: 'zahnarzt ', ...eigen },
    { id: 'x2', title: 'Zahnarzt', ...eigen, notes: 'Nur in Stoa notiert' },
  ]);
  await schreibe('notes', [{ id: 'n1', eventId: 'x1' }]);
  const personen = new IdbEventPersonRepository();
  await personen.link('x1', 'p1');
  await runde();
  expect((await alleTermine()).map((t) => t.id)).toEqual(['x2']);
  expect(await alle('notes')).toEqual([{ id: 'n1', eventId: 'a' }]);
  expect((await personen.getAll()).map((l) => [l.eventId, l.personId])).toEqual([['a', 'p1']]);
  expect(gemeldet).toHaveLength(1);
});

it('Stoa-Termine ins iPhone übernehmen und zurück; die Kennung bleibt', async () => {
  const t = { id: 'x1', title: 'Fest', notes: 'Kuchen', location: null, allDay: true, start: new Date(2027, 5, 1).toISOString(), end: new Date(2027, 5, 2).toISOString() };
  await schreibe('events', [t, { ...t, id: 'x2', title: 'Kurs', serie: 'alt' }]);
  const r = await insIphone(PRIVAT);
  expect(r.zahl).toBe(1);
  await runde();
  expect(amIphone(apple, `${PRIVAT}x1.ics`)).toContain('DTSTART;VALUE=DATE:20270601');
  expect((await icloudTermine(new Date(2027, 5, 1), new Date(2027, 5, 2)))[0]).toMatchObject({ id: 'x1', title: 'Fest', notes: 'Kuchen', allDay: true });
  await r.zurueck();
  await runde();
  expect(apple.dateien.has(`${PRIVAT}x1.ics`)).toBe(false);
  expect((await alleTermine()).map((x) => x.id).sort()).toEqual(['x1', 'x2']);
});

it('trennen nimmt die Kopie, nicht den Kalender; Unabgeschicktes bleibt in Stoa', async () => {
  await icloudAnlegen(PRIVAT, f('Noch offen', '2027-04-01T09:00:00Z'));
  apple.weg = true;
  expect(await icloudTrennen(apple.rufen)).toBe(false);
  expect(await titel()).toHaveLength(3);
  apple.weg = false;
  expect(await icloudTrennen(apple.rufen)).toBe(true);
  expect(await titel()).toEqual([]);
  expect(apple.dateien.size).toBe(2);
  expect((await alleTermine()).map((t) => t.title)).toEqual(['Noch offen']);
  expect(useIcloud.getState().benutzer).toBeNull();
});

it('auf einem anderen Gerät getrennt oder verbunden: dieses zieht nach', async () => {
  apple.verbunden = false;
  await runde();
  expect(useIcloud.getState()).toMatchObject({ benutzer: null, problem: null });
  apple.verbunden = true;
  await runde();
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
});

it('eine kaputte Datei verdeckt die anderen nicht', async () => {
  apple.setze(`${PRIVAT}k.ics`, 'das ist kein Kalender');
  await runde();
  expect(await titel()).toEqual(['Zahnarzt', 'Sitzung']);
});

it('Neues kommt in „Privat“, sonst in den ersten beschreibbaren', () => {
  expect(vorgabe([{ id: ARBEIT, schreibbar: true }, { id: PRIVAT, schreibbar: true }])).toBe(PRIVAT);
  expect(vorgabe([{ id: PRIVAT, schreibbar: false }, { id: ARBEIT, schreibbar: true }])).toBe(ARBEIT);
  expect(vorgabe([])).toBeNull();
});

it('Google läuft daneben nach denselben Regeln und mischt sich nicht ein', async () => {
  const google = new Apple();
  google.verbunden = true;
  const konto = davAbgleich({ tabelle: 'googleKonto', stand: useGoogleKonto, name: 'Google-Kalender', dort: 'bei Google' });
  google.setze(`${PRIVAT}g.ics`, neu('g', f('Bei Google', '2027-02-03T09:00:00Z')));
  const beide = async () => [await titel(), (await konto.termine(VON, BIS)).map((t) => t.title)];
  const los = () => konto.runde(google.rufen, [], (t) => void gemeldet.push(t));
  await los();
  expect(await beide()).toEqual([['Zahnarzt', 'Sitzung'], ['Bei Google']]);
  await konto.anlegen(PRIVAT, f('Neu', '2027-02-04T09:00:00Z'));
  await konto.aendern(`${PRIVAT}g.ics`, null, { title: 'Umbenannt' });
  google.loesche(`${PRIVAT}g.ics`);
  expect([useIcloud.getState().offen, useGoogleKonto.getState().offen]).toEqual([0, 2]);
  await los();
  await runde();
  expect(await beide()).toEqual([['Zahnarzt', 'Sitzung'], ['Neu']]);
  expect([gemeldet, google.dateien.size, apple.dateien.size]).toEqual([['„Umbenannt“ wurde inzwischen bei Google gelöscht.'], 1, 2]);
  await konto.trennen(google.rufen);
  expect(await beide()).toEqual([['Zahnarzt', 'Sitzung'], []]);
});

it('mit einem anderen Konto wieder angemeldet: Unabgeschicktes bleibt in Stoa', async () => {
  await icloudAnlegen(PRIVAT, f('Noch offen', '2027-04-01T09:00:00Z'));
  apple.weg = true;
  await runde();
  apple.weg = false;
  const { rufen } = apple;
  await icloudRunde(async (d) => {
    const r: any = (d as any).was === 'schreiben' ? { fehler: 'netz' } : await rufen(d);
    return r;
  }, [], () => {});
  expect(useIcloud.getState().offen).toBe(1);
  await icloudRunde(async (d) => {
    if ((d as any).was === 'schreiben') return { fehler: 'abgelehnt' } as any;
    const r: any = await rufen(d);
    return (d as any).was === 'kalender' ? { ...r, benutzer: 'wer@example.com' } : r;
  }, [], () => {});
  expect(useIcloud.getState()).toMatchObject({ benutzer: 'wer@example.com', offen: 0 });
  expect((await alleTermine()).map((t) => t.title)).toEqual(['Noch offen']);
});

it('ein Google-Kalender heißt in beiden Wegen gleich', () => {
  expect(ausKonto([{ id: '/caldav/v2/Ich%40gmail.com/events/' }, { id: 'krumm' }])).toEqual(['ich@gmail.com', '']);
});
