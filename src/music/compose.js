/* Writes parts from chords. Everything returns plain notes: { s start, l length, p pitch or drum row, v loudness }, in
   beats. A chord here also has s and l, saying when it sounds. */
import { CHORD_STYLES } from './library.js';
import { QUALITIES, chordTones, readNumeral, relativeKey, scaleOf, voiceChord } from './theory.js';

const note = (s, l, p, v) => ({ s, l, p, v });

/* random numbers that come out the same for the same seed */
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* a progression written for the other kind of key moves to the one with the same notes, so it always fits */
export function progressionChords(progression, key) {
  const fits = key.minor === (progression.mode === 'minor');
  return progression.chords.map((numeral) => readNumeral(numeral, fits ? key : relativeKey(key)));
}

/* one chord after another, each lasting the same time */
export const placeChords = (chords, start, length, times = 1) =>
  Array.from({ length: chords.length * times }, (_, i) => ({
    ...chords[i % chords.length],
    s: start + i * length,
    l: length,
  }));

/* calls add(beat, beats left) from a chord's start to its end */
function every(chord, step, add) {
  for (let i = 0; i * step < chord.l - 1e-6; i++) add(chord.s + i * step, chord.l - i * step, i);
}

/* plays a chord to a rhythm from CHORD_STYLES. The rhythm goes on from one chord to the next, as a player's hand does,
   counted from the first chord */
function playRhythm(chord, pitches, { every: cycle, hits, spread = 0 }, first, add) {
  /* in a waltz the rhythm begins again with every chord, or it would drift away from the bars */
  if (chord.l % 2) first = chord.s;
  const from = chord.s - first;
  const root = 40 + ((chord.root - 40 + 48) % 12);
  const parts = {
    root: [root],
    fifth: [root + (QUALITIES[chord.quality].notes.find((step) => step >= 6 && step <= 8) ?? 0) - (root > 45 ? 12 : 0)],
    low: [pitches[0]],
  };
  const order = [...pitches, pitches[0] + 12];
  const inside = [];
  for (let start = Math.floor(from / cycle) * cycle; start < from + chord.l; start += cycle)
    for (const hit of hits) {
      const at = start + hit[0];
      if (at >= from - 1e-6 && at < from + chord.l - 0.05) inside.push([at, ...hit.slice(1)]);
    }
  /* a short chord can fall between two hits */
  if (!inside.length) inside.push([from, chord.l * 0.9, 0.6]);
  for (const [at, length, loudness, part] of inside) {
    const notes = part === undefined ? pitches : (parts[part] ?? [order[part % order.length]]);
    notes.forEach((p, i) => {
      const late = i * spread;
      add(note(first + at + late, Math.min(length, from + chord.l - at) - late, p, loudness));
    });
  }
}

export function writeChords(chords, style) {
  const out = [];
  const rhythm = CHORD_STYLES.find((s) => s.id === style && s.hits);
  let before = null;
  for (const chord of chords) {
    const pitches = (before = voiceChord(chord, before));
    const strike = (s, l, v) => pitches.forEach((p) => out.push(note(s, l, p, v)));
    if (rhythm) playRhythm(chord, pitches, rhythm, chords[0].s, (n) => out.push(n));
    else if (style === 'pulse') every(chord, 1, (s, _, i) => strike(s, 0.8, i % 4 ? 0.55 : 0.68));
    else if (style === 'bounce') every(chord, 1, (s) => strike(s + 0.5, 0.35, 0.62));
    else if (style === 'roll') {
      const order = [...pitches, pitches[0] + 12];
      every(chord, 0.5, (s, _, i) => out.push(note(s, 0.55, order[[0, 1, 2, 3, 2, 1][i % 6] % order.length], 0.62)));
    } else if (style === 'groove')
      every(chord, 4, (s, left) => {
        for (const [at, l] of [
          [0, 1.4],
          [1.5, 0.45],
          [2.5, 0.95],
          [3.5, 0.4],
        ])
          if (at < left) strike(s + at, Math.min(l, left - at), at ? 0.58 : 0.7);
      });
    else strike(chord.s, chord.l * 0.97, 0.62);
  }
  /* nothing rings on past the last chord */
  const last = chords[chords.length - 1];
  return out.map((n) => ({ ...n, l: Math.min(n.l, last.s + last.l - n.s) }));
}

export function writeBass(chords, style) {
  const out = [];
  chords.forEach((chord, i) => {
    const root = 28 + ((chord.root - 4 + 12) % 12); // from the lowest string of a bass guitar, one octave
    const next = chords[i + 1] ?? chords[0];
    const tones = chordTones(chord).map((pc) => root + ((pc - chord.root + 12) % 12));
    if (style === 'drive') every(chord, 0.5, (s, _, k) => out.push(note(s, 0.42, root, k % 2 ? 0.68 : 0.8)));
    else if (style === 'octaves') every(chord, 0.5, (s, _, k) => out.push(note(s, 0.4, root + (k % 2 ? 12 : 0), 0.76)));
    else if (style === 'groove')
      every(chord, 4, (s, left) => {
        for (const [at, l, up] of [
          [0, 0.7, 0],
          [0.75, 0.4, 0],
          [1.5, 0.45, 12],
          [2.5, 0.4, 0],
          [3, 0.45, 7],
          [3.5, 0.4, 12],
        ])
          if (at < left) out.push(note(s + at, l, root + up, at ? 0.7 : 0.84));
      });
    else if (style === 'walk')
      every(chord, 1, (s, left, k) => {
        const target = 28 + ((next.root - 4 + 12) % 12);
        const step = left <= 1 && chord.l > 1 ? target + (target > root ? -1 : 1) : tones[k % tones.length];
        out.push(note(s, 0.92, step, 0.76));
      });
    else out.push(note(chord.s, chord.l * 0.95, root, 0.78));
  });
  return out;
}

const ROWS = { kick: 0, snare: 1, clap: 2, hat: 3, open: 4, tom: 5 };
const LOUDNESS = { X: 0.95, x: 0.7, '-': 0.4 };

/* bars of a beat, with a crash to begin and a small fill at the end of every fourth bar */
export function writeBeat(beat, start, bars) {
  const out = [];
  for (let bar = 0; bar < bars; bar++) {
    const at = start + bar * 4;
    const hasFill = bar % 4 === 3 && bars > 1;
    for (const [drum, row] of Object.entries(ROWS))
      [...(beat[drum] || '')].forEach((mark, step) => {
        if (!LOUDNESS[mark] || (hasFill && step >= 12 && drum !== 'kick')) return;
        out.push(note(at + step / 4, 0.25, row, LOUDNESS[mark]));
      });
    if (hasFill) [1, 1, 5, 5].forEach((row, i) => out.push(note(at + 3 + i / 4, 0.25, row, 0.65 + i * 0.09)));
    if (bar === 0 && bars > 3) out.push(note(at, 0.25, 6, 0.6));
  }
  return out;
}

/* rhythms for one bar: [start, length] */
const RHYTHMS = {
  calm: [
    [
      [0, 2],
      [2, 2],
    ],
    [
      [0, 3],
      [3, 1],
    ],
    [
      [0, 1.5],
      [1.5, 2.5],
    ],
    [[0, 4]],
  ],
  catchy: [
    [
      [0, 1],
      [1, 0.5],
      [1.5, 1],
      [2.5, 1.5],
    ],
    [
      [0, 0.75],
      [0.75, 0.75],
      [1.5, 0.5],
      [2, 2],
    ],
    [
      [0.5, 0.5],
      [1, 1],
      [2, 0.5],
      [2.5, 1.5],
    ],
  ],
  busy: [
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.25],
      [1.25, 0.25],
      [1.5, 0.5],
      [2, 0.5],
      [2.5, 0.5],
      [3, 1],
    ],
    [
      [0, 0.75],
      [0.75, 0.25],
      [1, 0.5],
      [1.5, 0.5],
      [2, 0.25],
      [2.25, 0.25],
      [2.5, 0.5],
      [3, 0.5],
      [3.5, 0.5],
    ],
  ],
};

/* A tune that fits the chords. It makes up a two-bar idea and mostly repeats it, because repeating is what makes a tune
   stick, landing on notes of the chord whenever a beat is strong. */
export function writeMelody(chords, key, style, seed) {
  if (!chords.length) return [];
  const random = randomFrom(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const scale = scaleOf(key);
  const ladder = Array.from({ length: 24 }, (_, i) => 65 + i).filter((p) => scale.includes(p % 12));
  const makeIdea = () =>
    [0, 1].map(() => pick(RHYTHMS[style]).map(([at, l]) => ({ at, l, step: pick([-2, -1, -1, 0, 1, 1, 2, 3]) })));
  const ideas = { A: makeIdea(), B: makeIdea() };
  const start = chords[0].s;
  const last = chords[chords.length - 1];
  const bars = Math.ceil((last.s + last.l - start) / 4 - 1e-6);
  const out = [];
  let place = Math.floor(ladder.length / 2);
  for (let bar = 0; bar < bars; bar++) {
    const idea = ideas['AABA'[Math.floor(bar / 2) % 4]][bar % 2];
    if (bar % 4 === 0) place = Math.floor(ladder.length / 2);
    for (const { at, l, step } of idea) {
      const s = start + bar * 4 + at;
      const chord = chords.find((c) => s >= c.s - 1e-6 && s < c.s + c.l - 1e-6);
      if (!chord) continue;
      place += step;
      if (place < 1) place = 2;
      if (place > ladder.length - 2) place = ladder.length - 3;
      if (at % 2 === 0 || l >= 1.5) {
        const tones = chordTones(chord);
        const near = [0, -1, 1, -2, 2].find((d) => tones.includes(ladder[place + d] % 12));
        place += near ?? 0;
      }
      const isEnd = bar === bars - 1 && at >= 2;
      out.push(note(s, (isEnd ? 4 - at : l) * 0.92, ladder[place], at % 1 ? 0.72 : 0.84));
      if (isEnd) break;
    }
  }
  return out;
}
