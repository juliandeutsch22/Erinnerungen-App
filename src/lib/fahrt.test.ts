import { gehtZurueck, merkeVerlauf, merkeZurueck, selbstBewegt } from '@/lib/fahrt';

describe('Seitenwechsel', () => {
  beforeEach(() => jest.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => jest.useRealTimers());

  it('hält Wischen im Browser und den eigenen Zurück-Knopf auseinander', () => {
    expect(selbstBewegt()).toBe(false);
    expect(gehtZurueck()).toBe(false);

    merkeVerlauf(); // vom Rand gewischt
    expect(selbstBewegt()).toBe(true);
    expect(gehtZurueck()).toBe(false);

    jest.advanceTimersByTime(2000);
    expect(selbstBewegt()).toBe(false);

    merkeZurueck(); // eigener Knopf: der Browser meldet den Schritt kurz darauf auch
    jest.advanceTimersByTime(50);
    merkeVerlauf();
    expect(selbstBewegt()).toBe(false);
    expect(gehtZurueck()).toBe(true);
  });
});
