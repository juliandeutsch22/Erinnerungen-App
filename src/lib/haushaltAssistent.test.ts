import type { Buchung } from '@/data/types';

import { KATEGORIEN_VORGABE } from './haushalt';
import {
  type BuchungAenderung, buchungKuerzel, buchungSchritt, describeBuchungAenderung, describeEintrag, findeBuchungKuerzel, type HaushaltStand, haushaltSuchen, haushaltUeberblick, mitKategorie, neueBuchungAus,
} from './haushaltAssistent';

const b = (o: Partial<Buchung> = {}): Buchung => ({
  id: 'aaaa111111', betrag: 80000, art: 'aus', titel: 'Miete', kategorie: 'wohnen', datum: '2026-01-01', rrule: 'monthly', bis: null, ausnahmen: {}, notiz: null, personId: null, listId: null, taskId: null,
  createdAt: '2026-01-01T10:00:00.000Z', deletedAt: null, ...o,
});
const stand = (...buchungen: Buchung[]): HaushaltStand => ({ kategorien: KATEGORIEN_VORGABE, buchungen });
const heute = '2026-12-29';
const namen = { person: (id: string) => (id === 'p' ? 'Anna' : undefined), liste: (id: string) => (id === 'l' ? 'Umzug' : undefined) };
const c = (o: Partial<BuchungAenderung>): BuchungAenderung => ({ handle: 'B-111111', ...o });
const schritt = (o: Partial<BuchungAenderung>, x = b()) => buchungSchritt(x, c(o), stand(x), heute, {});

describe('ein neuer Eintrag', () => {
  it('Euro werden Cent, ohne Tag gilt heute, die Kategorie kommt vom Namen oder vom Titel', () => {
    const n = { titel: 'Billa', betrag: 12.35, art: 'ausgabe' } as const;
    expect(neueBuchungAus(n, stand(), heute, { listId: 'l' })).toMatchObject({ betrag: 1235, art: 'aus', datum: heute, kategorie: 'lebensmittel', rrule: null, bis: null, listId: 'l' });
    expect(neueBuchungAus({ ...n, kategorie: 'freizeit' }, stand(), heute, {}).kategorie).toBe('freizeit');
    expect(mitKategorie(n, stand()).kategorie).toBe('Lebensmittel');
    expect(mitKategorie({ ...n, titel: 'xy', art: 'einnahme' }, stand()).kategorie).toBe('Sonstige Einnahmen');
  });
  it('19,99 bleibt 19,99 und „nach Erledigung“ gibt es bei Geld nicht', () => {
    expect(neueBuchungAus({ titel: 'x', betrag: 19.99, art: 'ausgabe', wiederholung: 'after:3d' }, stand(), heute, {})).toMatchObject({ betrag: 1999, rrule: null });
  });
  it('steht ganz auf der Karte', () => {
    expect(describeEintrag({ titel: 'Netflix', betrag: 12.99, art: 'ausgabe', datum: '2027-01-05', kategorie: 'Verträge und Abos', wiederholung: 'monthly', wiederholung_bis: '2027-12-31', person: 'Anna' }, (d) => d)).toBe(
      '−12,99 € · 2027-01-05 · Verträge und Abos · Monatlich bis 2027-12-31 · Person: Anna',
    );
  });
});

describe('an einer Serie', () => {
  it('ein neuer Betrag gilt ab dem nächsten Mal, nie rückwirkend', () => {
    expect(schritt({ betrag: 850 })).toMatchObject({ was: 'ab', v: { tag: '2027-01-01' }, felder: { betrag: 85000, datum: '2027-01-01', rrule: 'monthly', kategorie: 'wohnen' } });
    expect(schritt({ betrag: 850, ab: '2027-03-01' })).toMatchObject({ was: 'ab', v: { tag: '2027-03-01' } });
  });
  it('Titel und Kategorie gelten für alle Male', () => {
    expect(schritt({ titel: 'Miete Wien', kategorie: 'sonstiges' })).toMatchObject({ was: 'patch', patch: { titel: 'Miete Wien', kategorie: 'sonstiges', datum: '2026-01-01', betrag: 80000 } });
  });
  it('nur ein Mal: anderer Betrag, entfällt, oder ganz anders', () => {
    expect(schritt({ nur_am: '2026-12-01', betrag: 900 })).toEqual({ was: 'mal', tag: '2026-12-01', betrag: 90000 });
    expect(schritt({ nur_am: '2026-12-01', papierkorb: true })).toEqual({ was: 'mal', tag: '2026-12-01', betrag: null });
    expect(schritt({ nur_am: '2026-12-01', datum: '2026-12-03' })).toMatchObject({ was: 'malAnders', tag: '2026-12-01', felder: { datum: '2026-12-03', betrag: 80000 } });
    expect(schritt({ nur_am: '2026-12-02', betrag: 900 })).toBeNull();
  });
  it('beenden lässt das Bisherige stehen, „weg damit“ meint die ganze Serie', () => {
    expect(schritt({ papierkorb: true, ab: '2027-03-01' })).toEqual({ was: 'beenden', tag: '2027-03-01' });
    expect(schritt({ wiederholung: null })).toEqual({ was: 'beenden', tag: '2027-01-01' });
    expect(schritt({ papierkorb: true })).toMatchObject({ was: 'patch', patch: { deletedAt: expect.any(String) } });
    expect(schritt({ betrag: 1 }, b({ bis: '2026-06-01' }))).toBeNull();
  });
  it('ein anderer Tag im Monat zählt diesen Monat nicht doppelt und lässt keinen aus', () => {
    const am = (heute_: string, datum: string) => {
      const s = buchungSchritt(b(), c({ datum }), stand(b()), heute_, {});
      return s?.was === 'ab' ? s.felder.datum : s;
    };
    expect(am('2027-01-02', '2027-01-05')).toBe('2027-02-05');
    expect(am('2027-01-02', '2027-01-28')).toBe('2027-01-28');
    expect(am('2027-01-02', '2027-02-05')).toBe('2027-02-05');
  });
  it('sagt auf der Karte, für welche Male es gilt', () => {
    const d = (o: Partial<BuchungAenderung>, serie = true) => describeBuchungAenderung(c({ bezug: { id: 'x', titel: 'Miete', serie }, ...o }), (x) => x);
    expect([d({ betrag: 850 }), d({ betrag: 850 }, false), d({ nur_am: '2026-12-01', papierkorb: true }), d({ ab: '2027-03-01', papierkorb: true }), d({ papierkorb: true }), d({ papierkorb: true }, false), d({ wiederholung: null }), d({ titel: 'A' })]).toEqual([
      'ab jetzt · Betrag 850 €', 'Betrag 850 €', 'nur am 2026-12-01 · entfällt', 'ab 2027-03-01 · nicht mehr wiederholen', 'ganze Serie · in den Papierkorb', 'in den Papierkorb', 'ab jetzt · nicht mehr wiederholen', 'umbenennen in „A“',
    ]);
  });
});

it('ein einzelner Eintrag: nur Genanntes ändert sich, bei anderer Richtung passt die Kategorie wieder', () => {
  const x = b({ rrule: null, titel: 'Billa', kategorie: 'lebensmittel', notiz: 'bar', personId: 'p' });
  expect(schritt({ betrag: 10 }, x)).toMatchObject({ was: 'patch', patch: { betrag: 1000, kategorie: 'lebensmittel', notiz: 'bar', personId: 'p', datum: '2026-01-01' } });
  expect(schritt({ art: 'einnahme', notiz: null }, x)).toMatchObject({ patch: { art: 'ein', kategorie: 'einnahme', notiz: null } });
});

describe('was er zu sehen bekommt', () => {
  const alle = stand(
    b(),
    b({ id: 'bbbb222222', titel: 'Gehalt', art: 'ein', kategorie: 'gehalt', betrag: 210000, datum: '2026-12-31' }),
    b({ id: 'cccc333333', titel: 'Billa', kategorie: 'lebensmittel', betrag: 4210, datum: '2026-12-05', rrule: null, personId: 'p', listId: 'l' }),
    b({ id: 'dddd444444', titel: 'Alt', betrag: 1, rrule: null, datum: '2026-12-01', deletedAt: 'x' }),
  );
  it('Kürzel sind eindeutig oder keine; Gelöschtes hat keines', () => {
    expect(buchungKuerzel('cccc333333')).toBe('B-333333');
    expect(findeBuchungKuerzel('b-333333', alle.buchungen)?.titel).toBe('Billa');
    expect([findeBuchungKuerzel('B-444444', alle.buchungen), findeBuchungKuerzel('B-333333', [...alle.buchungen, b({ id: 'x333333' })])]).toEqual([null, null]);
  });
  it('der Überblick: Summen des Monats und was regelmäßig kommt', () => {
    const t = haushaltUeberblick(alle, heute, namen);
    expect(t).toContain('Einnahmen 2.100 €, Ausgaben 842,10 €, übrig 1.257,90 €');
    expect(t).toContain('[B-111111] 1.1.2027 Miete −800 €');
    expect(t).not.toContain('Billa');
  });
  it('das Werkzeug rechnet selbst, auch je Monat, und grenzt ein', () => {
    const t = haushaltSuchen({ von: '2026-11-01', bis: '2026-12-31' }, alle, heute, namen);
    expect(t).toContain('4 Einträge: Einnahmen 2.100 €, Ausgaben 1.642,10 €');
    expect(t).toContain('Davon bis heute: Einnahmen 0 €, Ausgaben 1.642,10 €');
    expect(t).toContain('2026-11 (Einnahmen 0 €, Ausgaben 800 €');
    expect(t).toContain('Anna · Liste „Umzug“');
    expect(haushaltSuchen({ person: 'anna' }, alle, heute, namen)).toContain('1 Eintrag: Einnahmen 0 €, Ausgaben 42,10 €');
    expect(haushaltSuchen({ kategorie: 'Reisen' }, alle, heute, namen)).toContain('gibt es nicht. Vorhanden: Lebensmittel');
    expect(haushaltSuchen({ text: 'nichts' }, alle, heute, namen)).toBe('Keine Einträge vom 1.12.2026 bis 31.12.2026.');
  });
});
