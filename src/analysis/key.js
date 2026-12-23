export function findKey(N) {
  const h = new Float64Array(12),
    M = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    m = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  for (const x of N) h[x.p % 12] += x.d * (x.a || 0.5);
  const cor = (pr, r) => {
    let a = 0,
      b = 0;
    for (let i = 0; i < 12; i++) {
      a += h[i] / 12;
      b += pr[i] / 12;
    }
    let s = 0,
      u = 0,
      w = 0;
    for (let i = 0; i < 12; i++) {
      const p = h[(i + r) % 12] - a,
        q = pr[i] - b;
      s += p * q;
      u += p * p;
      w += q * q;
    }
    return s / Math.sqrt(u * w || 1);
  };
  let best = -9,
    k = { root: 0, minor: false };
  for (let r = 0; r < 12; r++)
    for (const minor of [false, true]) {
      const c = cor(minor ? m : M, r);
      if (c > best) {
        best = c;
        k = { root: r, minor };
      }
    }
  return k;
}
