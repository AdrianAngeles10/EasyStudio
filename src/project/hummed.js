/* Fits what somebody hummed or beatboxed into the song: onto the beat, into the key and into the right octave. */
import { nearestInScale, scaleOf } from '../music/theory.js';
import { clamp } from '../util.js';

const MIDDLE = { melody: 72, bass: 38 }; // about where each part usually sits
const LOWEST = { melody: 48, bass: 28 };
const MOST_KEYS_OFF = 6;
const WORTH_MOVING = 0.25; // a wrong note or two is no reason to move everything
const DRUM_LENGTH = 0.25;

/* how well each quarter of a beat attracts a note: people mean the beat and the half beat more often than between */
const PULL = [0, 0.07, 0.02, 0.07];

function closestStep(beat) {
  const middle = Math.round(beat * 4);
  let best = { cost: Infinity };
  for (let step = middle - 1; step <= middle + 1; step++) {
    const cost = Math.abs(beat - step / 4) + PULL[((step % 4) + 4) % 4];
    if (cost < best.cost) best = { cost, beat: step / 4 };
  }
  return best;
}

/* everyone is a little late, and by about the same amount each time: find that amount, in beats */
export function findDelay(starts) {
  let best = { cost: Infinity, delay: 0 };
  for (let delay = -0.12; delay <= 0.3; delay += 0.01) {
    const cost =
      starts.reduce((sum, s) => sum + closestStep(s - delay).cost, 0) + Math.abs(delay) * 0.15 * starts.length;
    if (cost < best.cost) best = { cost, delay };
  }
  return best.delay;
}

/* notes: { s, l } in beats. Returns them on the beat, with the small gaps between them closed */
function lineUp(notes) {
  const delay = findDelay(notes.map((n) => n.s));
  const out = notes.map((n) => ({ ...n, s: Math.max(0, closestStep(n.s - delay).beat) }));
  out.forEach((n, i) => {
    const next = out[i + 1]?.s ?? Infinity;
    const end = Math.round((n.s + n.l) * 4) / 4;
    n.l = Math.max(0.25, (next - end <= 0.25 && next < Infinity ? next : Math.min(end, next)) - n.s);
  });
  return out;
}

/* only one voice at a time: of two notes on the same step, the longer one stays */
function oneAtATime(notes) {
  const out = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.s - n.s) < 0.01) {
      if (n.l > last.l) out[out.length - 1] = n;
    } else out.push(n);
  }
  return out;
}

/* how many keys to move a tune so that it fits the key. Staying put wins unless moving helps a lot */
export function keysToFit(notes, key) {
  const scale = scaleOf(key);
  const total = notes.reduce((sum, n) => sum + n.l, 0) || 1;
  const fit = (keys) => notes.reduce((sum, n) => sum + (scale.includes((n.p + keys + 120) % 12) ? n.l : 0), 0) / total;
  let best = 0;
  for (let away = 1; away <= MOST_KEYS_OFF; away++)
    for (const keys of [-away, away]) if (fit(keys) - 0.02 * away > fit(best) - 0.02 * Math.abs(best)) best = keys;
  return fit(best) - fit(0) > WORTH_MOVING ? best : 0;
}

/* the key that holds the most of a tune. Tunes like to end on the first note of their key, and to lean on its main chord */
export function keyOfTune(notes) {
  const total = notes.reduce((sum, n) => sum + n.l, 0) || 1;
  const share = (tones) => notes.reduce((sum, n) => sum + (tones.includes(n.p % 12) ? n.l : 0), 0) / total;
  let best = { score: -1 };
  for (let i = 0; i < 24; i++) {
    const key = { root: i % 12, minor: i >= 12 };
    const scale = scaleOf(key);
    const endsHome = notes[notes.length - 1].p % 12 === key.root ? 0.08 : 0;
    const score = share(scale) + 0.15 * share([scale[0], scale[2], scale[4]]) + endsHome;
    if (score > best.score) best = { score, key };
  }
  return best.key;
}

/* whole octaves that bring the tune to where the part belongs */
function octaves(notes, kind) {
  const sorted = notes.map((n) => n.p).sort((a, b) => a - b);
  let shift = Math.round((MIDDLE[kind] - sorted[sorted.length >> 1]) / 12) * 12;
  while (sorted[0] + shift < LOWEST[kind]) shift += 12;
  return shift;
}

/**
 * @param heard            notes from readNotes() or hits from readBeatbox(), with times in beats: { s, l, p, v }
 * @param options.kind     'melody', 'bass' or 'drums'
 * @param options.onBeat   line everything up with the beat
 * @param options.key      move the notes into this key, or null to leave them as they were sung
 */
export function fitHummed(heard, { kind, onBeat, key }) {
  const isDrums = kind === 'drums';
  let notes = heard.filter((n) => n.s > -0.4).map((n) => ({ ...n, l: isDrums ? DRUM_LENGTH : n.l }));
  if (!notes.length) return [];
  if (isDrums) {
    if (onBeat) {
      const delay = findDelay(notes.map((n) => n.s));
      notes = notes.map((n) => ({ ...n, s: closestStep(n.s - delay).beat }));
    }
    const seen = new Set();
    return notes
      .map((n) => ({ ...n, s: Math.max(0, n.s) }))
      .filter((n) => !seen.has(n.s + ':' + n.p) && seen.add(n.s + ':' + n.p));
  }
  if (onBeat) notes = oneAtATime(lineUp(notes));
  const keys = key ? keysToFit(notes, key) : 0;
  const move =
    keys +
    octaves(
      notes.map((n) => ({ ...n, p: n.p + keys })),
      kind,
    );
  return notes.map((n) => {
    const p = n.p + move;
    return { ...n, s: Math.max(0, n.s), p: clamp(key ? nearestInScale(p, key) : p, 21, 108) };
  });
}
