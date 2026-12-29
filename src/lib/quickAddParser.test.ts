// quickAddParser.test.ts — Fahrplan M3: „morgen", „mo/di/…", „15.8.",
// „jeden montag", „9 uhr", „9:30" und Kombinationen.
import { parseQuickAdd } from './quickAddParser';

// 2026-07-03 ist ein Freitag.
const TODAY = '2026-07-03';

describe('parseQuickAdd', () => {
  it('„Milch morgen" → Titel + morgiges Datum', () => {
    expect(parseQuickAdd('Milch morgen', TODAY)).toMatchObject({
      title: 'Milch',
      dueDate: '2026-07-04',
      dueTime: null,
      rrule: null,
      tags: [],
    });
  });

  it('„Miete am 1. jeden monat" → monatlich am nächsten 1.', () => {
    expect(parseQuickAdd('Miete am 1. jeden monat', TODAY)).toMatchObject({
      title: 'Miete',
      dueDate: '2026-08-01',
      dueTime: null,
      rrule: 'monthly',
      tags: [],
    });
  });

  it('„Anruf mo 9:00" → nächster Montag mit Uhrzeit', () => {
    expect(parseQuickAdd('Anruf mo 9:00', TODAY)).toMatchObject({
      title: 'Anruf',
      dueDate: '2026-07-06',
      dueTime: '09:00',
      rrule: null,
      tags: [],
    });
  });

  it('„Zahnarzt 15.8." → nächstes Vorkommen des Datums', () => {
    expect(parseQuickAdd('Zahnarzt 15.8.', TODAY)).toMatchObject({
      title: 'Zahnarzt',
      dueDate: '2026-08-15',
      dueTime: null,
      rrule: null,
      tags: [],
    });
  });

  it('vergangenes Datum rutscht ins nächste Jahr', () => {
    expect(parseQuickAdd('Geburtstag 1.3.', TODAY).dueDate).toBe('2027-03-01');
  });

  it('Datum mit Jahr bleibt exakt', () => {
    expect(parseQuickAdd('TÜV 15.08.2027', TODAY).dueDate).toBe('2027-08-15');
  });

  it('„jeden montag Sport" → wöchentlich, nächster Montag', () => {
    expect(parseQuickAdd('jeden montag Sport', TODAY)).toMatchObject({
      title: 'Sport',
      dueDate: '2026-07-06',
      dueTime: null,
      rrule: 'weekly',
      tags: [],
    });
  });

  it('„Gießen jeden tag" → täglich ab heute', () => {
    expect(parseQuickAdd('Gießen jeden tag', TODAY)).toMatchObject({
      title: 'Gießen',
      dueDate: TODAY,
      dueTime: null,
      rrule: 'daily',
      tags: [],
    });
  });

  it('„Standup werktags 9 uhr" → werktags mit Uhrzeit', () => {
    expect(parseQuickAdd('Standup werktags 9 uhr', TODAY)).toMatchObject({
      title: 'Standup',
      dueDate: TODAY,
      dueTime: '09:00',
      rrule: 'weekdays',
      tags: [],
    });
  });

  it('„Meeting um 14:30" → Uhrzeit ohne Datum = heute', () => {
    expect(parseQuickAdd('Meeting um 14:30', TODAY)).toMatchObject({
      title: 'Meeting',
      dueDate: TODAY,
      dueTime: '14:30',
      rrule: null,
      tags: [],
    });
  });

  it('deutsche Punkt-Uhrzeit „9.30 uhr" → 09:30 (nicht im Titel)', () => {
    expect(parseQuickAdd('Anruf 9.30 uhr', TODAY)).toMatchObject({
      title: 'Anruf', dueDate: TODAY, dueTime: '09:30', rrule: null, tags: [],
    });
    expect(parseQuickAdd('Sport 18.00 uhr', TODAY).dueTime).toBe('18:00');
  });

  it('Datum und Punkt-Uhrzeit kollidieren nicht („15.8. um 9 uhr")', () => {
    const r = parseQuickAdd('Zahnarzt am 15.8. um 9 uhr', TODAY);
    expect(r.dueDate).toBe('2026-08-15');
    expect(r.dueTime).toBe('09:00');
  });

  it('ungültige Uhrzeit bleibt im Titel stehen statt zu verschwinden', () => {
    expect(parseQuickAdd('X 25 uhr', TODAY)).toMatchObject({
      title: 'X 25 uhr', dueDate: null, dueTime: null, rrule: null, tags: [],
    });
    expect(parseQuickAdd('Y 9:70', TODAY).title).toBe('Y 9:70');
  });

  it('„übermorgen Paket abholen"', () => {
    expect(parseQuickAdd('übermorgen Paket abholen', TODAY)).toMatchObject({
      title: 'Paket abholen',
      dueDate: '2026-07-05',
      dueTime: null,
      rrule: null,
      tags: [],
    });
  });

  it('Wochentag heute (Freitag „fr") → nächste Woche, nicht heute', () => {
    expect(parseQuickAdd('Wochenbericht fr', TODAY).dueDate).toBe('2026-07-10');
  });

  it('„Morgenroutine" bleibt unangetastet (kein \\b-Fehltreffer in Wörtern)', () => {
    expect(parseQuickAdd('Morgenroutine planen', TODAY)).toMatchObject({
      title: 'Morgenroutine planen',
      dueDate: null,
      dueTime: null,
      rrule: null,
      tags: [],
    });
  });

  it('ohne erkannte Teile: alles bleibt Titel', () => {
    expect(parseQuickAdd('Blumen kaufen', TODAY)).toMatchObject({
      title: 'Blumen kaufen',
      dueDate: null,
      dueTime: null,
      rrule: null,
      tags: [],
    });
  });

  it('#tags werden erkannt, normalisiert und aus dem Titel entfernt', () => {
    expect(parseQuickAdd('Angebot schreiben #Arbeit #dringend morgen', TODAY)).toMatchObject({
      title: 'Angebot schreiben',
      dueDate: '2026-07-04',
      dueTime: null,
      rrule: null,
      tags: ['arbeit', 'dringend'],
    });
  });

  it('ungültige Uhrzeit (25:00) wird ignoriert', () => {
    const r = parseQuickAdd('Test 25:99', TODAY);
    expect(r.dueTime).toBeNull();
  });

  // TODAY = Freitag, 3. Juli 2026
  it('relative Spannen: „in N tagen/wochen/monaten"', () => {
    expect(parseQuickAdd('Zähler ablesen in 3 wochen', TODAY).dueDate).toBe('2026-07-24');
    expect(parseQuickAdd('Paket in 2 tagen', TODAY).dueDate).toBe('2026-07-05');
    expect(parseQuickAdd('Miete prüfen in 1 monat', TODAY).dueDate).toBe('2026-08-03');
    expect(parseQuickAdd('TÜV in 1 jahr', TODAY).dueDate).toBe('2027-07-03');
    expect(parseQuickAdd('Zähler ablesen in 3 wochen', TODAY).title).toBe('Zähler ablesen');
  });

  it('„ende des monats" → letzter Tag des Monats', () => {
    expect(parseQuickAdd('Bericht ende des monats', TODAY).dueDate).toBe('2026-07-31');
    expect(parseQuickAdd('Abrechnung monatsende', TODAY).dueDate).toBe('2026-07-31');
  });

  it('„nächste woche" → Montag, „nächsten monat" → der 1., „wochenende" → Samstag', () => {
    expect(parseQuickAdd('Zahnarzt nächste woche', TODAY).dueDate).toBe('2026-07-06');
    expect(parseQuickAdd('Kündigung nächsten monat', TODAY).dueDate).toBe('2026-08-01');
    expect(parseQuickAdd('Grillen am wochenende', TODAY).dueDate).toBe('2026-07-04');
  });
});

describe('Daten, die es nicht gibt', () => {
  const p = (s: string, heute = '2027-01-31') => parseQuickAdd(s, heute);
  it('„am 30.“ am 31. Jänner überspringt den Februar', () => {
    expect(p('Miete am 30.').dueDate).toBe('2027-03-30');
    expect(p('Miete am 31.').dueDate).toBe('2027-01-31');
  });
  it('ein unmögliches Datum bleibt im Titel, statt still zu wandern', () => {
    expect(p('Abgabe 31.2.')).toMatchObject({ title: 'Abgabe 31.2.', dueDate: null });
    expect(p('Teil 45.13. bestellen')).toMatchObject({ title: 'Teil 45.13. bestellen', dueDate: null });
    expect(p('Fest am 29.2.').dueDate).toBe('2028-02-29');
    expect(p('Fest 29.2.2027').dueDate).toBeNull();
  });
});

describe('„so“ ist meistens ein Wort', () => {
  const p = (s: string) => parseQuickAdd(s, '2026-12-28'); // Montag
  it.each(['Rechnung so schnell wie möglich zahlen', 'So machen wir das', 'es so lassen'])('%s', (s) => {
    expect(p(s)).toMatchObject({ title: s, dueDate: null });
  });
  it.each([
    ['Brunch am so', 'Brunch', null],
    ['Brunch so 10:30', 'Brunch', '10:30'],
    ['Brunch so um 10 uhr', 'Brunch', '10:00'],
    ['Brunch So', 'Brunch', null],
    ['Brunch jeden so', 'Brunch', null],
    ['Essen so abend', 'Essen', null],
  ])('%s', (s, title, dueTime) => {
    expect(p(s)).toMatchObject({ title, dueTime, dueDate: '2027-01-03' });
  });
});

describe('Abend', () => {
  const p = (s: string) => parseQuickAdd(s, '2026-12-28');
  it('nimmt den Abend aus dem Titel und merkt ihn sich', () => {
    expect(p('Fenster putzen heute Abend')).toMatchObject({ title: 'Fenster putzen', dueDate: '2026-12-28', evening: true, dueTime: null });
    expect(p('Freitagabend Anna anrufen')).toMatchObject({ title: 'Anna anrufen', dueDate: '2027-01-01', evening: true });
  });
  it('mit Uhrzeit zählt die Uhrzeit — abends', () => {
    expect(p('Anna anrufen morgen Abend 8 Uhr')).toMatchObject({ title: 'Anna anrufen', dueTime: '20:00', evening: false });
    expect(p('Kino morgen Abend 20:15')).toMatchObject({ dueTime: '20:15' });
  });
  it('„Abendessen“ ist kein Abend', () => {
    expect(p('Abendessen morgen')).toMatchObject({ title: 'Abendessen', evening: false });
  });
});

describe('Wiederholungen in eigenen Abständen', () => {
  // Montag, 28.12.2026
  const p = (s: string) => parseQuickAdd(s, '2026-12-28');
  it.each([
    ['Blumen gießen alle 3 Tage', 'Blumen gießen', 'every:3d', '2026-12-28'],
    ['Bettwäsche alle zwei Wochen', 'Bettwäsche', 'every:2w', '2026-12-28'],
    ['Altpapier alle 2 Wochen am Freitag', 'Altpapier', 'every:2w', '2027-01-01'],
    ['Putzen jede zweite Woche', 'Putzen', 'every:2w', '2026-12-28'],
    ['Filter wechseln alle 6 Monate nach Erledigen', 'Filter wechseln', 'after:6m', '2026-12-28'],
    ['Training jeden Mo und Do', 'Training', 'wd:1,4', '2026-12-31'],
    ['Training jeden Montag, Mittwoch und Freitag 18 Uhr', 'Training', 'wd:1,3,5', '2026-12-30'],
    ['Müll dienstags', 'Müll', 'weekly', '2026-12-29'],
    ['Lauf dienstags und samstags', 'Lauf', 'wd:2,6', '2026-12-29'],
    ['Yoga jeden Montag', 'Yoga', 'weekly', '2027-01-04'],
  ])('%s', (s, title, rrule, dueDate) => {
    expect(p(s)).toMatchObject({ title, rrule, dueDate });
  });
  it.each(['Brot für alle Tage kaufen', 'Montagsrunde vorbereiten', 'alle 0 Tage'])('„%s“ ist keine Wiederholung', (s) => {
    expect(p(s)).toMatchObject({ title: s, rrule: null });
  });
});
