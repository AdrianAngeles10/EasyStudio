import { MODEL_RATE, nextTask } from './constants.js';
import { createFft } from './fft.js';

/* loudness of every semitone over time, read straight from the sound, to double-check what the model heard */
export async function semitoneLevels(x, stopped = () => false) {
  const N = 4096,
    hop = 256,
    pl = createFft(N),
    n = Math.ceil(x.length / hop) + 1,
    S = new Float32Array(n * 128),
    re = new Float64Array(N),
    im = new Float64Array(N),
    lo = [],
    hi = [];
  for (let p = 0; p < 128; p++) {
    const f = (440 * 2 ** ((p - 69) / 12) * N) / MODEL_RATE;
    lo[p] = Math.max(1, Math.round(f * 0.975));
    hi[p] = Math.max(lo[p], Math.round(f * 1.025));
  }
  for (let t = 0; t < n; t++) {
    const at = t * hop - N / 2;
    for (let i = 0; i < N; i++) {
      re[i] = (x[at + i] || 0) * pl.w[i] * pl.w[i];
      im[i] = 0;
    }
    pl.go(re, im);
    for (let p = 21; p < 128; p++) {
      let m = 0;
      for (let k = lo[p]; k <= hi[p] && k < N / 2; k++) {
        const v = re[k] * re[k] + im[k] * im[k];
        if (v > m) m = v;
      }
      S[t * 128 + p] = Math.sqrt(m);
    }
    if (t % 600 === 599) {
      if (stopped()) return null;
      await nextTask();
    }
  }
  return { S, n };
}

/* how loud 13 bands from boom to fizz are, every 10 ms */
const BAND_EDGES = [30, 60, 100, 160, 250, 400, 700, 1200, 2200, 4000, 6500, 9500, 13000, 17500];

export async function bandLevels(x, sr, stopped = () => false) {
  const N = 1024,
    H = Math.round(sr / 100),
    pl = createFft(N),
    n = Math.floor(x.length / H),
    nb = 13,
    Z = new Float32Array(n * nb),
    re = new Float64Array(N),
    im = new Float64Array(N),
    e = BAND_EDGES.map((f) => Math.max(1, Math.round((f * N) / sr)));
  for (let t = 0; t < n; t++) {
    const at = t * H - N / 2;
    for (let i = 0; i < N; i++) {
      re[i] = (x[at + i] || 0) * pl.w[i] * pl.w[i];
      im[i] = 0;
    }
    pl.go(re, im);
    for (let b = 0; b < nb; b++) {
      let s = 0,
        c = 0;
      for (let k = e[b]; k < Math.max(e[b] + 1, e[b + 1]) && k < N / 2; k++) {
        s += re[k] * re[k] + im[k] * im[k];
        c++;
      }
      Z[t * nb + b] = Math.sqrt(s / Math.max(1, c));
    }
    if (t % 1000 === 999) {
      if (stopped()) return null;
      await nextTask();
    }
  }
  return { Z, n };
}
