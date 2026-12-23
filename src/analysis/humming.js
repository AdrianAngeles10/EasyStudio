/* Turns the pitch model's output into notes when there is only one voice. The method is the one Spotify's Basic Pitch
   uses (Apache License 2.0). */

export function extractNotes({ F, O, T }, sens, minLen) {
  const n = F.length,
    on = 0.7 - 0.4 * sens,
    th = 0.45 - 0.3 * sens,
    tol = 11,
    out = [];
  if (n < 4) return out;
  let om = 0,
    dm = 0;
  const D = F.map((r, i) =>
    r.map((v, k) => {
      if (O[i][k] > om) om = O[i][k];
      if (i < 2) return 0;
      const d = Math.max(0, Math.min(v - F[i - 1][k], v - F[i - 2][k]));
      if (d > dm) dm = d;
      return d;
    }),
  );
  const S = O.map((r, i) => r.map((v, k) => Math.max(v, dm ? (D[i][k] * om) / dm : 0)));
  const E = F.map((r) => r.slice());
  const wipe = (i, k) => {
    E[i][k] = 0;
    if (k < 87) E[i][k + 1] = 0;
    if (k) E[i][k - 1] = 0;
  };
  const add = (a, b, k) => {
    let s = 0;
    for (let i = a; i < b; i++) s += F[i][k];
    const t0 = T[a],
      t1 = T[Math.min(b, n - 1)];
    let o = 0;
    for (let i = Math.max(0, a - 3); i <= Math.min(n - 1, a + 3); i++) o = Math.max(o, O[i][k]);
    out.push({ p: k + 21, t: t0, d: t1 - t0, a: s / (b - a), o });
  };
  for (let i = n - 2; i > 0; i--)
    for (let k = 87; k >= 0; k--) {
      const v = S[i][k];
      if (v <= on || v <= S[i - 1][k] || v <= S[i + 1][k]) continue;
      let j = i + 1,
        q = 0;
      while (j < n - 1 && q < tol) {
        q = E[j][k] < th ? q + 1 : 0;
        j++;
      }
      j -= q;
      if (j - i <= minLen) continue;
      for (let m = i; m < j; m++) wipe(m, k);
      add(i, j, k);
    }
  /* whatever is still loud but had no clear attack */
  const rest = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 88; k++) if (E[i][k] > th) rest.push([E[i][k], i, k]);
  rest.sort((a, b) => b[0] - a[0]);
  for (const [v, i, k] of rest) {
    if (E[i][k] !== v) continue;
    let a = i,
      b = i + 1,
      q = 0;
    while (b < n - 1 && q < tol) {
      q = E[b][k] < th ? q + 1 : 0;
      wipe(b, k);
      b++;
    }
    b -= q;
    q = 0;
    a = i - 1;
    while (a > 0 && q < tol) {
      q = E[a][k] < th ? q + 1 : 0;
      wipe(a, k);
      a--;
    }
    a += 1 + q;
    wipe(i, k);
    if (b - a > minLen) add(a, b, k);
  }
  return joinSplitNotes(out, sens);
}

/* rejoin long notes that a drum hit cut in two, and drop faint smears with no clear start */
function joinSplitNotes(N, sens) {
  N.sort((a, b) => a.t - b.t || a.p - b.p);
  const last = {},
    out = [];
  for (const x of N) {
    const p = last[x.p],
      gap = p ? x.t - (p.t + p.d) : 9;
    if (p && gap < 0.045 && x.o < 0.62 - sens * 0.3 && x.o < p.o) {
      p.a = (p.a * p.d + x.a * x.d) / (p.d + x.d);
      p.d = x.t + x.d - p.t;
      continue;
    }
    out.push((last[x.p] = x));
  }
  return out.filter((x) => x.o >= 0.35 - sens * 0.3 || x.a >= 0.72 - sens * 0.35 || x.d > 0.6);
}

const overlap = (a, b) => Math.min(a.t + a.d, b.t + b.d) - Math.max(a.t, b.t);

/* one voice at a time, for humming and solo playing */
export function toSingleMelody(N) {
  N = N.filter(
    (x) => !N.some((y) => y !== x && overlap(x, y) > x.d * 0.5 && (y.a > x.a * 1.05 || (y.a === x.a && y.d > x.d))),
  );
  N.sort((a, b) => a.t - b.t);
  const out = [];
  for (const x of N) {
    const p = out[out.length - 1];
    if (p) {
      if (p.p === x.p && x.t - (p.t + p.d) < 0.04) {
        p.d = x.t + x.d - p.t;
        continue;
      }
      if (p.t + p.d > x.t) p.d = x.t - p.t;
      if (p.d < 0.05) out.pop();
    }
    out.push({ ...x });
  }
  return out;
}
