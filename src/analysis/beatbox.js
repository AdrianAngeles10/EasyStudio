/* Turns mouth drums, claps and table taps into drum hits. Every burst of sound is sorted by where its energy is: low
   ("boom") is a kick, a hiss ("ts") is a hat, and anything between ("ka", "psh", a clap) is a snare. */
import { nextTask } from './constants.js';
import { createFft, hann } from './fft.js';

const SIZE = 1024;
const HOP = 0.005; // seconds
const APART = 0.09; // seconds. Nobody hits faster, and the "oom" of a "boom" isn't a second hit
const LOW = 400; // hertz
const HISS = 5200; // where a hiss starts, unless this person's own sounds say otherwise
const HISS_RANGE = [3200, 8000];
const KICK = 0,
  SNARE = 1,
  HAT = 3,
  OPEN_HAT = 4; // rows of DRUM_NAMES

/* loudness in slices of the spectrum, 200 times a second */
async function measure(sound, rate) {
  const fft = createFft(SIZE);
  const shape = hann(SIZE);
  const hop = Math.round(HOP * rate);
  const count = Math.max(0, Math.floor(sound.length / hop));
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  const frames = [];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < SIZE; j++) {
      re[j] = (sound[i * hop + j - SIZE / 2] || 0) * shape[j];
      im[j] = 0;
    }
    fft.go(re, im);
    const frame = { all: 0, low: 0, sum: 0 };
    for (let k = 3; k < SIZE / 2; k++) {
      const power = (re[k] ** 2 + im[k] ** 2) / SIZE;
      const hz = (k * rate) / SIZE;
      frame.all += power;
      frame.sum += power * hz;
      if (hz < LOW) frame.low += power;
    }
    frames.push(frame);
    if (i % 400 === 399) await nextTask();
  }
  return frames;
}

function findStarts(level) {
  const sorted = [...level].sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.99)] ?? 0;
  const floor = Math.max(1e-7, top * 0.004, (sorted[Math.floor(sorted.length * 0.2)] ?? 0) * 4);
  const starts = [];
  for (let i = 1; i < level.length - 6; i++) {
    const before = Math.max(floor / 4, Math.min(level[i - 1], level[Math.max(0, i - 4)], level[Math.max(0, i - 8)]));
    const after = Math.max(...level.slice(i, i + 6));
    if (after < floor || after < before * 5) continue;
    /* the steepest moment nearby is the start */
    let best = i;
    for (let j = i; j < i + 6; j++)
      if (level[j] / (level[j - 1] + floor / 4) > level[best] / (level[best - 1] + floor / 4)) best = j;
    if (starts.length && (best - starts[starts.length - 1]) * HOP < APART) continue;
    starts.push(best);
    i = best + 4;
  }
  return starts;
}

/* everyone's "ka" and "ts" are different, so split this person's sounds where the biggest gap between them is */
function findHissLine(middles) {
  const sorted = [...middles].sort((a, b) => a - b);
  let best = { gap: 1.12, line: HISS };
  for (let i = 1; i < sorted.length; i++) {
    const line = Math.sqrt(sorted[i] * sorted[i - 1]);
    const gap = sorted[i] / sorted[i - 1];
    if (line > HISS_RANGE[0] && line < HISS_RANGE[1] && gap > best.gap) best = { gap, line };
  }
  return best.line;
}

/* hits as { t seconds, p drum row, v loudness } */
export async function readBeatbox(sound, rate) {
  const frames = await measure(sound, rate);
  const level = frames.map((f) => f.all);
  const starts = findStarts(level);
  const heard = starts.map((at, i) => {
    const part = frames.slice(at, Math.min(at + 14, starts[i + 1] ?? Infinity));
    const all = part.reduce((sum, f) => sum + f.all, 1e-12);
    const peak = Math.max(...part.map((f) => f.all));
    return {
      t: at * HOP,
      peak,
      isLow: part.reduce((sum, f) => sum + f.low, 0) / all > 0.5,
      middle: part.reduce((sum, f) => sum + f.sum, 0) / all,
      rings: (level[at + 20] ?? 0) > peak * 0.25, // still going a tenth of a second later
    };
  });
  const line = findHissLine(heard.filter((h) => !h.isLow).map((h) => h.middle));
  const hits = heard.map(({ t, peak, isLow, middle, rings }) => {
    const hat = rings ? OPEN_HAT : HAT;
    return { t, peak, p: isLow ? KICK : middle > line ? hat : SNARE };
  });
  /* loudness is compared with other hits on the same drum: a hiss is always quieter than a boom */
  return hits.map(({ t, p, peak }) => {
    const top = Math.max(...hits.filter((h) => h.p === p).map((h) => h.peak));
    return { t, p, v: Math.min(1, 0.4 + 0.45 * Math.sqrt(peak / top)) };
  });
}
