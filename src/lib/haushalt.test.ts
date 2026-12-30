import type { Buchung } from '@/data/types';
import {
  abDiesemMal, alleVorkommen, alsCsv, betragIn, bilanz, endetVor, euro, jeKategorie, KATEGORIEN_VORGABE, kategorieVon, kategorieVorschlag, leseBetrag, leseKategorien, mitVorzeichen,
  alleMale, einMal, naechstesMal, nurDiesesMal, parseBuchung, parseImHaushalt, vorkommen,
} from './haushalt';

const b = (o: Partial<Buchung> = {}): Buchung => ({
  id: 'b', betrag: 1250, art: 'aus', titel: 'Billa', kategorie: 'lebensmittel', datum: '2026-12-05', rrule: null, bis: null, ausnahmen: {}, notiz: null, personId: null, listId: null, taskId: null,
  createdAt: '2026-12-05T10:00:00.000Z', deletedAt: null, ...o,
});
const tage = (x: Buchung, von: string, bis: string) => vorkommen(x, von, bis).map((v) => [v.tag, v.betrag]);
const heute = '2026-12-29';

describe('Beträge', () => {
  it('liest, was Leute tippen, und nichts anderes', () => {
    expect(['12,50', '12,5', '1.234,50 €', '12.90', '1.234', '800,-', '800', '0,05', '€ 7'].map(leseBetrag)).toEqual([1250, 1250, 123450, 1290, 123400, 80000, 80000, 5, 700]);
    expect(['', '0', 'zwölf', '12,345', '-5', '1,2,3', '999999999999'].map(leseBetrag)).toEqual(Array(7).fill(null));
  });
  it('schreibt sie auf Deutsch', () => {
    expect([euro(123456789), euro(80000, true), euro(1250, true), euro(-5), mitVorzeichen(1250, 'aus'), mitVorzeichen(200000, 'ein', true)]).toEqual(['1.234.567,89 €', '800 €', '12,50 €', '−0,05 €', '−12,50 €', '+2.000 €']);
  });
});

describe('Wiederkehrendes', () => {
  it('„am 31.“ bleibt am 31., auch nach dem Februar', () => {
    expect(tage(b({ datum: '2027-01-31', rrule: 'monthly' }), '2027-01-01', '2027-04-30').map(([t]) => t)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('ein Mal anders, ein Mal gar nicht, und das Ende zählt mit', () => {
    const s = b({ datum: '2026-10-01', rrule: 'monthly', bis: '2027-01-01', ausnahmen: { '2026-11-01': 900, '2026-12-01': null } });
    expect(tage(s, '2026-01-01', '2028-01-01')).toEqual([['2026-10-01', 1250], ['2026-11-01', 900], ['2027-01-01', 1250]]);
    expect(nurDiesesMal(s, '2026-11-01', 1250).ausnahmen).toEqual({ '2026-12-01': null });
  });
  it('das nächste Mal ab heute', () => {
    expect(naechstesMal(b({ datum: '2024-02-01', rrule: 'yearly' }), heute)?.tag).toBe('2027-02-01');
    expect(naechstesMal(b({ datum: '2030-02-01', rrule: 'monthly' }), heute)?.tag).toBe('2030-02-01');
    expect([naechstesMal(b(), heute), naechstesMal(b({ rrule: 'monthly', bis: '2026-12-10' }), heute)]).toEqual([null, null]);
  });
  it('ab jetzt anders: das Bisherige bleibt, der Soll-Tag auch', () => {
    const s = b({ datum: '2026-12-31', rrule: 'monthly', ausnahmen: { '2027-01-31': 1, '2027-02-28': 2, '2027-04-30': 4 } });
    const [feb] = vorkommen(s, '2027-02-01', '2027-02-28');
    const { patch, neu } = abDiesemMal(s, feb, { ...s, betrag: 2000, datum: '2027-02-28' });
    expect(patch).toEqual({ bis: '2027-02-27', ausnahmen: { '2027-01-31': 1 } });
    expect(tage({ ...s, ...neu! }, '2027-01-01', '2027-04-30')).toEqual([['2027-02-28', 2000], ['2027-03-31', 2000], ['2027-04-30', 4]]);
    // Beim ersten Mal entsteht keine zweite Serie.
    const erstes = abDiesemMal(s, { tag: '2026-12-31', soll: '2026-12-31' }, { ...s, betrag: 5 });
    expect([erstes.neu, erstes.patch.betrag]).toEqual([null, 5]);
    // Ein anderer Rhythmus: die alten Ausnahmen träfen die falschen Tage.
    expect(abDiesemMal(s, feb, { ...s, rrule: 'weekly' }).neu?.ausnahmen).toEqual({});
  });
  it('ab jetzt beenden', () => {
    const s = b({ datum: '2026-10-01', rrule: 'monthly', ausnahmen: { '2026-12-01': 3 } });
    expect(endetVor(s, '2026-12-01')).toEqual({ bis: '2026-11-30', ausnahmen: {} });
    expect(endetVor(s, '2026-10-01')).toBeNull();
  });
});

it('Bilanz und Kategorien; Gelöschtes zählt nicht, Fehlendes fällt ins Sonstige', () => {
  const alle = alleVorkommen([b(), b({ betrag: 200000, art: 'ein', kategorie: 'gehalt' }), b({ betrag: 300, kategorie: 'gibts-nicht' }), b({ deletedAt: 'x' }), b({ datum: '2026-11-30' })], '2026-12-01', '2026-12-31');
  expect(bilanz(alle)).toEqual({ ein: 200000, aus: 1550, rest: 198450 });
  const k = KATEGORIEN_VORGABE.map((x) => (x.id === 'wohnen' ? { ...x, budget: 90000 } : x));
  expect(jeKategorie(alle, k, 'aus', true).map((x) => [x.kategorie.id, x.summe])).toEqual([['lebensmittel', 1250], ['sonstiges', 300], ['wohnen', 0]]);
  // Eine Ausgabe-Kategorie an einer Einnahme passt nicht.
  expect(kategorieVon(k, { art: 'ein', kategorie: 'wohnen' }).id).toBe('einnahme');
});

it('Kategorien aus dem Backup: Unlesbares weg, die Auffangbecken immer da', () => {
  expect(leseKategorien(null)).toBe(KATEGORIEN_VORGABE);
  expect(leseKategorien([{ id: 'a', name: 'Hund', art: 'aus', budget: -3 }, { id: 'a', name: 'Doppelt' }, { name: 'x' }]).map((k) => [k.id, k.budget])).toEqual([['a', null], ['sonstiges', null], ['einnahme', null]]);
});

it('schlägt vor, was es beim letzten Mal war, sonst nach Stichwort', () => {
  const k = [...KATEGORIEN_VORGABE, { id: 'hund', name: 'Hund', icon: 'punkte', art: 'aus' as const, budget: null }];
  const frueher = [b({ titel: 'Billa Plus', kategorie: 'geschenke' }), b({ titel: 'Fressnapf', kategorie: 'hund' })];
  expect(['billa', 'fressnapf', 'Futter für Hund', 'Miete', 'Irgendwas', 'ÖBB nach Graz', 'Café Central', 'Medikamente'].map((t) => kategorieVorschlag(t, 'aus', frueher, k))).toEqual(['geschenke', 'hund', 'hund', 'wohnen', 'sonstiges', 'mobilitaet', 'essen', 'gesundheit']);
  expect(kategorieVorschlag('Gehalt', 'ein', [], k)).toBe('gehalt');
});

describe('aus einer Zeile', () => {
  const lies = (t: string) => {
    const x = parseBuchung(t, heute);
    return x && [x.art === 'ein' ? x.betrag : -x.betrag, x.titel, x.datum, x.rrule];
  };
  it.each([
    ['12,50 Billa', [-1250, 'Billa', heute, null]],
    ['Billa 23,40 bezahlt', [-2340, 'Billa', heute, null]],
    ['50 € tanken gestern', [-5000, 'tanken', '2026-12-28', null]],
    ['€ 7 Kaffee', [-700, 'Kaffee', heute, null]],
    ['1.234,50 € Laptop am 3.12.', [-123450, 'Laptop', '2026-12-03', null]],
    ['800 € Miete jeden Monat am 1.', [-80000, 'Miete', '2027-01-01', 'monthly']],
    ['+2000 € Gehalt', [200000, 'Gehalt', heute, null]],
    ['Gehalt 2.000 Euro', [200000, 'Gehalt', heute, null]],
    ['20 € beim Wirt ausgegeben', [-2000, 'Wirt', heute, null]],
    ['15 €', [-1500, 'Ausgabe', heute, null]],
    ['Kino 11,90 letzten Freitag', [-1190, 'Kino', '2026-12-25', null]],
  ])('%s', (t, soll) => expect(lies(t)).toEqual(soll));

  it.each([
    'Rechnung 120 € überweisen', 'Anna 20 € zurückgeben', '1,50 m Kabel', '2,50 kg Mehl', 'Zahnarzt 9:30', 'Milch', '12,50', 'Zahle 50 € an Anna', 'Angebot bis 500 € bis Freitag',
    'Was kostet 12 €?', '10 € oder 20 € Schein', 'Raum 3.12', 'Version 1.98.0', 'Treffen 5 € um 18 Uhr', 'Verschieb 50 € Miete',
  ])('keine Buchung: %s', (t) => expect(parseBuchung(t, heute)).toBeNull());

  it('ein Betrag in einem Aufgabentitel', () => {
    expect(betragIn('Rechnung 120 € überweisen')).toEqual({ cent: 12000, vorzeichen: '', mitWaehrung: true, ohne: 'Rechnung überweisen' });
  });
});

it('CSV: Strichpunkt, Komma, keine Formeln', () => {
  const csv = alsCsv(alleVorkommen([b({ titel: '=1+1;"x"', personId: 'p', notiz: 'a\nb' })], '2026-12-01', '2026-12-31'), { kategorie: () => 'Lebensmittel', person: () => 'Anna', liste: () => undefined });
  expect(csv).toBe('\uFEFFDatum;Titel;Kategorie;Betrag;Person;Projekt;Notiz\r\n05.12.2026;"\'=1+1;""x""";Lebensmittel;-12,50;Anna;;"a\nb"\r\n');
});

it('alle Male: gleicher Takt behält Ausnahmen und den Soll-Tag, ein neuer nicht', () => {
  const s = b({ datum: '2026-02-31', rrule: 'monthly', ausnahmen: { '2026-03-31': 1 } });
  const { id: _i, createdAt: _c, deletedAt: _d, ausnahmen: _a, ...f } = s;
  expect(alleMale(s, { ...f, datum: '2026-02-28', titel: 'Neu' })).toEqual({ ...f, titel: 'Neu', datum: '2026-02-31' });
  expect(alleMale(s, { ...f, datum: '2026-02-28', rrule: 'weekly' })).toMatchObject({ ausnahmen: {}, rrule: 'weekly' });
});
it('das eine Mal für die Suche: das nächste, sonst das letzte', () => {
  expect(einMal(b({ datum: '2026-01-01', rrule: 'monthly' }), heute)?.tag).toBe('2027-01-01');
  expect(einMal(b({ datum: '2026-01-01', rrule: 'monthly', bis: '2026-03-15' }), heute)?.tag).toBe('2026-03-01');
  expect(einMal(b(), heute)?.tag).toBe('2026-12-05');
});
it('im Haushaltsbuch genügt die nackte Zahl, aber nur vorn oder hinten', () => {
  const l = (t: string) => {
    const x = parseImHaushalt(t, heute);
    return x && [x.titel, x.betrag, x.art];
  };
  expect(['Billa 12', '12 Billa', '12,5 Billa', '+50 Flohmarkt', 'Billa 12 €', 'Billa'].map(l)).toEqual([['Billa', 1200, 'aus'], ['Billa', 1200, 'aus'], ['Billa', 1250, 'aus'], ['Flohmarkt', 5000, 'ein'], ['Billa', 1200, 'aus'], null]);
});
