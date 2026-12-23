import { clamp } from '../util.js';
import { gridOffset, repeatEvidence } from './beat-grid.js';
import { FRAMES_PER_SECOND } from './constants.js';

const NEARBY_KEYS = [-24, -19, -12, -7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7, 12, 19, 24];

export const NOTE_FEATURES = 80;

const flatten = (R) => {
  const a = new Float32Array(R.length * 88);
  R.forEach((r, i) => a.set(r, i * 88));
  return a;
};

export function findNoteCandidates(raw, tune, vr, vt, flux, g) {
  const n = Math.min(raw.F.length, tune.F.length),
    A = flatten(raw.O),
    B = flatten(tune.O),
    FA = flatten(raw.F),
    FB = flatten(tune.F),
    O = new Float32Array(n * 88),
    F = new Float32Array(n * 88);
  for (let i = 0; i < n * 88; i++) {
    O[i] = Math.max(A[i], B[i]);
    F[i] = Math.max(FA[i], FB[i]);
  }
  const I = [],
    K = [],
    by = Array.from({ length: 88 }, () => []);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 88; k++) {
      const v = O[i * 88 + k];
      if (v < 0.2) continue;
      let ok = true;
      for (let d = -4; d <= 4 && ok; d++) {
        const j = i + d;
        if (d && j >= 0 && j < n && (O[j * 88 + k] > v || (d < 0 && O[j * 88 + k] === v))) ok = false;
      }
      if (ok) {
        by[k].push(I.length);
        I.push(i);
        K.push(k);
      }
    }
  const mx = (M, i, k, a, b) => {
    if (k < 0 || k > 87) return 0;
    let m = 0;
    for (let j = Math.max(0, i + a); j <= Math.min(n - 1, i + b); j++) {
      const v = M[j * 88 + k];
      if (v > m) m = v;
    }
    return m;
  };
  const av = (M, i, k, a, b) => {
    if (k < 0 || k > 87) return 0;
    let s = 0,
      c = 0;
    for (let j = Math.max(0, i + a); j <= Math.min(n - 1, i + b); j++) {
      s += M[j * 88 + k];
      c++;
    }
    return c ? s / c : 0;
  };
  const pc = new Float64Array(12),
    pp = new Float64Array(88);
  I.forEach((i, q) => {
    const v = O[i * 88 + K[q]] ** 2;
    pc[K[q] % 12] += v;
    pp[K[q]] += v;
  });
  const pcm = Math.max(1e-6, ...pc),
    ppm = Math.max(1e-6, ...pp),
    rank = new Int32Array(I.length),
    X = new Float32Array(I.length * NOTE_FEATURES);
  by.forEach((l) => l.forEach((q, r) => (rank[q] = r)));
  const T = I.map((i) => raw.T[i]);
  I.forEach((i, q) => {
    let o = q * NOTE_FEATURES;
    const k = K[q],
      put = (v) => (X[o++] = v),
      t = T[q];
    put(mx(A, i, k, -2, 2));
    put(mx(B, i, k, -2, 2));
    for (const M of [FA, FB]) {
      put(av(M, i, k, -9, -3));
      put(av(M, i, k, 2, 7));
      put(av(M, i, k, 8, 16));
      put(av(M, i, k, 17, 34));
    }
    for (const d of NEARBY_KEYS) put(mx(O, i, k + d, -2, 2));
    for (const d of NEARBY_KEYS) put(av(F, i, k + d, 2, 7));
    let s = 0,
      c = 0,
      up = 0,
      mf = 0;
    for (let j = 0; j < 88; j++) {
      const v = mx(O, i, j, -1, 1);
      s += v;
      if (v > 0.3) c++;
      if (v > O[i * 88 + k]) up++;
      mf = Math.max(mf, F[Math.min(n - 1, i + 4) * 88 + j]);
    }
    put(s);
    put(c);
    put(up);
    put(mf);
    const l = by[k],
      r = rank[q];
    put(r ? Math.min(120, i - I[l[r - 1]]) : 120);
    put(r ? O[I[l[r - 1]] * 88 + k] : 0);
    put(r + 1 < l.length ? Math.min(120, I[l[r + 1]] - i) : 120);
    put(r + 1 < l.length ? O[I[l[r + 1]] * 88 + k] : 0);
    for (const V of [vr, vt]) {
      const E = (p, a, b) => {
          if (p < 21 || p > 127) return 1e-3;
          let s = 0,
            c = 0;
          for (let j = Math.max(0, i + a); j <= Math.min(V.n - 1, i + b); j++) {
            s += V.S[j * 128 + p];
            c++;
          }
          return (c ? s / c : 0) + 1e-3;
        },
        lg = (a, b, m = 5) => clamp(Math.log(a / b), -m, m),
        p = k + 21,
        now = E(p, 3, 9);
      for (const d of [0, 12, 19]) put(lg(E(p + d, 3, 8), E(p + d, -10, -5)));
      let loud = 0;
      for (let j = 24; j < 110; j++) loud = Math.max(loud, V.S[Math.min(V.n - 1, i + 5) * 128 + j]);
      put(lg(now, loud + 1e-3, 8));
      put(lg(now, Math.max(E(p - 1, 3, 9), E(p + 1, 3, 9))));
      put(lg(now, E(p + 12, 3, 9)));
      put(lg(now, E(p - 12, 3, 9)));
      put(lg(now, E(p + 19, 3, 9)));
    }
    const h = Math.round(t * 100);
    for (const f of flux) {
      let m = 0;
      for (let d = -3; d <= 3; d++) m = Math.max(m, f[h + d] || 0);
      put(m);
    }
    put(k);
    put(pc[k % 12] / pcm);
    put(pp[k] / ppm);
    put(gridOffset(t, g, 4));
    put(gridOffset(t, g, 2));
    put(gridOffset(t, g, 1));
  });
  return { t: T, k: K, i: I, X, w: NOTE_FEATURES, by, O, F, FB, n };
}

export const NOTE_CONTEXT_FEATURES = 1 + 12 + 5 + 10 + 7 + 6;

export function noteContext(S, P, g) {
  const n = S.t.length,
    beat = 60 / g.bpm,
    X = new Float32Array(n * NOTE_CONTEXT_FEATURES),
    T = S.by.map((l) => l.map((q) => S.t[q])),
    Q = S.by.map((l) => l.map((q) => P[q])),
    hist = new Float64Array(12),
    use = new Float64Array(88);
  let tot = 0;
  for (let q = 0; q < n; q++) {
    hist[S.k[q] % 12] += P[q];
    use[S.k[q]] += P[q];
    tot += P[q];
  }
  const hm = Math.max(1e-6, ...hist),
    um = Math.max(1e-6, ...use);
  let a = 0,
    b = 0;
  for (let q = 0; q < n; q++) {
    let o = q * NOTE_CONTEXT_FEATURES;
    const put = (v) => (X[o++] = v),
      t = S.t[q],
      k = S.k[q],
      w = q * S.w;
    put(P[q]);
    repeatEvidence(T[k], Q[k], t, beat, 0.035, put);
    while (S.t[a] < t - 0.045) a++;
    b = Math.max(b, a);
    while (b < n && S.t[b] <= t + 0.045) b++;
    let mates = 0,
      over = 0,
      under = 0;
    const at = new Float32Array(88);
    for (let j = a; j < b; j++)
      if (j !== q) {
        mates += P[j];
        if (S.k[j] > k) over += P[j];
        else under += P[j];
        at[S.k[j]] = Math.max(at[S.k[j]], P[j]);
      }
    put(mates);
    put(over);
    put(under);
    put(b - a);
    put(tot / n);
    for (const d of [-24, -19, -12, -7, -1, 1, 7, 12, 19, 24]) put(at[k + d] || 0);
    const l = S.by[k],
      r = l.indexOf(q);
    put(r ? P[l[r - 1]] : 0);
    put(r ? Math.min(9, (t - S.t[l[r - 1]]) / beat) : 9);
    put(r + 1 < l.length ? P[l[r + 1]] : 0);
    put(r + 1 < l.length ? Math.min(9, (S.t[l[r + 1]] - t) / beat) : 9);
    put(hist[k % 12] / hm);
    put(use[k] / um);
    put(k);
    put(S.X[w]);
    put(S.X[w + 1]);
    put(S.X[w + 3]);
    put(S.X[w + 7]);
    put(gridOffset(t, g, 4));
    put(gridOffset(t, g, 2));
  }
  return X;
}

/* how long each kept note lasts */
export function measureLengths(S, keep, fall = 0.45) {
  const last = new Int32Array(88).fill(1e9),
    out = [];
  for (let z = keep.length - 1; z >= 0; z--) {
    const q = keep[z],
      i = S.i[q],
      k = S.k[q];
    let top = 0,
      j = i + 1,
      low = 0;
    for (let d = 1; d < 8 && i + d < S.n; d++) top = Math.max(top, S.F[(i + d) * 88 + k]);
    const th = Math.max(0.12, top * fall);
    for (; j < S.n && j < last[k]; j++) {
      if (S.F[j * 88 + k] < th) {
        if (++low > 5) break;
      } else low = 0;
    }
    last[k] = i;
    let s = 0;
    for (let d = 1; d < 10; d++) s += S.F[Math.min(S.n - 1, i + d) * 88 + k];
    out[z] = { p: k + 21, t: S.t[q], d: Math.max(0.06, (j - low - i) / FRAMES_PER_SECOND), a: s / 9, q };
  }
  return out;
}
