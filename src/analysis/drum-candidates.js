import { gridOffset, repeatEvidence } from './beat-grid.js';
import { BAND_COUNT } from './constants.js';

const bandPeaks = (Z, n) => {
  const p = [];
  for (let b = 0; b < BAND_COUNT; b++) {
    const c = new Float32Array(n);
    for (let t = 0; t < n; t++) c[t] = Z[t * BAND_COUNT + b];
    c.sort();
    p.push(c[Math.floor(n * 0.995)] || 0);
  }
  return p;
};

export const DRUM_FEATURES = 82;

export function findDrumCandidates(H, M, n) {
  /* H, M: 13 band levels every 10 ms for the drum side and the full mix */
  const ph = bandPeaks(H, n),
    pm = bandPeaks(M, n),
    th = Math.max(...ph),
    tm = Math.max(...pm),
    eh = th * 2e-3 + 1e-7,
    em = tm * 2e-3 + 1e-7;
  const LH = new Float32Array(n * BAND_COUNT),
    LM = new Float32Array(n * BAND_COUNT),
    JH = new Float32Array(n * BAND_COUNT),
    JM = new Float32Array(n * BAND_COUNT);
  for (let i = 0; i < n * BAND_COUNT; i++) {
    LH[i] = Math.log(H[i] + eh);
    LM[i] = Math.log(M[i] + em);
  }
  const lh = ph.map((v) => Math.log(v + eh)),
    lm = pm.map((v) => Math.log(v + em)),
    l0 = Math.log(eh),
    m0 = Math.log(em);
  const at = (L, t, b, z) => (t < 0 ? z : L[Math.min(n - 1, t) * BAND_COUNT + b]),
    fl = [0, 1, 2, 3].map(() => new Float32Array(n)),
    zone = (b) => (b < 4 ? 0 : b < 9 ? 1 : 2);
  for (let t = 0; t < n; t++)
    for (let b = 0; b < BAND_COUNT; b++) {
      const j = (JH[t * BAND_COUNT + b] = Math.max(
        0,
        at(LH, t, b) - Math.max(at(LH, t - 2, b, l0), at(LH, t - 3, b, l0)),
      ));
      const k = (JM[t * BAND_COUNT + b] = Math.max(
        0,
        at(LM, t, b) - Math.max(at(LM, t - 2, b, m0), at(LM, t - 3, b, m0)),
      ));
      fl[zone(b)][t] += j / [4, 5, 4][zone(b)];
      fl[3][t] += k / BAND_COUNT;
    }
  const T = [],
    str = [];
  for (let t = 0; t < n - 1; t++) {
    let s = 0;
    fl.forEach((f, q) => {
      const need = q === 3 ? 0.35 : 0.28;
      if (f[t] <= need) return;
      for (let d = -3; d <= 3; d++) if (f[t + d] > f[t]) return;
      s = Math.max(s, f[t]);
    });
    if (s) {
      const p = T.length - 1;
      if (p >= 0 && t - T[p] <= 3) {
        if (s > str[p]) {
          T[p] = t;
          str[p] = s;
        }
      } else {
        T.push(t);
        str.push(s);
      }
    }
  }
  const X = new Float32Array(T.length * DRUM_FEATURES),
    avg = (L, t, a, b, z) => {
      let s = 0;
      for (let k = a; k < b; k++) s += at(L, t, k, z);
      return s / (b - a);
    },
    Z3 = [
      [0, 4],
      [4, 9],
      [9, 13],
    ];
  let loudH = 0,
    loudM = 0;
  for (let b = 0; b < BAND_COUNT; b++) {
    loudH += ph[b] * ph[b];
    loudM += pm[b] * pm[b];
  }
  const share = Math.log((loudH + 1e-9) / (loudM + 1e-9)) / 2;
  T.forEach((t, i) => {
    let o = i * DRUM_FEATURES;
    const put = (v) => (X[o++] = v),
      top = (L, b) => Math.max(at(L, t, b), at(L, t + 1, b), at(L, t + 2, b)),
      jm = (J, b) => {
        let m = 0;
        for (let d = -1; d <= 2; d++) if (t + d >= 0 && t + d < n) m = Math.max(m, J[(t + d) * BAND_COUNT + b]);
        return m;
      };
    for (let b = 0; b < BAND_COUNT; b++) {
      put(top(LH, b) - lh[b]);
      put(jm(JH, b));
      put(top(LM, b) - lm[b]);
      put(jm(JM, b));
    }
    for (const [a, b] of Z3) {
      const now = avg(LH, t + 1, a, b),
        nm = avg(LM, t + 1, a, b);
      for (const d of [4, 8, 16, 30]) put(avg(LH, t + d, a, b) - now);
      put(avg(LM, t + 8, a, b) - nm);
      put(now - nm);
      put(now);
    }
    put(share);
    put(i ? Math.min(100, t - T[i - 1]) : 100);
    put(i + 1 < T.length ? Math.min(100, T[i + 1] - t) : 100);
    put(str[i]);
    put(i ? str[i - 1] : 0);
    const lo = avg(LH, t + 1, 0, 4),
      md = avg(LH, t + 1, 4, 9),
      hi = avg(LH, t + 1, 9, 13);
    put(lo - md);
    put(hi - md);
    put(avg(LH, t + 1, 2, 5) - avg(LH, t + 1, 0, 2));
    put(avg(LH, t + 1, 11, 13) - avg(LH, t + 1, 8, 10));
  });
  return { t: T.map((t) => t / 100), X, w: DRUM_FEATURES, flux: fl };
}

export const DRUM_KINDS = ['kick', 'snare', 'hat', 'open', 'crash', 'tom'],
  DRUM_CONTEXT_FEATURES = 6 + 12 + 6 + 3;

export function drumContext(S, P, g) {
  /* P: six first-pass scores per spot -> second-pass features for each kind */
  const n = S.t.length,
    beat = 60 / g.bpm;
  return DRUM_KINDS.map((_, k) => {
    const X = new Float32Array(n * DRUM_CONTEXT_FEATURES),
      mean = P.map((p) => {
        let s = 0;
        for (const v of p) s += v;
        return s / (n || 1);
      });
    S.t.forEach((t, i) => {
      let o = i * DRUM_CONTEXT_FEATURES;
      const put = (v) => (X[o++] = v);
      put(P[k][i]);
      for (let q = 0; q < 6; q++) if (q !== k) put(P[q][i]);
      repeatEvidence(S.t, P[k], t, beat, 0.03, put);
      for (const m of mean) put(m);
      put(gridOffset(t, g, 4));
      put(gridOffset(t, g, 2));
      put(gridOffset(t, g, 1));
    });
    return X;
  });
}
