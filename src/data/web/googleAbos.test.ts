// Google-Kalender: eine ganze Datei zerlegen, und der Abgleich gegen einen Server,
// der sich verhält wie functions/src/google.ts (den echten prüft server-pruefen.mjs).
import 'fake-indexeddb/auto';

import { googleDazu, googleEntfernen, googleLaden, googleRunde, googleTermine, type GoogleRufen } from './googleAbos';
import { feedLesen } from './googleFeed';
import { useGoogle } from './googleTyp';
import { setzeKonto } from './idb';

const ZONE = 'BEGIN:VTIMEZONE\r\nTZID:Europe/Vienna\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nDTSTART:19700329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n';
const ev = (uid: string, titel: string, mehr: string) => `BEGIN:VEVENT\r\n${mehr}DTSTAMP:20261229T080000Z\r\nUID:${uid}\r\nSUMMARY:${titel}\r\nEND:VEVENT\r\n`;
const datei = (...events: string[]) => `BEGIN:VCALENDAR\r\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\r\nX-WR-CALNAME:ich@gmail.example\r\n${ZONE}${events.join('')}END:VCALENDAR\r\n`;
const am = (h: string, tag = '20270112') => `DTSTART:${tag}T${h}0000Z\r\nDTEND:${tag}T${h}3000Z\r\n`;
const VON = new Date('2027-01-01T00:00:00Z');
const BIS = new Date('2027-01-31T00:00:00Z');
const titel = (f: ReturnType<typeof feedLesen>, von = VON, bis = BIS) => f.im(von, bis).map((v) => `${v.start.toISOString().slice(5, 16)} ${v.title}`);

describe('eine ganze Datei', () => {
  it('Einzelnes, Ganztägiges, Serie mit verschobenem und gestrichenem Mal', () => {
    const f = feedLesen(
      datei(
        ev('a', 'Zahnarzt', am('09')),
        ev('alt', 'Längst vorbei', am('09', '20190112')),
        ev('s', 'Yoga', 'DTSTART;TZID=Europe/Vienna:20270105T180000\r\nDTEND;TZID=Europe/Vienna:20270105T190000\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nEXDATE;TZID=Europe/Vienna:20270119T180000\r\n'),
        ev('s', 'Yoga verlegt', 'DTSTART;TZID=Europe/Vienna:20270113T200000\r\nDTEND;TZID=Europe/Vienna:20270113T210000\r\nRECURRENCE-ID;TZID=Europe/Vienna:20270112T180000\r\n'),
      ),
      'ich@gmail.example',
    );
    expect(f.zahl).toBe(3);
    expect(titel(f)).toEqual(['01-05T17:00 Yoga', '01-12T09:00 Zahnarzt', '01-13T19:00 Yoga verlegt', '01-26T17:00 Yoga']);
    expect(titel(f, new Date('2019-01-01'), new Date('2019-02-01'))).toEqual(['01-12T09:00 Längst vorbei']);
  });
  it('mehrtägig über den Rand, und eine Dauer statt eines Endes', () => {
    const f = feedLesen(datei(ev('u', 'Urlaub', 'DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20270103\r\n'), ev('d', 'Lang', 'DTSTART:20261220T100000Z\r\nDURATION:P20D\r\n')), '');
    expect(f.im(VON, BIS).map((v) => v.title).sort()).toEqual(['Lang', 'Urlaub']);
  });
  it('umbrochene Zeilen, Abgelehntes, Abgesagtes und Kaputtes', () => {
    const f = feedLesen(
      datei(
        ev('lang', 'Ein sehr lan\r\n ger Titel', am('08')),
        ev('nein', 'Abgelehnt', `${am('09')}ATTENDEE;PARTSTAT=DECLINED:mailto:ich@gmail.example\r\n`),
        ev('weg', 'Abgesagt', `${am('10')}STATUS:CANCELLED\r\n`),
        ev('kaputt', 'Kaputt', 'DTSTART:Unsinn\r\n'),
        ev('wecker', 'Mit Wecker', `${am('11')}BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT10M\r\nEND:VALARM\r\n`),
      ),
      'ich@gmail.example',
    );
    expect(titel(f)).toEqual(['01-12T08:00 Ein sehr langer Titel', '01-12T11:00 Mit Wecker']);
  });
});

class Google {
  da: { id: string; von: string; name: string }[] = [];
  texte: Record<string, string> = {};
  fehler: string | null = null;
  weg = false;
  geholt = 0;
  rufe: GoogleRufen = async (roh) => {
    if (this.weg) throw new Error('kein Netz');
    const d = roh as Record<string, any>;
    const aus = (x: object) => structuredClone(x) as never;
    if (d.was === 'liste') return aus({ kalender: this.da });
    if (d.was === 'dazu') {
      if (!d.adresse.startsWith('https://')) return aus({ fehler: 'form' });
      const name = d.adresse.slice(8);
      if (!this.texte[name]) return aus({ fehler: 'adresse' });
      if (!this.da.some((k) => k.id === name)) this.da.push({ id: name, von: 'ich@gmail.example', name });
      return aus({ kalender: this.da, neu: name });
    }
    if (d.was === 'weg') return aus({ kalender: (this.da = this.da.filter((k) => k.id !== d.id)) });
    if (this.fehler) return aus({ fehler: this.fehler });
    const ics = this.texte[d.id];
    if (d.marke === `m${ics.length}`) return aus({ gleich: true });
    this.geholt += 1;
    return aus({ marke: `m${ics.length}`, ics });
  };
}

describe('Abgleich', () => {
  let g: Google;
  const liste = async (ohne: string[] = []) => (await googleTermine(VON, BIS, ohne)).map((t) => t.title);
  let nr = 0;
  beforeEach(async () => {
    await setzeKonto(`g${(nr += 1)}`);
    await googleLaden();
    g = new Google();
    g.texte = { privat: datei(ev('a', 'Zahnarzt', am('09'))), arbeit: datei(ev('a', 'Zahnarzt', am('09')), ev('b', 'Stehung', am('10'))) };
  });

  it('verbinden, holen, und nur Neues noch einmal', async () => {
    expect(await googleDazu(g.rufe, 'https://privat')).toBeNull();
    await googleRunde(g.rufe);
    expect(await liste()).toEqual(['Zahnarzt']);
    expect(useGoogle.getState().kalender[0]).toMatchObject({ zahl: 1, problem: null });
    await googleRunde(g.rufe);
    expect(g.geholt).toBe(1);
    g.texte.privat = datei(ev('c', 'Etwas ganz Neues', am('12')));
    await googleRunde(g.rufe);
    expect(await liste()).toEqual(['Etwas ganz Neues']);
  });
  it('derselbe Termin in zwei Kalendern hat zwei Schlüssel; ausgeblendet bleibt weg', async () => {
    await googleDazu(g.rufe, 'https://privat');
    await googleDazu(g.rufe, 'https://arbeit');
    await googleRunde(g.rufe);
    const da = await googleTermine(VON, BIS);
    expect(new Set(da.map((t) => t.key)).size).toBe(3);
    expect(await liste(['arbeit'])).toEqual(['Zahnarzt']);
  });
  it('Falsches sagt, was fehlt', async () => {
    expect(await googleDazu(g.rufe, 'gmail.com')).toMatch(/keine Kalenderadresse/);
    expect(await googleDazu(g.rufe, 'https://unbekannt')).toMatch(/kennt diese Adresse nicht/);
    g.weg = true;
    expect(await googleDazu(g.rufe, 'https://privat')).toMatch(/Server/);
    expect(useGoogle.getState().kalender).toEqual([]);
  });
  it('Störung und zurückgesetzte Adresse: die Kopie bleibt, das Problem steht dran', async () => {
    await googleDazu(g.rufe, 'https://privat');
    await googleRunde(g.rufe);
    g.weg = true;
    await googleRunde(g.rufe);
    expect(useGoogle.getState().kalender[0].problem).toBe('netz');
    g.weg = false;
    g.fehler = 'adresse';
    await googleRunde(g.rufe);
    expect(useGoogle.getState().kalender[0].problem).toBe('adresse');
    expect(await liste()).toEqual(['Zahnarzt']);
    g.fehler = null;
    await googleDazu(g.rufe, 'https://privat');
    expect(useGoogle.getState().kalender[0].problem).toBeNull();
  });
  it('entfernen: auch von einem anderen Gerät aus, und nicht ohne Server', async () => {
    await googleDazu(g.rufe, 'https://privat');
    await googleDazu(g.rufe, 'https://arbeit');
    await googleRunde(g.rufe);
    g.da = g.da.filter((k) => k.id !== 'arbeit');
    await googleRunde(g.rufe);
    expect(await liste()).toEqual(['Zahnarzt']);
    g.weg = true;
    expect(await googleEntfernen(g.rufe, 'privat')).toBe(false);
    expect(await liste()).toEqual(['Zahnarzt']);
    g.weg = false;
    expect(await googleEntfernen(g.rufe, 'privat')).toBe(true);
    expect(await liste()).toEqual([]);
  });
});
