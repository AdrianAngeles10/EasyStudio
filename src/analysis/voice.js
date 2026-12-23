/* Turns one voice into notes: humming, singing or whistling. Voices slide, wobble and drift out of tune, so this first
   follows the pitch and then looks for the simplest row of steady notes that explains it. */
import { MODEL_RATE, nextTask } from './constants.js';

const HOP = 0.01; // seconds between looks
const WINDOW = 700; // samples compared at each look
const LOWEST = 65; // hertz
const HIGHEST = 2100;
const CLEAR = 0.3; // how unlike itself one wave after another may be and still count as a tone
const LOW_NOTE = 36;
const HIGH_NOTE = 97;
const QUIET = LOW_NOTE - 1; // stands for silence in the row of notes
const SHORTEST = 0.08; // seconds
const COST = { change: 7, wrongPitch: 6, toneInSilence: 1.2, silenceInNote: 1.1 };

/* the pitch (as a note number with decimals, or 0 for none) and loudness, 100 times a second. sound: mono, at
   MODEL_RATE. The method is YIN: find the shortest delay at which the sound matches itself */
export async function followPitch(sound) {
  const hop = Math.round(HOP * MODEL_RATE);
  const longest = Math.floor(MODEL_RATE / LOWEST);
  const shortest = Math.floor(MODEL_RATE / HIGHEST);
  const count = Math.max(0, Math.floor((sound.length - WINDOW - longest) / hop));
  const pitch = new Float32Array(count);
  const loud = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let j = 0; j < WINDOW; j++) sum += sound[i * hop + j] ** 2;
    loud[i] = Math.sqrt(sum / WINDOW);
  }
  const gate = Math.max(0.002, [...loud].sort((a, b) => a - b)[Math.floor(count * 0.95)] * 0.06 || 0);
  const unlike = new Float32Array(longest + 2);
  for (let i = 0; i < count; i++) {
    if (i % 200 === 199) await nextTask();
    if (loud[i] < gate) continue;
    const at = i * hop;
    let total = 0;
    let found = 0;
    unlike[0] = 1;
    for (let lag = 1; lag <= longest; lag++) {
      let sum = 0;
      for (let j = 0; j < WINDOW; j++) sum += (sound[at + j] - sound[at + j + lag]) ** 2;
      total += sum;
      unlike[lag] = total ? (sum * lag) / total : 1;
      /* the bottom of the first deep enough dip */
      if (lag > shortest + 1 && unlike[lag - 1] < 0.15 && unlike[lag] > unlike[lag - 1]) {
        found = lag - 1;
        break;
      }
    }
    if (!found) {
      for (let lag = shortest; lag <= longest; lag++) if (!found || unlike[lag] < unlike[found]) found = lag;
      if (unlike[found] > CLEAR) continue;
    }
    const [a, b, c] = [unlike[found - 1], unlike[found], unlike[found + 1] ?? 1];
    const bend = a + c - 2 * b;
    const lag = found + (found < longest && bend > 0 ? (a - c) / (2 * bend) : 0);
    pitch[i] = 69 + 12 * Math.log2(MODEL_RATE / lag / 440);
  }
  return { pitch, loud };
}

/* how far the singer's own tuning is from a piano, -0.5 to 0.5 of a key */
function findTuning(pitch) {
  let x = 0;
  let y = 0;
  for (let i = 3; i < pitch.length; i++) {
    if (!pitch[i] || !pitch[i - 3] || Math.abs(pitch[i] - pitch[i - 3]) > 0.25) continue; // only while it is steady
    x += Math.cos(2 * Math.PI * pitch[i]);
    y += Math.sin(2 * Math.PI * pitch[i]);
  }
  return Math.atan2(y, x) / (2 * Math.PI);
}

/* the cheapest row of notes: being off pitch costs something, and so does every change of note, so wobbles and slides
   don't become notes of their own. Returns a note number, or QUIET, for every look */
function steadyNotes(pitch) {
  const states = HIGH_NOTE - QUIET;
  const from = [];
  let cost = new Float32Array(states);
  for (const p of pitch) {
    let best = 0;
    for (let k = 1; k < states; k++) if (cost[k] < cost[best]) best = k;
    const next = new Float32Array(states);
    const came = new Uint8Array(states);
    for (let k = 0; k < states; k++) {
      const change = cost[best] + COST.change;
      came[k] = cost[k] <= change ? k : best;
      next[k] = Math.min(cost[k], change);
      if (k === 0) next[k] += p ? COST.toneInSilence : 0;
      else next[k] += p ? Math.min(COST.wrongPitch, (p - (QUIET + k)) ** 2 * 3) : COST.silenceInNote;
    }
    from.push(came);
    cost = next;
  }
  let k = cost.indexOf(Math.min(...cost));
  const path = new Uint8Array(pitch.length);
  for (let i = pitch.length - 1; i >= 0; i--) {
    path[i] = QUIET + k;
    k = from[i][k];
  }
  return path;
}

/* "da da da" on one pitch is three notes: look for places where the voice dips and comes back */
function dipsBetween(loud, from, to) {
  const cuts = [];
  let peak = loud[from];
  let low = from;
  for (let i = from + 1; i < to; i++) {
    if (loud[i] < loud[low]) low = i;
    if (loud[low] < peak * 0.55 && loud[i] > loud[low] * 1.7) {
      /* the new note begins where the voice comes back, not where it faded */
      if (i - 1 - (cuts[cuts.length - 1] ?? from) >= SHORTEST / HOP) cuts.push(i - 1);
      peak = loud[i];
      low = i;
    } else if (loud[i] > peak) {
      peak = loud[i];
      low = i;
    }
  }
  return cuts.filter((cut) => to - cut >= SHORTEST / HOP);
}

/* notes as { t start, d length } in seconds, { p pitch, v loudness } */
export function readNotes({ pitch, loud }) {
  const tuning = findTuning(pitch);
  const path = steadyNotes(pitch.map((p) => p && p - tuning));
  const loudest = Math.max(...loud, 1e-6);
  const notes = [];
  for (let i = 0; i < path.length; ) {
    let end = i + 1;
    while (end < path.length && path[end] === path[i]) end++;
    if (path[i] !== QUIET) {
      const edges = [i, ...dipsBetween(loud, i, end), end];
      for (let j = 0; j + 1 < edges.length; j++) {
        const [a, b] = [edges[j], edges[j + 1]];
        if ((b - a) * HOP < SHORTEST) continue;
        const top = Math.max(...loud.subarray(a, b));
        notes.push({ t: a * HOP + 0.01, d: (b - a) * HOP, p: path[i], v: 0.45 + 0.5 * Math.sqrt(top / loudest) });
      }
    }
    i = end;
  }
  return notes;
}
