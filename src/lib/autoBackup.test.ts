// autoBackup.test.ts — Wochenrhythmus des stillen Backups.
import { eintrag, isAutoBackupDue, standName, ueberzaehlig } from './autoBackup';

describe('isAutoBackupDue', () => {
  const now = new Date('2026-07-20T09:00:00.000Z');
  it('fällig ohne bisheriges Backup oder bei kaputtem Zeitstempel', () => {
    expect(isAutoBackupDue('', now)).toBe(true);
    expect(isAutoBackupDue('kaputt', now)).toBe(true);
  });
  it('nicht fällig innerhalb von 7 Tagen, fällig danach', () => {
    expect(isAutoBackupDue('2026-07-15T09:00:00.000Z', now)).toBe(false);
    expect(isAutoBackupDue('2026-07-13T08:59:00.000Z', now)).toBe(true);
  });
});

describe('Stände', () => {
  const t = new Date('2026-07-20T09:05:07.000Z');
  it('vor jedem Wiederherstellen ein eigener Stand', () => {
    expect(standName(t)).toBe('stoa-backup-2026-07-20.json');
    expect(standName(t, true)).toBe('stoa-backup-2026-07-20-090507.json');
    expect(standName(new Date(t.getTime() + 60_000), true)).not.toBe(standName(t, true));
  });
  it('Rettungskopien verdrängen die wöchentlichen Stände nicht', () => {
    const woche = ['2026-07-06', '2026-07-13', '2026-07-20'].map((d) => `stoa-backup-${d}.json`);
    const vorher = ['090507', '091000', '092000'].map((z) => `stoa-backup-2026-07-20-${z}.json`);
    expect(ueberzaehlig([...vorher, ...woche], 2)).toEqual([woche[0], vorher[0]]);
    expect(ueberzaehlig([woche[2], vorher[0]], 2)).toEqual([]);
  });
  it('sagt, was es ist', () => {
    expect(eintrag('stoa-backup-2026-07-20.json').date).toBe('20. Juli 2026');
    expect(eintrag('stoa-backup-2026-07-20-090507.json').date).toMatch(/^20\. Juli 2026, \d\d:05 \(vor dem Wiederherstellen\)$/);
  });
});
