import { takeBreak } from '../util.js';
import { nextTask } from './constants.js';
import { createFft } from './fft.js';

/* Pulls drums and music apart. In a spectrogram, held notes are thin flat lines and drum hits are tall thin columns. A
   running middle value along time keeps the lines, one along pitch keeps the columns, and each point goes to whichever
   side fits it better. */

/* running median of src[o + i*st], i < n, window 2r+1, into dst */
function runningMedian(src, o, st, n, r, dst) {
  const w = new Float32Array(2 * r + 2);
  let m = 0;
  const add = (v) => {
    let i = m++;
    while (i && w[i - 1] > v) {
      w[i] = w[i - 1];
      i--;
    }
    w[i] = v;
  };
  const cut = (v) => {
    let i = 0;
    while (w[i] !== v) i++;
    m--;
    for (; i < m; i++) w[i] = w[i + 1];
  };
  for (let i = 0; i < Math.min(r, n); i++) add(src[o + i * st]);
  for (let i = 0; i < n; i++) {
    if (i + r < n) add(src[o + (i + r) * st]);
    if (i - r - 1 >= 0) cut(src[o + (i - r - 1) * st]);
    dst[o + i * st] = w[m >> 1];
  }
}

/* opt.soft: how hard to push drums out of the music side */
export async function separateDrums(x, sr, N, hop, rt, rf, soft, onProgress, stopped) {
  const pl = createFft(N),
    B = N / 2 + 1,
    tot = Math.ceil(x.length / hop) + 1,
    CH = 512,
    M = rt + 2;
  const tune = new Float32Array(x.length),
    hits = new Float32Array(x.length),
    re = new Float64Array(N),
    im = new Float64Array(N),
    gain = (2 * hop) / N;
  for (let c0 = 0; c0 < tot; c0 += CH) {
    const a = Math.max(0, c0 - M),
      b = Math.min(tot, c0 + CH + M),
      n = b - a,
      R = new Float32Array(n * B),
      I = new Float32Array(n * B),
      A = new Float32Array(n * B),
      Hm = new Float32Array(n * B),
      Pm = new Float32Array(n * B);
    for (let f = 0; f < n; f++) {
      if (f % 32 === 31) await takeBreak();
      const at = (a + f) * hop - N / 2;
      for (let i = 0; i < N; i++) {
        re[i] = (x[at + i] || 0) * pl.w[i];
        im[i] = 0;
      }
      pl.go(re, im);
      for (let k = 0; k < B; k++) {
        const q = f * B + k;
        R[q] = re[k];
        I[q] = im[k];
        A[q] = Math.hypot(re[k], im[k]);
      }
    }
    for (let k = 0; k < B; k++) {
      runningMedian(A, k, B, n, rt, Hm);
      if (k % 32 === 31) await takeBreak();
    }
    for (let f = 0; f < n; f++) {
      runningMedian(A, f * B, 1, B, rf, Pm);
      if (f % 16 === 15) await takeBreak();
    }
    for (let f = c0 - a; f < Math.min(n, c0 - a + CH); f++) {
      if (f % 16 === 15) await takeBreak();
      const at = (a + f) * hop - N / 2;
      for (const [out, side] of [
        [tune, 0],
        [hits, 1],
      ]) {
        for (let k = 0; k < B; k++) {
          const q = f * B + k,
            h = Hm[q] * Hm[q],
            p = Pm[q] * Pm[q];
          const g = side ? p / (p + h * 1.5 + 1e-12) : h / (h + p * soft + 1e-12);
          re[k] = R[q] * g;
          im[k] = -I[q] * g;
          if (k && k < N / 2) {
            re[N - k] = re[k];
            im[N - k] = -im[k];
          }
        }
        pl.go(re, im);
        for (let i = 0; i < N; i++) {
          const t = at + i;
          if (t >= 0 && t < x.length) out[t] += ((re[i] * pl.w[i]) / N) * gain;
        }
      }
    }
    if (stopped()) return null;
    onProgress(Math.min(1, (c0 + CH) / tot));
    await nextTask();
  }
  return { tune, hits };
}
