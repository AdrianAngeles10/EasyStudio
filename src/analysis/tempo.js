import { nextTask } from './constants.js';
import { createFft, hann } from './fft.js';

const FFT_SIZE = 1024;

/* how much sound starts at each moment, 100 times a second, in all and in the low end */
export async function measurePulse(x, sr, onProgress, stopped) {
  const transform = createFft(FFT_SIZE),
    window = hann(FFT_SIZE),
    H = Math.round(sr / 100),
    n = Math.max(1, Math.floor(x.length / H)),
    B = FFT_SIZE / 2,
    hz = sr / FFT_SIZE;
  const bin = (f) => Math.min(B - 1, Math.max(1, Math.round(f / hz)));
  const env = new Float32Array(n),
    low = new Float32Array(n);
  let prev = new Float32Array(B),
    prev2 = new Float32Array(B);
  const re = new Float64Array(FFT_SIZE),
    im = new Float64Array(FFT_SIZE);
  const b0 = bin(40),
    b1 = bin(130);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < FFT_SIZE; j++) {
      re[j] = (x[i * H + j - FFT_SIZE / 2] || 0) * window[j];
      im[j] = 0;
    }
    transform.go(re, im);
    const cur = new Float32Array(B);
    let e = 0,
      l = 0;
    for (let k = 1; k < B; k++) {
      cur[k] = Math.log1p(((40 * Math.hypot(re[k], im[k])) / FFT_SIZE) * 4);
      const d = Math.max(0, cur[k] - Math.max(prev2[k], prev2[k - 1], prev2[k + 1] || 0));
      e += d;
      if (k >= b0 && k <= b1) l += d;
    }
    env[i] = e / B;
    low[i] = l / (b1 - b0 + 1);
    prev2 = prev;
    prev = cur;
    if (i % 400 === 0) {
      if (stopped()) return null;
      onProgress(i / n);
      await nextTask();
    }
  }
  return { env, low, fps: sr / H };
}

/* fitted on generated songs whose tempo is known */
const TEMPO_WEIGHTS = [
  -15.386, -1.089, -1.872, 5.451, 4.899, 13.226, -27.612, 20.352, -6.518, 7.874, -7.417, 3.583, 4.597, -4.533,
];

/* the same for music without drums, which is often slower and never as steady */
const CALM_TEMPO_WEIGHTS = [
  2.822, 5.801, -1.205, 5.716, -2.415, 3.293, -6.064, 9.55, -0.7, 2.658, -0.051, 1.785, -2.577, -2.063,
];

function tempoClues(e, A, at, fps, starts, base, slowest) {
  const out = [],
    top = A[0] || 1,
    seen = [];
  for (const k of [1, 2, 0.5, 1.5, 2 / 3, 4 / 3, 0.75, 3, 1 / 3, 0.25]) {
    const b = base * k;
    if (b < slowest || b > 205 || seen.some((x) => Math.abs(x / b - 1) < 0.02)) continue;
    seen.push(b);
    let bb = b,
      bs = -1;
    const res = (q, m) => {
      let c = 0,
        s = 0;
      const w = (2 * Math.PI * m * q) / 60;
      for (const t of starts) {
        c += Math.cos(w * t);
        s += Math.sin(w * t);
      }
      return Math.hypot(c, s) / Math.max(1, starts.length);
    };
    for (let d = -0.015; d <= 0.015; d += 0.001) {
      const q = b * (1 + d),
        s = res(q, 4) + res(q, 2) + res(q, 1);
      if (s > bs) {
        bs = s;
        bb = q;
      }
    }
    const L = (fps * 60) / bb,
      ac = (m) => at(L * m) / top,
      l = Math.log2(b / 118);
    out.push({
      b: bb,
      c: [
        res(bb, 1),
        res(bb, 2),
        res(bb, 3),
        res(bb, 4),
        ac(0.25),
        ac(0.5),
        ac(1 / 3),
        ac(1),
        ac(1.5),
        ac(2),
        ac(3),
        ac(4),
        l,
        l * l,
      ],
    });
  }
  return out;
}

export function findTempo({ env, low, fps }, starts = [], isCalm = false) {
  const n = env.length;
  let mean = 0;
  for (const v of env) mean += v / n;
  const e = env.map((v) => Math.max(0, v - mean));
  let best = 0,
    bpm = 120;
  const ac = (lag) => {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += e[i] * e[i + lag];
    return s / Math.max(1, n - lag);
  };
  const A = [];
  const maxLag = Math.min(n - 1, Math.ceil((fps * 60) / 55) * 4);
  for (let l = 0; l <= maxLag; l++) A[l] = ac(l);
  const at = (l) => {
    const i = Math.floor(l),
      f = l - i;
    return i + 1 < A.length ? A[i] * (1 - f) + A[i + 1] * f : 0;
  };
  for (let b = 62; b <= 190; b += 0.5) {
    const l = (fps * 60) / b,
      s =
        (at(l) + 0.6 * at(2 * l) + 0.4 * at(4 * l) + 0.5 * at(l / 2)) *
        Math.exp(-0.5 * (Math.log2(b / 120) / 0.75) ** 2);
    if (s > best) {
      best = s;
      bpm = b;
    }
  }
  /* half, double and two-thirds speed all look alike from the pulse alone, so weigh several clues for each */
  const opts = tempoClues(e, A, at, fps, starts, bpm, isCalm ? 40 : 58);
  const weights = isCalm ? CALM_TEMPO_WEIGHTS : TEMPO_WEIGHTS;
  let hi = -1e9;
  for (const o of opts) {
    let v = 0;
    o.c.forEach((x, i) => (v += x * weights[i]));
    if (v > hi) {
      hi = v;
      bpm = o.b;
    }
  }
  /* long-range fit for the decimals */
  const fit = (b) => {
    let r = 0;
    for (const h of [1, 2, 4]) {
      let c = 0,
        s = 0;
      const w = (2 * Math.PI * b * h) / 60 / fps;
      for (let i = 0; i < n; i++)
        if (e[i]) {
          c += e[i] * Math.cos(w * i);
          s += e[i] * Math.sin(w * i);
        }
      r += Math.hypot(c, s);
    }
    return r;
  };
  let bs = 0,
    bb = bpm;
  const reach = Math.max(0.5, bpm * 0.025);
  for (let b = bpm - reach; b <= bpm + reach; b += 0.05) {
    const s = fit(b);
    if (s > bs) {
      bs = s;
      bb = b;
    }
  }
  if (fit(Math.round(bb)) > bs * 0.97) bb = Math.round(bb);
  bb = Math.round(bb * 100) / 100;
  const P = (fps * 60) / bb;
  let ph = 0,
    ps = -1;
  for (let o = 0; o < P; o++) {
    let s = 0;
    for (let t = o; t < n; t += P) {
      const i = Math.round(t);
      s += (e[i] || 0) + 0.5 * ((e[i - 1] || 0) + (e[i + 1] || 0)) + (low[i] || 0) * 0.5;
    }
    if (s > ps) {
      ps = s;
      ph = o;
    }
  }
  return { bpm: bb, first: ph / fps };
}
