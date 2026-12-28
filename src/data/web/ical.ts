// ical.ts — die Termine des iPhone-Kalenders, wie iCloud sie liefert: je Termin
// oder Serie EINE Datei (iCalendar, RFC 5545).
//
// Geändert wird immer in der vorhandenen Datei und nur, was sich geändert hat:
// Hinweise, Wiederholung, Zeitzone und alles, was Stoa nicht kennt, bleiben so
// stehen. Eine neu gebaute Datei nähme sie dem iPhone weg.
//
// Rein und ohne Netz — das Holen und Schicken steht in icloud.web.ts.
import ICAL from 'ical.js';

export type Zeit = { allDay: boolean; start: Date; end: Date };
/** Ein Vorkommen, wie der Kalender es zeigt. */
export type Vorkommen = Zeit & {
  uid: string;
  title: string;
  notes: string | null;
  location: string | null;
  /** Kennung des Vorkommens in seiner Serie (Zeitstempel), sonst null. */
  rid: number | null;
  /** Mit Gästen: iCloud verschickte bei jeder Änderung Mails an sie. */
  gaeste: boolean;
};
export type Felder = { title?: string; notes?: string | null; location?: string | null; zeit?: Zeit };
/** Was hier geändert wurde. Als Schritt gemerkt, nicht als fertige Datei: hat das
 *  iPhone inzwischen auch etwas geändert, gilt er für dessen neuen Stand. */
export type Schritt =
  | { art: 'felder'; rid: number | null; felder: Felder }
  | { art: 'ohne'; rid: number }
  | { art: 'ganz'; ics: string };

const TAG_MS = 86_400_000;
/** So weit wird eine Serie mindestens ausgerechnet, damit Blättern nichts kostet. */
const VORRAT_MS = 400 * TAG_MS;
const HOECHSTENS = 20_000;

const datum = (t: ICAL.Time): Date => (t.isDate ? new Date(t.year, t.month - 1, t.day) : t.toJSDate());
const ridVon = (t: ICAL.Time): number => datum(t).getTime();
const alsTag = (d: Date): ICAL.Time => ICAL.Time.fromData({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), isDate: true });

function lies(ics: string): { cal: ICAL.Component; haupt: ICAL.Component | null; ausnahmen: ICAL.Component[] } {
  const cal = new ICAL.Component(ICAL.parse(ics) as unknown[]);
  const alle = cal.getAllSubcomponents('vevent');
  return {
    cal,
    haupt: alle.find((v) => !v.hasProperty('recurrence-id')) ?? null,
    ausnahmen: alle.filter((v) => v.hasProperty('recurrence-id')),
  };
}

const text = (v: ICAL.Component, name: string): string | null => {
  const w = v.getFirstPropertyValue(name);
  return typeof w === 'string' && w.trim() ? w : null;
};
const zeitVon = (v: ICAL.Component, name: string): ICAL.Time | null => {
  const w = v.getFirstPropertyValue(name);
  return w instanceof ICAL.Time ? w : null;
};

/** Abgesagt, oder von diesem Konto abgelehnt: das iPhone zeigt es auch nicht. */
function verborgen(v: ICAL.Component, ich: string): boolean {
  if (text(v, 'status')?.toUpperCase() === 'CANCELLED') return true;
  return v.getAllProperties('attendee').some((a) => {
    const adresse = String(a.getFirstValue()).toLowerCase().replace(/^mailto:/, '');
    return adresse === ich && String(a.getParameter('partstat')).toUpperCase() === 'DECLINED';
  });
}

function alsVorkommen(v: ICAL.Component, start: ICAL.Time, ende: ICAL.Time, rid: number | null): Vorkommen {
  const von = datum(start);
  const bis = datum(ende);
  return {
    uid: text(v, 'uid') ?? '',
    title: text(v, 'summary') ?? '',
    notes: text(v, 'description'),
    location: text(v, 'location'),
    allDay: start.isDate,
    start: von,
    end: bis > von || !start.isDate ? bis : new Date(von.getFullYear(), von.getMonth(), von.getDate() + 1),
    rid,
    gaeste: v.hasProperty('attendee'),
  };
}

export type Gelesen = {
  /** Alles, was bis `bis` beginnt; Serien werden bei Bedarf weitergerechnet. */
  bis: (bis: Date) => Vorkommen[];
};

/** Liest eine Datei. Wirft bei Unlesbarem — der Aufrufer lässt sie dann aus. */
export function lesen(ics: string, ich = ''): Gelesen {
  const { haupt, ausnahmen } = lies(ics);
  const einzeln = (v: ICAL.Component): Vorkommen[] => {
    if (verborgen(v, ich) || !zeitVon(v, 'dtstart')) return [];
    const e = new ICAL.Event(v);
    const r = zeitVon(v, 'recurrence-id');
    return [alsVorkommen(v, e.startDate, e.endDate, r ? ridVon(r) : null)];
  };
  // Nur einzelne Male einer Serie: man war bloß dazu eingeladen.
  if (!haupt) {
    const da = ausnahmen.flatMap(einzeln);
    return { bis: () => da };
  }
  const event = new ICAL.Event(haupt, { exceptions: ausnahmen });
  if (!event.isRecurring()) {
    const da = einzeln(haupt);
    return { bis: () => da };
  }
  let fertigBis = 0;
  let da: Vorkommen[] = [];
  return {
    bis(ende) {
      if (ende.getTime() < fertigBis) return da;
      fertigBis = Math.max(ende.getTime(), Date.now()) + VORRAT_MS;
      da = [];
      const lauf = event.iterator();
      for (let i = 0; i < HOECHSTENS; i += 1) {
        const t = lauf.next();
        if (!t) {
          fertigBis = Infinity;
          break;
        }
        if (datum(t).getTime() > fertigBis) break;
        const d = event.getOccurrenceDetails(t);
        if (!verborgen(d.item.component, ich)) da.push(alsVorkommen(d.item.component, d.startDate, d.endDate, ridVon(d.recurrenceId)));
      }
      return da;
    },
  };
}

// ─── Schreiben ──────────────────────────────────────────────────────────────

const zwei = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
const versatzText = (min: number) => `${min < 0 ? '-' : '+'}${zwei(min / 60)}:${zwei(min % 60)}`;

/** Minuten vor UTC, die in der Zone an diesem Zeitpunkt gelten. */
function versatz(tz: string, ms: number): number {
  const teile = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms);
  const w = (t: string) => Number(teile.find((x) => x.type === t)?.value);
  return Math.round((Date.UTC(w('year'), w('month') - 1, w('day'), w('hour'), w('minute'), w('second')) - ms) / 60_000);
}

/** Die Zeitzone als VTIMEZONE, mit den Umstellungen rund um den Termin. Ohne sie
 *  wüsste ein Kalender nicht, was „Europe/Vienna" bedeutet. */
function zone(tz: string, von: Date, bis: Date): ICAL.Component {
  const z = new ICAL.Component('vtimezone');
  z.addPropertyWithValue('tzid', tz);
  const anfang = Date.UTC(von.getFullYear() - 1, 0, 1);
  const schluss = Date.UTC(bis.getFullYear() + 2, 0, 1);
  const eintragen = (ms: number, vorher: number, nachher: number) => {
    const t = new ICAL.Component(nachher > vorher ? 'daylight' : 'standard');
    // Der Beginn steht in der Ortszeit VOR der Umstellung.
    t.addPropertyWithValue('dtstart', ICAL.Time.fromDateTimeString(new Date(ms + vorher * 60_000).toISOString().slice(0, 19)));
    t.addPropertyWithValue('tzoffsetfrom', ICAL.UtcOffset.fromString(versatzText(vorher)));
    t.addPropertyWithValue('tzoffsetto', ICAL.UtcOffset.fromString(versatzText(nachher)));
    z.addSubcomponent(t);
  };
  let davor = versatz(tz, anfang);
  eintragen(anfang, davor, davor);
  for (let t = anfang; t < schluss; t += TAG_MS) {
    const danach = versatz(tz, t + TAG_MS);
    if (danach === davor) continue;
    let [a, b] = [t, t + TAG_MS];
    while (b - a > 60_000) {
      const m = Math.floor((a + b) / 120_000) * 60_000;
      if (versatz(tz, m) === davor) a = m;
      else b = m;
    }
    eintragen(b, davor, danach);
    davor = danach;
  }
  return z;
}

export const hiesigeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const zoneIn = (cal: ICAL.Component, tzid: string) => cal.getAllSubcomponents('vtimezone').find((z) => z.getFirstPropertyValue('tzid') === tzid);

function angabe(v: ICAL.Component, name: string): ICAL.Property {
  const da = v.getFirstProperty(name);
  if (da) return da;
  const p = new ICAL.Property(name);
  v.addProperty(p);
  return p;
}

/** Setzt eine Zeitangabe in der gewünschten Zone. */
function setzeZeitpunkt(cal: ICAL.Component, v: ICAL.Component, name: string, d: Date, tzid: string): void {
  const p = angabe(v, name);
  p.removeParameter('tzid');
  p.removeParameter('value');
  p.resetType('date-time');
  const utc = ICAL.Time.fromJSDate(d, true);
  if (tzid === 'UTC') {
    p.setValue(utc);
    return;
  }
  const z = zoneIn(cal, tzid);
  p.setValue(z ? utc.convertToZone(new ICAL.Timezone(z)) : utc);
  if (z) p.setParameter('tzid', tzid);
}

function setzeTag(v: ICAL.Component, name: string, d: Date): void {
  const p = angabe(v, name);
  p.removeParameter('tzid');
  p.resetType('date');
  p.setValue(alsTag(d));
}

function setzeZeit(cal: ICAL.Component, v: ICAL.Component, z: Zeit, tz: string): void {
  // Die Zone des Termins bleibt seine: wer ihn in New York angelegt hat, will
  // ihn dort weiter in New Yorker Zeit sehen.
  const alt = v.getFirstProperty('dtstart')?.getParameter('tzid');
  let tzid = typeof alt === 'string' && zoneIn(cal, alt) ? alt : tz;
  v.removeAllProperties('duration');
  if (z.allDay) {
    setzeTag(v, 'dtstart', z.start);
    setzeTag(v, 'dtend', z.end);
    return;
  }
  if (tzid !== 'UTC' && !zoneIn(cal, tzid)) {
    try {
      // Zonen stehen vor den Terminen, die sie nennen.
      const neu = zone(tzid, z.start, z.end);
      const rest = [...cal.getAllSubcomponents()];
      cal.removeAllSubcomponents();
      for (const c of [neu, ...rest]) cal.addSubcomponent(c);
    } catch {
      tzid = 'UTC';
    }
  }
  setzeZeitpunkt(cal, v, 'dtstart', z.start, tzid);
  setzeZeitpunkt(cal, v, 'dtend', z.end, tzid);
}

function setzeText(v: ICAL.Component, name: string, wert: string | null | undefined): boolean {
  if (wert === undefined || (wert || null) === text(v, name)) return false;
  v.removeAllProperties(name);
  if (wert) v.addPropertyWithValue(name, wert);
  return true;
}

function setzeFelder(cal: ICAL.Component, v: ICAL.Component, f: Felder, tz: string): void {
  setzeText(v, 'summary', f.title);
  // Dieselbe Angabe steht noch einmal in Apples bzw. Microsofts eigener Form —
  // bliebe sie stehen, zeigte das iPhone weiter den alten Ort.
  if (setzeText(v, 'location', f.location)) for (const p of ['x-apple-structured-location', 'geo']) v.removeAllProperties(p);
  if (setzeText(v, 'description', f.notes)) v.removeAllProperties('x-alt-desc');
  if (f.zeit) setzeZeit(cal, v, f.zeit, tz);
}

function stempeln(v: ICAL.Component): void {
  const jetzt = ICAL.Time.fromJSDate(new Date(), true);
  v.updatePropertyWithValue('dtstamp', jetzt);
  v.updatePropertyWithValue('last-modified', jetzt);
  v.updatePropertyWithValue('sequence', Number(v.getFirstPropertyValue('sequence') ?? 0) + 1);
}

/** Der Zeitpunkt, an dem dieses Mal laut Serie läge — in ihrer Schreibweise. */
function ridAls(haupt: ICAL.Component, rid: number): { wert: ICAL.Time; tzid: string | null } {
  const start = zeitVon(haupt, 'dtstart') as ICAL.Time;
  const d = new Date(rid);
  if (start.isDate) return { wert: alsTag(d), tzid: null };
  const tzid = haupt.getFirstProperty('dtstart')?.getParameter('tzid');
  const utc = ICAL.Time.fromJSDate(d, true);
  // Ohne Zone („schwebend") zählt die Uhr am Gerät.
  if (start.zone === ICAL.Timezone.localTimezone) return { wert: ICAL.Time.fromJSDate(d, false), tzid: null };
  return { wert: utc.convertToZone(start.zone as ICAL.Timezone), tzid: typeof tzid === 'string' ? tzid : null };
}

function mitRid(v: ICAL.Component, name: string, haupt: ICAL.Component, rid: number): void {
  const { wert, tzid } = ridAls(haupt, rid);
  const p = new ICAL.Property(name);
  p.resetType(wert.isDate ? 'date' : 'date-time');
  p.setValue(wert);
  if (tzid) p.setParameter('tzid', tzid);
  v.addProperty(p);
}

const ridDer = (v: ICAL.Component): number => ridVon(zeitVon(v, 'recurrence-id') as ICAL.Time);

/** Wendet einen Schritt an. `null` = es bleibt nichts übrig, die Datei geht. */
export function anwenden(ics: string, s: Schritt, tz: string = hiesigeZone()): string | null {
  if (s.art === 'ganz') return s.ics;
  const { cal, haupt, ausnahmen } = lies(ics);
  const eigene = s.rid === null ? null : (ausnahmen.find((v) => ridDer(v) === s.rid) ?? null);

  if (s.art === 'ohne') {
    if (eigene) cal.removeSubcomponent(eigene);
    if (haupt) {
      mitRid(haupt, 'exdate', haupt, s.rid);
      stempeln(haupt);
      // War es das letzte Mal, bliebe sonst eine Serie ohne einen einzigen Termin.
      if (!new ICAL.Event(haupt, { exceptions: ausnahmen.filter((v) => v !== eigene) }).iterator().next()) return null;
    } else if (cal.getAllSubcomponents('vevent').length === 0) return null;
    return cal.toString();
  }

  let ziel = s.rid === null ? haupt : eigene;
  if (!ziel && haupt && s.rid !== null) {
    ziel = new ICAL.Component(structuredClone(haupt.toJSON()) as unknown[]);
    for (const p of ['rrule', 'rdate', 'exdate', 'exrule']) ziel.removeAllProperties(p);
    cal.addSubcomponent(ziel);
    mitRid(ziel, 'recurrence-id', haupt, s.rid);
    // Beginn und Ende dieses Mals, nicht die des ersten.
    if (!s.felder.zeit) {
      const e = new ICAL.Event(haupt);
      const { wert } = ridAls(haupt, s.rid);
      const ende = wert.clone();
      ende.addDuration(e.duration);
      setzeZeit(cal, ziel, { allDay: wert.isDate, start: datum(wert), end: datum(ende) }, tz);
    }
  }
  if (!ziel) return ics; // Dieses Mal gibt es nicht mehr.
  setzeFelder(cal, ziel, s.felder, tz);
  stempeln(ziel);
  return cal.toString();
}

/** Eine neue Datei für einen neuen Termin. */
export function neu(uid: string, f: Required<Felder>, tz: string = hiesigeZone()): string {
  const cal = new ICAL.Component('vcalendar');
  cal.addPropertyWithValue('version', '2.0');
  cal.addPropertyWithValue('prodid', '-//Stoa//DE');
  cal.addPropertyWithValue('calscale', 'GREGORIAN');
  const v = new ICAL.Component('vevent');
  v.addPropertyWithValue('uid', uid);
  v.addPropertyWithValue('created', ICAL.Time.fromJSDate(new Date(), true));
  cal.addSubcomponent(v);
  setzeFelder(cal, v, f, tz);
  stempeln(v);
  v.updatePropertyWithValue('sequence', 0);
  return cal.toString();
}

/** Nur, was wirklich anders ist — Unberührtes gehört weiter dem iPhone. */
export function unterschied(alt: Pick<Vorkommen, 'title' | 'notes' | 'location' | 'allDay' | 'start' | 'end'>, n: Required<Felder>): Felder {
  const zeitGleich = alt.allDay === n.zeit.allDay && +alt.start === +n.zeit.start && +alt.end === +n.zeit.end;
  return {
    ...((alt.title || '') !== (n.title || '') ? { title: n.title } : {}),
    ...((alt.notes ?? null) !== (n.notes || null) ? { notes: n.notes || null } : {}),
    ...((alt.location ?? null) !== (n.location || null) ? { location: n.location || null } : {}),
    ...(zeitGleich ? {} : { zeit: n.zeit }),
  };
}
