import { aufteilen } from '@/lib/nachschub';

describe('aufteilen', () => {
  it('nimmt der Reihe nach, bis die Zahl voll ist', () => {
    expect(aufteilen(4, [1, 2, 3], ['a', 'b'], ['x'])).toEqual([[1, 2, 3], ['a'], []]);
  });
  it('lässt eine Liste, die ganz hineinpasst, dieselbe', () => {
    const a = [1, 2];
    const b = ['x'];
    const [c, d] = aufteilen(3, a, b);
    expect(c).toBe(a);
    expect(d).toBe(b);
  });
  it('kommt mit nichts zurecht', () => {
    expect(aufteilen(0, [1], [])).toEqual([[], []]);
    expect(aufteilen(5)).toEqual([]);
  });
});
