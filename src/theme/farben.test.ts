// Lesbarkeit beider Farbsätze: gemessen, nicht geschätzt.
import { LIST_COLORS, LISTEN_TON } from '@/components/listMeta';
import { bereichVon } from '@/components/bereiche';

import { type Colors, darkColors, lightColors } from './theme.tokens';

function hell(hex: string): number {
  const k = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}
const kontrast = (a: string, b: string) => {
  const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe.each<[string, Colors, 0 | 1]>([['hell', lightColors, 0], ['dunkel', darkColors, 1]])('Farbsatz %s', (_n, c, i) => {
  it.each(['text', 'text2', 'text3', 'teal', 'danger', 'warning'] as const)('%s ist auf Grund, Blatt und Auswahl lesbar', (t) => {
    for (const grund of [c.bg, c.bg2, c.auswahl]) expect(kontrast(c[t], grund)).toBeGreaterThanOrEqual(4.5);
  });
  it('Schrift auf gefüllten Knöpfen und in der Seitenleiste', () => {
    expect(kontrast(c.auf, c.fill)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(c.auf, c.neutral)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(c.dunkelText, c.dunkel)).toBeGreaterThanOrEqual(4.5);
  });
  it('jede wählbare Listenfarbe hat einen sichtbaren, eigenen Ton', () => {
    const toene = LIST_COLORS.map((f) => LISTEN_TON[f][i]);
    for (const t of toene) expect(kontrast(t, c.bg2)).toBeGreaterThanOrEqual(3);
    expect(new Set(toene).size).toBe(LIST_COLORS.length);
  });
});

describe('bereichVon', () => {
  it('ordnet Unterseiten ihrem Bereich zu', () => {
    expect(bereichVon('/heute')).toBe('heute');
    expect(bereichVon('/notiz/n1')).toBe('notizen');
    expect(bereichVon('/liste/l1')).toBe('listen');
    expect(bereichVon('/chat/c1')).toBeNull();
  });
});
