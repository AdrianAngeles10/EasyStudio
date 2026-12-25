/* Turns tracks into something that can be written on staves: bars holding notes and rests with ordinary lengths. */
import { relativeKey } from '../music/theory.js';
import { median } from './numbers.js';

export const TICKS = 12; // in a beat, so that both quarters and thirds of a beat are whole numbers
const FOURTH = TICKS / 4;
const THIRD = TICKS / 3;

/* how many sharps (or flats, below 0) each major key has, from C upwards */
const SIGNS_IN_KEY = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
export const signsFor = (key) => (key ? SIGNS_IN_KEY[(key.minor ? relativeKey(key) : key).root] : 0);

/* what the numbers at the start say for a bar of so many beats */
export const timeFor = (beats) => (Number.isInteger(beats) ? [beats, 4] : [Math.round(beats * 2), 8]);

/* letters as steps above C, along the circle of fifths: F C G D A E B */
const FIFTHS = [3, 0, 4, 1, 5, 2, 6];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const mod = (a, b) => ((a % b) + b) % b;

/* The name of a pitch that suits the key: F# in G major is the same key on the piano as Gb in D flat major.
   Returns white, the white key it is written on (counted from the lowest C), and change, -1 for flat to 1 for sharp */
export function spell(pitch, signs, isMinor) {
  let fifth = signs - (isMinor ? 2 : 3);
  while (mod(fifth * 7, 12) !== mod(pitch, 12)) fifth++;
  const letter = FIFTHS[mod(fifth + 1, 7)];
  const change = Math.floor((fifth + 1) / 7);
  return { white: letter + 7 * Math.round((pitch - 12 - NATURAL[letter] - change) / 12), change };
}

/* the clefs, with the white key on the middle line. up is how many octaves higher the notes are written than they sound */
const CLEFS = {
  G: { sign: 'G', middle: 34, up: 0 },
  high: { sign: 'G', middle: 34, up: -1 },
  F: { sign: 'F', middle: 22, up: 0 },
  low: { sign: 'F', middle: 22, up: 1 },
  drums: { sign: 'drums', middle: 34, up: 0 },
};
const chooseClef = (pitch) => CLEFS[pitch > 84 ? 'high' : pitch >= 58 ? 'G' : pitch >= 43 ? 'F' : 'low'];

/* where each drum is written, counted in steps from the middle line, in the order of DRUM_NAMES */
const DRUM_PLACES = [
  { step: -3 },
  { step: 1 },
  { step: 1, cross: true },
  { step: 5, cross: true },
  { step: 5, cross: true, open: true },
  { step: 3 },
  { step: 6, cross: true },
];

/* moves every note onto the closest quarter of a beat, or third where that fits clearly better */
function onGrid(notes) {
  const beats = new Map();
  for (const n of notes) {
    const beat = Math.floor(n.s + 0.1);
    if (!beats.has(beat)) beats.set(beat, []);
    beats.get(beat).push(n.s - beat);
  }
  const inThirds = new Set();
  for (const [beat, places] of beats) {
    const off = (parts) => places.reduce((sum, p) => sum + Math.abs(p * parts - Math.round(p * parts)) / parts, 0);
    if (places.some((p) => p > 0.2 && p < 0.9) && off(3) < off(4) * 0.5) inThirds.add(beat);
  }
  const snap = (time) => {
    const beat = Math.floor(time + 1e-6);
    const unit = inThirds.has(beat) ? THIRD : FOURTH;
    return beat * TICKS + Math.round(((time - beat) * TICKS) / unit) * unit;
  };
  const placed = notes.map((n) => {
    const from = snap(n.s);
    const unit = inThirds.has(Math.floor(from / TICKS)) ? THIRD : FOURTH;
    return { from, to: Math.max(from + unit, snap(n.s + n.l)), p: n.p };
  });
  return { placed, inThirds };
}

/* one thing after another: chords, each lasting until it ends or the next one starts */
function makeLine(placed, isDrums) {
  const chords = new Map();
  for (const n of placed) {
    if (!chords.has(n.from)) chords.set(n.from, { from: n.from, to: 0, pitches: new Set() });
    const chord = chords.get(n.from);
    chord.pitches.add(n.p);
    chord.to = Math.max(chord.to, n.to);
  }
  const line = [...chords.values()].sort((a, b) => a.from - b.from);
  line.forEach((chord, i) => {
    const next = line[i + 1]?.from ?? Infinity;
    const rest = next - chord.to;
    /* nobody writes the tiny gap between two notes as a rest */
    if (rest < 0 || rest <= TICKS / 2) chord.to = next;
    if (isDrums) chord.to = Math.min(next, (Math.floor(chord.from / TICKS) + 1) * TICKS);
  });
  return line;
}

/* the ordinary lengths: what is drawn and how many dots it has */
const VALUES = [
  [48, 0, 0],
  [36, 1, 1],
  [24, 1, 0],
  [18, 2, 1],
  [12, 2, 0],
  [9, 3, 1],
  [6, 3, 0],
  [3, 4, 0],
];
const TRIPLET_VALUES = [
  [8, 2, 0],
  [4, 3, 0],
];

/* cuts a stretch of time inside a bar into ordinary lengths that show where the beats are */
function cut(from, to, barStart, inThirds, isRest) {
  const pieces = [];
  let now = from;
  while (now < to) {
    const beat = Math.floor(now / TICKS);
    const into = now - beat * TICKS;
    const left = to - now;
    if (inThirds.has(beat) && (into || left < TICKS)) {
      const [ticks, value, dots] = TRIPLET_VALUES.find(([t]) => t <= Math.min(left, TICKS - into)) ?? [left, 3, 0];
      pieces.push({ from: now, ticks, value, dots, triplet: beat });
      now += ticks;
      continue;
    }
    const place = beat - barStart / TICKS;
    const fits = ([ticks]) => {
      if (ticks > left) return false;
      if (into) return ticks <= TICKS - into || (!isRest && into === TICKS / 2 && ticks === TICKS && place % 2 === 0);
      if (place % 2) return ticks <= TICKS || (!isRest && ticks === 18) || (!isRest && ticks === 24 && place === 1);
      if (place % 4) return ticks <= 24;
      return !(isRest && ticks === 18);
    };
    const [ticks, value, dots] = VALUES.find(fits) ?? [left, 4, 0];
    pieces.push({ from: now, ticks, value, dots });
    now += ticks;
  }
  return pieces;
}

function writeBars(line, bars, barTicks, inThirds) {
  const out = Array.from({ length: bars }, () => []);
  const write = (from, to, pitches) => {
    let now = from;
    while (now < to) {
      const bar = Math.floor(now / barTicks);
      if (bar >= bars) return;
      const start = bar * barTicks;
      const stop = Math.min(to, start + barTicks);
      if (!pitches && now === start && stop === start + barTicks)
        out[bar].push({ from: now, ticks: barTicks, wholeBar: true });
      else
        for (const piece of cut(now, stop, start, inThirds, !pitches))
          out[bar].push({ ...piece, pitches, tied: false });
      now = stop;
    }
    if (!pitches) return;
    const pieces = out.flat().filter((e) => e.pitches === pitches);
    pieces.slice(0, -1).forEach((piece) => (piece.tied = true));
    pieces.slice(1).forEach((piece) => (piece.isHeld = true));
  };
  let now = 0;
  for (const chord of line) {
    if (chord.from > now) write(now, chord.from, null);
    const to = Math.min(chord.to, bars * barTicks);
    write(
      chord.from,
      to,
      [...chord.pitches].sort((a, b) => a - b),
    );
    now = to;
  }
  if (now < bars * barTicks) write(now, bars * barTicks, null);
  return out;
}

/* decides which signs (sharps, flats and naturals) have to be written in a bar */
function nameNotes(bar, clef, signs, isMinor) {
  const written = new Map();
  const fromKey = (white) => {
    const place = FIFTHS.indexOf(mod(white, 7));
    return signs > 0 ? +(place < signs) : -(6 - place < -signs);
  };
  for (const event of bar) {
    if (!event.pitches) continue;
    event.notes = event.pitches.map((p) => {
      const { white, change } = spell(p + clef.up * 12, signs, isMinor);
      const now = written.get(white) ?? fromKey(white);
      written.set(white, change);
      const isKnown = now === change || event.isHeld;
      return {
        step: white - clef.middle,
        sign: isKnown ? null : { '-2': 'ff', '-1': 'f', 0: 'n', 1: 's', 2: 'x' }[change],
      };
    });
  }
}

/* notes shorter than a beat are joined by a beam within each group of beats */
function groupBeams(bar, barStart, barTicks) {
  const size = barTicks % TICKS ? 18 : TICKS;
  const groups = new Map();
  for (const event of bar) {
    if (!event.pitches || event.value < 3) continue;
    const key = Math.floor((event.from - barStart) / size);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  /* a rest or a longer note in between breaks the beam */
  const isNext = (a, b) => a.from + a.ticks === b.from;
  const beams = [];
  for (const events of groups.values()) {
    let run = [];
    for (const event of events) {
      if (run.length && !isNext(run[run.length - 1], event)) {
        if (run.length > 1) beams.push(run);
        run = [];
      }
      run.push(event);
    }
    if (run.length > 1) beams.push(run);
  }
  return beams;
}

/**
 * @param project  the song
 * @param tracks   the tracks to write, from top to bottom
 * @returns staves  { name, clef, bars: [{ events, beams }] }
 */
export function writeScore(project, tracks) {
  const signs = signsFor(project.key);
  const barTicks = Math.round(project.bpb * TICKS);
  const grids = tracks.map((track) => onGrid(track.notes));
  const end = Math.max(1, ...grids.flatMap((grid) => grid.placed.map((n) => n.to)));
  const bars = Math.max(1, Math.ceil((end - TICKS / 2) / barTicks));
  const staves = tracks.map((track, i) => {
    const isDrums = track.type === 'drums';
    const { placed, inThirds } = grids[i];
    const clef = isDrums ? CLEFS.drums : chooseClef(median(track.notes.map((n) => n.p)) ?? 60);
    const written = writeBars(makeLine(placed, isDrums), bars, barTicks, inThirds);
    return {
      name: track.name,
      clef,
      bars: written.map((events, b) => {
        if (isDrums) for (const event of events) event.notes = event.pitches?.map((row) => DRUM_PLACES[row]);
        else nameNotes(events, clef, signs, project.key?.minor);
        return { events, beams: groupBeams(events, b * barTicks, barTicks) };
      }),
    };
  });
  return { title: project.name, bpm: project.bpm, signs, time: timeFor(project.bpb), barTicks, bars, staves };
}
