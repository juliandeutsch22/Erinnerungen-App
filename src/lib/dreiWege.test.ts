import { dreiWege } from './dreiWege';

const l = (...z: string[]) => z.join('\n');
it('führt zusammen, was sich nicht berührt', () => {
  const o = l('T', 'a', 'b', 'c', 'd', 'e');
  expect(dreiWege(o, l('T', 'a', 'b', 'c', 'd', 'e neu'), l('T', 'a!', 'b', 'c', 'd', 'e'))).toBe(l('T', 'a!', 'b', 'c', 'd', 'e neu'));
  expect(dreiWege(o, l('T!', 'a', 'b', 'c', 'd', 'e!'), l('T', 'a', 'b', 'neu', 'c', 'd', 'e'))).toBe(l('T!', 'a', 'b', 'neu', 'c', 'd', 'e!'));
  expect(dreiWege(o, l('T', 'c', 'd', 'e'), l('T', 'a', 'b', 'c', 'd'))).toBe(l('T', 'c', 'd'));
});
it('einseitig oder gleich', () => {
  expect(dreiWege('a', 'a', 'b')).toBe('b');
  expect(dreiWege('a', 'b', 'a')).toBe('b');
  expect(dreiWege('a', 'b', 'b')).toBe('b');
  expect(dreiWege(l('a', 'b'), l('x', 'b'), l('x', 'b', 'c'))).toBe(l('x', 'b', 'c'));
});
it('dieselbe Zeile verschieden: null', () => {
  expect(dreiWege(l('T', 'a'), l('T', 'b'), l('T', 'c'))).toBeNull();
});
it('Zufall: keine Änderung geht verloren', () => {
  let s = 5;
  const w = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 2000; i++) {
    const o = Array.from({ length: w(8) + 1 }, () => 'abcx'[w(4)]);
    const aendere = (z: string) => o.flatMap((x) => (w(6) === 0 ? [] : w(6) === 0 ? [x, z] : [x]));
    const [a, b] = [aendere('A'), aendere('B')];
    const r = dreiWege(o.join('\n'), a.join('\n'), b.join('\n'));
    if (r === null) continue;
    for (const [z, von] of [['A', a], ['B', b]] as const) expect(r.split('\n').filter((x) => x === z)).toHaveLength(von.filter((x) => x === z).length);
  }
});
