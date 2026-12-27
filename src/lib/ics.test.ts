import type { WebTermin } from '@/data/web/termine';
import { baueIcs } from './ics';

const t = (o: Partial<WebTermin>): WebTermin => ({
  id: 'a', title: 'Fest', notes: '', location: '', allDay: false,
  start: '2026-03-02T09:00:00.000Z', end: '2026-03-02T10:00:00.000Z', ...o,
}) as WebTermin;
const lokal = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

describe('baueIcs', () => {
  it('schreibt Zeiten in UTC und schließt jeden Block', () => {
    const s = baueIcs([t({})], new Date('2026-01-01T00:00:00Z'));
    expect(s).toContain('DTSTART:20260302T090000Z\r\n');
    expect(s).toContain('DTSTAMP:20260101T000000Z\r\n');
    expect(s.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n')).toBe(true);
  });

  it('ganztägig: das Ende ist der Tag danach, egal wie der Kalender es ablegt', () => {
    for (const end of [lokal(2026, 3, 3), lokal(2026, 3, 2, 23, 59), lokal(2026, 3, 2)]) {
      const s = baueIcs([t({ allDay: true, start: lokal(2026, 3, 2), end })]);
      expect(s).toContain('DTSTART;VALUE=DATE:20260302');
      expect(s).toContain('DTEND;VALUE=DATE:20260303');
    }
  });

  it('maskiert Sonderzeichen und faltet bei 75 Oktetten, ohne Text zu verlieren', () => {
    const titel = `Öl; Brot, \\ und ${'ü'.repeat(80)}`;
    const s = baueIcs([t({ title: titel, notes: 'eins\nzwei' })]);
    for (const z of s.split('\r\n')) expect(new TextEncoder().encode(z).length).toBeLessThanOrEqual(75);
    const glatt = s.replace(/\r\n /g, '');
    expect(glatt).toContain(`SUMMARY:Öl\\; Brot\\, \\\\ und ${'ü'.repeat(80)}`);
    expect(glatt).toContain('DESCRIPTION:eins\\nzwei');
  });
});
