// dreiWege.ts — dieselbe Notiz an zwei Stellen geändert: zeilenweise zusammen,
// gemessen am letzten gemeinsamen Stand.

/** Je Zeile von `a`, mit welcher Zeile von `b` sie gleich ist (-1: mit keiner). */
function paare(a: string[], b: string[]): number[] {
  const out = new Array<number>(a.length).fill(-1);
  let vorn = 0;
  while (vorn < a.length && vorn < b.length && a[vorn] === b[vorn]) out[vorn] = vorn++;
  let [i, j] = [a.length - 1, b.length - 1];
  while (i >= vorn && j >= vorn && a[i] === b[j]) out[i--] = j--;
  const [n, m] = [i - vorn + 1, j - vorn + 1];
  if (n <= 0 || m <= 0) return out;
  const l = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) l[x][y] = a[vorn + x] === b[vorn + y] ? l[x + 1][y + 1] + 1 : Math.max(l[x + 1][y], l[x][y + 1]);
  for (let x = 0, y = 0; x < n && y < m; ) {
    if (a[vorn + x] === b[vorn + y]) out[vorn + x++] = vorn + y++;
    else if (l[x + 1][y] >= l[x][y + 1]) x += 1;
    else y += 1;
  }
  return out;
}

/** null: beide haben dieselbe Stelle geändert, und zwar verschieden. */
export function dreiWege(basis: string, meiner: string, anderer: string): string | null {
  if (meiner === anderer || anderer === basis) return meiner;
  if (meiner === basis) return anderer;
  const [o, a, b] = [basis.split('\n'), meiner.split('\n'), anderer.split('\n')];
  const [pa, pb] = [paare(o, a), paare(o, b)];
  const out: string[] = [];
  let [io, ia, ib] = [0, 0, 0];
  for (;;) {
    // Bis zur nächsten Zeile, die alle drei haben.
    let k = io;
    while (k < o.length && (pa[k] < ia || pb[k] < ib)) k += 1;
    const [ea, eb] = k < o.length ? [pa[k], pb[k]] : [a.length, b.length];
    const alt = o.slice(io, k).join('\n');
    const ma = a.slice(ia, ea);
    const mb = b.slice(ib, eb);
    const gleichA = ma.join('\n') === alt && ma.length === k - io;
    const gleichB = mb.join('\n') === alt && mb.length === k - io;
    if (gleichA) out.push(...mb);
    else if (gleichB || (ma.length === mb.length && ma.join('\n') === mb.join('\n'))) out.push(...ma);
    else return null;
    if (k >= o.length) return out.join('\n');
    out.push(o[k]);
    [io, ia, ib] = [k + 1, ea + 1, eb + 1];
  }
}
