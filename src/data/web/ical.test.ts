// ical.test.ts — lesen und ändern, ohne dem iPhone etwas wegzunehmen.
import { anwenden, lesen, neu, unterschied, type Vorkommen } from './ical';

const ZONE = `BEGIN:VTIMEZONE
TZID:Europe/Vienna
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
DTSTART:19810329T020000
TZNAME:CEST
TZOFFSETTO:+0200
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
DTSTART:19961027T030000
TZNAME:CET
TZOFFSETTO:+0100
END:STANDARD
END:VTIMEZONE`;
const datei = (...events: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Apple Inc.//iOS 26.1//EN', ZONE, ...events.map((e) => `BEGIN:VEVENT\n${e.trim()}\nEND:VEVENT`), 'END:VCALENDAR'].join('\r\n').replace(/\r?\n/g, '\r\n');

const EINZELN = datei(`
UID:einzeln
DTSTAMP:20261201T080000Z
DTSTART;TZID=Europe/Vienna:20270104T100000
DTEND;TZID=Europe/Vienna:20270104T113000
SUMMARY:Zahnarzt
LOCATION:Hauptplatz 1
X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-TITLE=Hauptplatz:geo:48.2,16.3
DESCRIPTION:Befund mitnehmen\\, Karte
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT30M
UID:wecker-1
DESCRIPTION:Hinweis
END:VALARM`);
// Montags 18 Uhr über die Zeitumstellung am 28.3.2027 hinweg.
const SERIE = datei(`
UID:serie
DTSTAMP:20261201T080000Z
DTSTART;TZID=Europe/Vienna:20270308T180000
DTEND;TZID=Europe/Vienna:20270308T190000
RRULE:FREQ=WEEKLY;COUNT=6
EXDATE;TZID=Europe/Vienna:20270315T180000
SUMMARY:Chor`, `
UID:serie
DTSTAMP:20261201T080000Z
RECURRENCE-ID;TZID=Europe/Vienna:20270322T180000
DTSTART;TZID=Europe/Vienna:20270323T193000
DTEND;TZID=Europe/Vienna:20270323T203000
SUMMARY:Chor (verschoben)`);

const FERN = new Date('2030-01-01T00:00:00Z');
const alle = (ics: string, ich?: string) => lesen(ics, ich).bis(FERN);
const utc = (v: Vorkommen[]) => v.map((x) => x.start.toISOString().slice(0, 16));

it('ein einzelner Termin', () => {
  const [v, ...rest] = alle(EINZELN);
  expect(rest).toEqual([]);
  expect(v).toMatchObject({ uid: 'einzeln', title: 'Zahnarzt', location: 'Hauptplatz 1', notes: 'Befund mitnehmen, Karte', allDay: false, rid: null, gaeste: false });
  expect([v.start.toISOString(), v.end.toISOString()]).toEqual(['2027-01-04T09:00:00.000Z', '2027-01-04T10:30:00.000Z']);
});

it('eine Serie: Zeitumstellung, ausgelassenes und verschobenes Mal', () => {
  const v = alle(SERIE);
  expect(utc(v)).toEqual(['2027-03-08T17:00', '2027-03-23T18:30', '2027-03-29T16:00', '2027-04-05T16:00', '2027-04-12T16:00']);
  expect(v[1]).toMatchObject({ title: 'Chor (verschoben)', rid: Date.parse('2027-03-22T17:00:00Z') });
});

it('eine Serie ohne Ende wird nur so weit gerechnet wie nötig, und bei Bedarf weiter', () => {
  const g = lesen(datei('UID:ewig\nDTSTART;VALUE=DATE:20200101\nRRULE:FREQ=DAILY\nSUMMARY:Täglich'));
  const nah = g.bis(new Date('2027-01-01')).length;
  expect(nah).toBeLessThan(4000);
  expect(g.bis(FERN).length).toBeGreaterThan(nah);
  expect(g.bis(FERN)[0]).toMatchObject({ allDay: true, start: new Date(2020, 0, 1), end: new Date(2020, 0, 2) });
});

it('Abgesagtes und Abgelehntes steht nicht da, Einladungen sind als solche kenntlich', () => {
  expect(alle(datei('UID:a\nDTSTART:20270101T100000Z\nSTATUS:CANCELLED\nSUMMARY:x'))).toEqual([]);
  const einladung = datei('UID:b\nDTSTART:20270101T100000Z\nSUMMARY:x\nATTENDEE;PARTSTAT=DECLINED:mailto:Ich@example.com\nORGANIZER:mailto:sie@example.com');
  expect(alle(einladung, 'ich@example.com')).toEqual([]);
  expect(alle(einladung, 'andere@example.com')[0].gaeste).toBe(true);
});

it('ändern lässt stehen, was Stoa nicht kennt — nur der alte Ort geht ganz', () => {
  const aus = anwenden(EINZELN, { art: 'felder', rid: null, felder: { title: 'Zahnarzt Dr. Berg', location: 'Ring 5', zeit: { allDay: false, start: new Date('2027-07-05T08:00:00Z'), end: new Date('2027-07-05T09:00:00Z') } } }) as string;
  expect(aus).toContain('TRIGGER:-PT30M');
  expect(aus).toContain('DTSTART;TZID=Europe/Vienna:20270705T100000');
  expect(aus).toContain('DTEND;TZID=Europe/Vienna:20270705T110000');
  expect(aus).not.toContain('STRUCTURED-LOCATION');
  expect(aus.match(/BEGIN:VTIMEZONE/g)).toHaveLength(1);
  expect(alle(aus)[0]).toMatchObject({ title: 'Zahnarzt Dr. Berg', location: 'Ring 5', notes: 'Befund mitnehmen, Karte', start: new Date('2027-07-05T08:00:00Z') });
});

it('ganztägig hin und zurück', () => {
  const tag = anwenden(EINZELN, { art: 'felder', rid: null, felder: { zeit: { allDay: true, start: new Date(2027, 0, 4), end: new Date(2027, 0, 6) } } }) as string;
  expect(tag).toContain('DTSTART;VALUE=DATE:20270104');
  expect(tag).toContain('DTEND;VALUE=DATE:20270106');
  const zeit = { allDay: false, start: new Date('2027-01-04T09:00:00Z'), end: new Date('2027-01-04T10:00:00Z') };
  expect(alle(anwenden(tag, { art: 'felder', rid: null, felder: { zeit } }) as string)[0]).toMatchObject(zeit);
});

it('EIN Mal der Serie ändern: die anderen bleiben', () => {
  const rid = Date.parse('2027-04-05T16:00:00Z');
  const aus = anwenden(SERIE, { art: 'felder', rid, felder: { title: 'Generalprobe' } }) as string;
  expect(aus).toContain('RECURRENCE-ID;TZID=Europe/Vienna:20270405T180000');
  const v = alle(aus);
  expect(utc(v)).toEqual(utc(alle(SERIE)));
  expect(v.map((x) => x.title)).toEqual(['Chor', 'Chor (verschoben)', 'Chor', 'Generalprobe', 'Chor']);
  // Noch einmal dasselbe Mal: keine zweite Ausnahme.
  const nochmal = anwenden(aus, { art: 'felder', rid, felder: { zeit: { allDay: false, start: new Date('2027-04-06T16:00:00Z'), end: new Date('2027-04-06T17:00:00Z') } } }) as string;
  expect(nochmal.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  expect(alle(nochmal)[3]).toMatchObject({ title: 'Generalprobe', rid, start: new Date('2027-04-06T16:00:00Z') });
});

it('EIN Mal löschen, auch ein verschobenes; das letzte nimmt die Datei mit', () => {
  let ics: string | null = SERIE;
  const rids = alle(SERIE).map((v) => v.rid as number);
  for (const [i, rid] of rids.entries()) {
    ics = anwenden(ics as string, { art: 'ohne', rid });
    if (i < rids.length - 1) expect(alle(ics as string)).toHaveLength(rids.length - 1 - i);
  }
  expect(ics).toBeNull();
});

it('ganztägige Serie: auslassen trifft den richtigen Tag', () => {
  const ics = datei('UID:t\nDTSTART;VALUE=DATE:20270101\nDTEND;VALUE=DATE:20270102\nRRULE:FREQ=DAILY;COUNT=3\nSUMMARY:Kur');
  const aus = anwenden(ics, { art: 'ohne', rid: new Date(2027, 0, 2).getTime() }) as string;
  expect(aus).toContain('EXDATE;VALUE=DATE:20270102');
  expect(alle(aus).map((v) => v.start.getDate())).toEqual([1, 3]);
});

it('ein neuer Termin trägt seine Zeitzone samt Umstellungen', () => {
  const f = { title: 'Fest; mit, Komma', notes: 'eins\nzwei', location: null, zeit: { allDay: false, start: new Date('2027-07-01T17:00:00Z'), end: new Date('2027-07-01T20:00:00Z') } };
  const ics = neu('u1', f, 'Europe/Vienna');
  expect(ics).toContain('DTSTART;TZID=Europe/Vienna:20270701T190000');
  expect(ics).toMatch(/BEGIN:DAYLIGHT\r\nDTSTART:20270328T020000\r\nTZOFFSETFROM:\+0100\r\nTZOFFSETTO:\+0200/);
  expect(ics).toMatch(/BEGIN:STANDARD\r\nDTSTART:20271031T030000\r\nTZOFFSETFROM:\+0200\r\nTZOFFSETTO:\+0100/);
  expect(alle(ics)[0]).toMatchObject({ uid: 'u1', title: f.title, notes: f.notes, location: null, ...f.zeit });
  expect(neu('u2', f, 'UTC')).toContain('DTSTART:20270701T170000Z');
});

it('unterschied nennt nur, was anders ist', () => {
  const [v] = alle(EINZELN);
  const gleich = { title: v.title, notes: v.notes, location: v.location, zeit: { allDay: v.allDay, start: v.start, end: v.end } };
  expect(unterschied(v, gleich)).toEqual({});
  expect(unterschied(v, { ...gleich, notes: '', title: 'neu' })).toEqual({ title: 'neu', notes: null });
});

// Was in echten Kalendern vorkommt und den Leser früher abbrechen ließ — ein
// einziger solcher Termin verdeckte dann alle anderen.
describe('Ungewöhnliches', () => {
  const roh = (event: string) => datei(`UID:x\nSUMMARY:t\n${event}`).replace(ZONE.replace(/\n/g, '\r\n'), '').replace('\r\n\r\n', '\r\n');
  const S = 'DTSTART:20270104T100000Z\nDTEND:20270104T110000Z\n';
  it.each<[string, string, string[]]>([
    ['Zusatztermin als Zeitspanne', `${S}RDATE;VALUE=PERIOD:20270106T100000Z/PT1H`, ['2027-01-04T10:00', '2027-01-06T10:00']],
    ['nur Zusatztermine: der erste zählt mit', `${S}RDATE:20270105T100000Z,20270106T100000Z`, ['2027-01-04T10:00', '2027-01-05T10:00', '2027-01-06T10:00']],
    ['leere Ausnahme', `${S}RRULE:FREQ=DAILY;COUNT=2\nEXDATE:`, ['2027-01-04T10:00', '2027-01-05T10:00']],
    ['unbekannte Wiederholung: wenigstens das erste Mal', `${S}RRULE:FREQ=QUARTERLY`, ['2027-01-04T10:00']],
    ['eine Zeile ohne Sinn', `${S}Das ist nichts`, ['2027-01-04T10:00']],
    ['Zone nur genannt', 'DTSTART;TZID=America/New_York:20270704T100000\nDTEND;TZID=America/New_York:20270704T110000', ['2027-07-04T14:00']],
    ['Zone mit Vorsatz', 'DTSTART;TZID=/example.org/Europe/Vienna:20270104T100000\nDTEND;TZID=/example.org/Europe/Vienna:20270104T110000', ['2027-01-04T09:00']],
    ['Zone als Abstand', 'DTSTART;TZID=GMT+0100:20270704T100000\nDTEND;TZID=GMT+0100:20270704T110000', ['2027-07-04T09:00']],
  ])('%s', (_, event, soll) => {
    expect(utc(alle(roh(event)))).toEqual(soll);
  });
  it('eine Ausnahme ohne Beginn stört die Serie nicht', () => {
    expect(alle(datei(`UID:x\n${S}RRULE:FREQ=DAILY;COUNT=3`, 'UID:x\nRECURRENCE-ID:20270105T100000Z'))).toHaveLength(3);
  });
  it('ein Mal weg bei Zusatzterminen als Zeitspanne', () => {
    const ics = roh(`${S}RDATE;VALUE=PERIOD:20270106T100000Z/PT1H`);
    const ohne = anwenden(ics, { art: 'ohne', rid: Date.parse('2027-01-06T10:00:00Z') }) as string;
    expect(utc(alle(ohne))).toEqual(['2027-01-04T10:00']);
  });
});

// Lange Serien werden bis kurz vor den Zeitraum vorgerückt. Das darf nichts ändern.
describe('Vorrücken', () => {
  const REGELN = [
    'FREQ=WEEKLY', 'FREQ=WEEKLY;INTERVAL=3', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', 'FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,TU', 'FREQ=WEEKLY;UNTIL=20260930T220000Z',
    'FREQ=DAILY', 'FREQ=DAILY;INTERVAL=5', 'FREQ=DAILY;BYMONTH=3,10', 'FREQ=WEEKLY;COUNT=900', 'FREQ=MONTHLY;BYDAY=2TU', 'FREQ=YEARLY',
  ];
  const ZEITEN = ['DTSTART;TZID=Europe/Vienna:20110105T233000\r\nDTEND;TZID=Europe/Vienna:20110106T013000', 'DTSTART;VALUE=DATE:20110105\r\nDTEND;VALUE=DATE:20110108', 'DTSTART:20110105T003000Z\r\nDTEND:20110105T010000Z'];
  const FENSTER = [['2027-01-01', '2027-02-10'], ['2026-03-20', '2026-04-05'], ['2026-10-20', '2026-11-02'], ['2012-06-01', '2012-06-20'], ['2010-01-01', '2011-02-01']];
  const datei = (zeit: string, regel: string, mehr = '') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:s\r\n${zeit}\r\nRRULE:${regel}\r\n${mehr}SUMMARY:S\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  const im = (da: ReturnType<ReturnType<typeof lesen>['bis']>, von: Date, bis: Date) => da.filter((v) => +v.start <= +bis && +v.end > +von).map((v) => `${v.start.toISOString()} ${v.end.toISOString()} ${v.rid}`).sort();

  it.each(REGELN)('%s', (regel) => {
    for (const zeit of ZEITEN) {
      const ics = datei(zeit, regel);
      const stueckweise = lesen(ics); // ein Leser für alle Fenster, wie in der App
      for (const [a, b] of FENSTER) {
        const [von, bis] = [new Date(a), new Date(b)];
        const soll = im(lesen(ics).bis(bis), von, bis);
        expect(im(lesen(ics).bis(bis, von), von, bis)).toEqual(soll);
        expect(im(stueckweise.bis(bis, von), von, bis)).toEqual(soll);
      }
    }
  });
  it('gestrichene und verschobene Male', () => {
    const ics = datei('DTSTART;TZID=Europe/Vienna:20110105T100000\r\nDTEND;TZID=Europe/Vienna:20110105T110000', 'FREQ=WEEKLY', 'EXDATE;TZID=Europe/Vienna:20110112T100000\r\nEXDATE;TZID=Europe/Vienna:20270113T100000\r\n')
      .replace('END:VCALENDAR', [['20150107', '20270115'], ['20270120', '20150109']].map(([alt, neu]) => `BEGIN:VEVENT\r\nUID:s\r\nRECURRENCE-ID;TZID=Europe/Vienna:${alt}T100000\r\nDTSTART;TZID=Europe/Vienna:${neu}T100000\r\nDTEND;TZID=Europe/Vienna:${neu}T110000\r\nSUMMARY:Verlegt\r\nEND:VEVENT\r\n`).join('') + 'END:VCALENDAR');
    const [von, bis] = [new Date('2027-01-01'), new Date('2027-01-31')];
    const da = lesen(ics).bis(bis, von).filter((v) => +v.start <= +bis && +v.end > +von).sort((a, b) => +a.start - +b.start);
    expect(da.map((v) => `${v.start.toISOString().slice(0, 10)} ${v.title}`)).toEqual(['2027-01-06 S', '2027-01-15 Verlegt', '2027-01-27 S']);
    expect(da.every((v) => v.rid !== null)).toBe(true);
  });
  it('rechnet nicht alles seit dem Anfang aus', () => {
    expect(lesen(datei(ZEITEN[0], 'FREQ=DAILY')).bis(new Date('2027-02-01'), new Date('2027-01-01')).length).toBeLessThan(400);
  });
});

it('ein eigener Hinweis ist zu sehen — „kein Hinweis“ von Apple zählt nicht', () => {
  expect(alle(EINZELN)[0].wecker).toBe(true);
  expect(alle(EINZELN.replace('ACTION:DISPLAY', 'ACTION:NONE'))[0].wecker).toBeUndefined();
  expect(alle(SERIE)[0].wecker).toBeUndefined();
});
