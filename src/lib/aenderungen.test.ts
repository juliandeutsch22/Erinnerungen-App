// aenderungen.test.ts — was aus Termin und Notiz nach einer Änderung wird.
import type { Note } from '@/data/types';

import { describeNotizAenderung, describeTerminAenderung, findeNotizKuerzel, findeTerminKuerzel, notizText, type SichtTermin, terminEntwurf, terminKuerzel, terminWann } from './aenderungen';
import { buildEventDraft, type EventDraft } from './deviceCalendar';
import { endeAb } from './terminZeit';

const d = (t: string) => new Date(`${t}:00`);
const termin = (start: string, end: string, allDay = false): EventDraft => ({ title: 'T', notes: 'alt', location: 'Wien', allDay, start: d(start), end: d(end) });
const neu = (t: EventDraft, c: object) => {
  const n = terminEntwurf(t, { handle: 'T-x', ...c });
  const s = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
  return [s(n.start), s(n.end), n.allDay];
};

describe('terminEntwurf', () => {
  const arzt = termin('2026-07-28T15:00', '2026-07-28T16:30');

  it('neuer Tag: Uhrzeit und Dauer bleiben', () => {
    expect(neu(arzt, { datum: '2026-07-30' })).toEqual(['2026-07-30T15:00', '2026-07-30T16:30', false]);
  });
  it('neuer Beginn: die Dauer bleibt', () => {
    expect(neu(arzt, { start: '09:00' })).toEqual(['2026-07-28T09:00', '2026-07-28T10:30', false]);
    expect(neu(arzt, { start: '23:30' })).toEqual(['2026-07-28T23:30', '2026-07-29T01:00', false]);
  });
  it('nur ein neues Ende — auch über Mitternacht', () => {
    expect(neu(arzt, { ende: '18:00' })).toEqual(['2026-07-28T15:00', '2026-07-28T18:00', false]);
    expect(neu(arzt, { start: '22:00', ende: '02:00' })).toEqual(['2026-07-28T22:00', '2026-07-29T02:00', false]);
  });
  it('mehrtägig: die Spanne wandert mit, ein neues Ende gilt am letzten Tag', () => {
    const reise = termin('2026-08-03T10:00', '2026-08-06T18:00');
    expect(neu(reise, { datum: '2026-08-10' })).toEqual(['2026-08-10T10:00', '2026-08-13T18:00', false]);
    expect(neu(reise, { ende: '12:00' })).toEqual(['2026-08-03T10:00', '2026-08-06T12:00', false]);
    expect(neu(reise, { enddatum: '2026-08-05' })).toEqual(['2026-08-03T10:00', '2026-08-05T18:00', false]);
  });
  it('ganztägig endet exklusiv — und bleibt ganztägig, solange keine Uhrzeit kommt', () => {
    const urlaub = termin('2026-08-03T00:00', '2026-08-06T00:00', true);
    expect(neu(urlaub, { datum: '2026-08-10' })).toEqual(['2026-08-10T00:00', '2026-08-13T00:00', true]);
    expect(neu(urlaub, { enddatum: '2026-08-03' })).toEqual(['2026-08-03T00:00', '2026-08-04T00:00', true]);
    const tag = termin('2026-08-03T00:00', '2026-08-04T00:00', true);
    expect(neu(tag, { start: '10:00' })).toEqual(['2026-08-03T10:00', '2026-08-03T11:00', false]);
    expect(neu(tag, { start: '10:00', ende: '12:00' })).toEqual(['2026-08-03T10:00', '2026-08-03T12:00', false]);
    expect(neu(arzt, { ganztaegig: true })).toEqual(['2026-07-28T00:00', '2026-07-29T00:00', true]);
  });
  it('was nicht genannt ist, bleibt; null leert', () => {
    expect(terminEntwurf(arzt, { handle: 'x', titel: 'Neu' })).toEqual({ ...arzt, title: 'Neu' });
    expect(terminEntwurf(arzt, { handle: 'x', ort: null, notiz: 'dazu' })).toMatchObject({ location: null, notes: 'alt\ndazu' });
    expect(terminEntwurf(arzt, { handle: 'x', notiz_neu: null })).toMatchObject({ notes: null });
  });
});

it('„22 bis 2 Uhr“ geht über Mitternacht, ein Vertipper wird eine Stunde', () => {
  expect(endeAb(d('2026-08-03T22:00'), '02:00')).toEqual(d('2026-08-04T02:00'));
  expect(endeAb(d('2026-08-03T12:00'), '11:00')).toEqual(d('2026-08-03T13:00'));
  expect(buildEventDraft({ titel: 'Fest', datum: '2026-08-03', start: '22:00', ende: '02:00' }).end).toEqual(d('2026-08-04T02:00'));
});

it('die Karte zeigt vorher und nachher, und bei Serien, dass nur dieses Mal gemeint ist', () => {
  const bezug = { key: 'k', id: 'i', titel: 'Arzt', start: d('2026-07-28T15:00').toISOString(), ende: d('2026-07-28T16:00').toISOString(), ganztags: false, serie: true };
  expect(describeTerminAenderung({ handle: 'T-x', bezug, datum: '2026-07-30' }, (x) => x)).toBe('2026-07-28 · 15:00–16:00 → 2026-07-30 · 15:00–16:00 · nur dieses eine Mal');
  expect(describeTerminAenderung({ handle: 'T-x', bezug, absagen: true }, (x) => x)).toContain('aus dem Kalender löschen');
  expect(terminWann(termin('2026-08-03T00:00', '2026-08-06T00:00', true), (x) => x)).toBe('2026-08-03 – 2026-08-05 · ganztägig');
  expect(terminWann(termin('2026-08-03T22:00', '2026-08-04T02:00'), (x) => x)).toBe('2026-08-03 · 22:00–02:00');
});

describe('notizText', () => {
  const body = 'Rezept\n200 g Mehl\nZucker\n- [ ] Eier\n- [x] Milch';
  const mach = (c: object) => notizText(body, { handle: 'N-x', ...c });

  it('ersetzt eine Stelle, ohne den Rest anzufassen — auch mit $ im Text', () => {
    expect(mach({ ersetzen: [{ alt: '200 g', neu: '$& 300 g' }] })).toBe(body.replace('200 g', () => '$& 300 g'));
  });
  it('eine gestrichene Zeile hinterlässt keine Lücke', () => {
    expect(mach({ ersetzen: [{ alt: 'Zucker', neu: '' }] })).toBe('Rezept\n200 g Mehl\n- [ ] Eier\n- [x] Milch');
    expect(mach({ ersetzen: [{ alt: '200 g ', neu: '' }] })).toContain('\nMehl\n');
  });
  it('hakt Punkte ab, hängt an und benennt um', () => {
    expect(mach({ punkte_abhaken: ['eier'], punkte: ['Butter'], titel: 'Kuchen' })).toBe('Kuchen\n200 g Mehl\nZucker\n- [x] Eier\n- [x] Milch\n- [ ] Butter');
    expect(mach({ anhaengen: 'Ofen vorheizen' })).toBe(`${body}\nOfen vorheizen`);
  });
  it('beschreibt sich im Klartext', () => {
    expect(describeNotizAenderung({ handle: 'x', ersetzen: [{ alt: 'a', neu: '' }], angeheftet: false, liste: null })).toBe('„a“ streichen · nicht mehr anheften · von der Liste lösen');
    expect(describeNotizAenderung({ handle: 'x', papierkorb: true, titel: 'egal' })).toBe('in den Papierkorb');
  });
});

it('Kürzel: tolerant gelesen, aber nie geraten', () => {
  const t = (key: string) => ({ key, id: key, title: key }) as SichtTermin;
  const alle = [t('serie:1'), t('serie:2')];
  expect(terminKuerzel('serie:1')).not.toBe(terminKuerzel('serie:2'));
  expect(findeTerminKuerzel(`[${terminKuerzel('serie:2').toLowerCase()}]`, alle)?.key).toBe('serie:2');
  const n = (id: string, deletedAt: string | null = null) => ({ id, body: '', deletedAt }) as Note;
  expect(findeNotizKuerzel('N-abcdef', [n('1abcdef'), n('2abcdef')])).toBeNull();
  expect(findeNotizKuerzel('N-abcdef', [n('1abcdef'), n('2abcdef', 'weg')])?.id).toBe('1abcdef');
});
