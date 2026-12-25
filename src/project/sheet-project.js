/* Turns the notes read from sheet music into an editable project. */
import { median } from '../sheet/numbers.js';
import { TRACK_COLORS } from '../util.js';
import { createNote, createTrack, mergeDuplicates, newId } from './state.js';

const LOUDNESS = 0.75;
const MAJOR_KEYS = [0, 7, 2, 9, 4, 11, 6, 1]; // with 0 to 7 sharps

/* Sharps and flats alone fit a major key and its minor twin. A song mostly comes to rest on its home note, so the lowest
   note at the end decides */
function keyFrom(signs, parts) {
  const root = signs >= 0 ? MAJOR_KEYS[signs] : (12 - MAJOR_KEYS[-signs]) % 12;
  const minor = (root + 9) % 12;
  const notes = parts.flat();
  const end = Math.max(...notes.map((n) => n.s + n.l));
  const last = notes.filter((n) => n.s + n.l > end - 0.01).map((n) => n.p);
  return Math.min(...last) % 12 === minor ? { root: minor, minor: true } : { root, minor: false };
}

/* what each staff probably plays */
function nameParts(parts) {
  if (parts.length === 1) return [['Melody', 'melody']];
  const starts = (notes) => new Set(notes.map((n) => n.s)).size;
  const isLow = (notes) => (median(notes.map((n) => n.p)) ?? 60) < 55;
  const isSingle = (notes) => notes.length < starts(notes) * 1.2;
  if (parts.length === 2) return [['Right hand', 'melody'], ['Left hand', isLow(parts[1]) && isSingle(parts[1]) ? 'bass' : 'chords']]; // prettier-ignore
  return parts.map((notes, i) => {
    if (!i) return ['Part 1', 'melody'];
    return ['Part ' + (i + 1), i === parts.length - 1 && isLow(notes) ? 'bass' : 'chords'];
  });
}

/* writes out bars between repeat signs twice. Returns the order to play the bars in */
export function playOrder(bars, withRepeats) {
  const order = [];
  let from = 0;
  bars.forEach((bar, i) => {
    if (bar.starts) from = i;
    order.push(i);
    if (withRepeats && bar.ends) {
      for (let j = from; j <= i; j++) order.push(j);
      from = i + 1;
    }
  });
  return order;
}

/**
 * @param read             what readScore() returned
 * @param options.name     what to call the song
 * @param options.bpm      the speed, which the reader doesn't know
 * @param options.repeats  play the repeated parts twice
 */
export function buildSheetProject({ parts, bars, key, beatsPerBar }, { name, bpm, repeats }) {
  const used = parts.filter((notes) => notes.length);
  const names = nameParts(used);
  const id = Date.now() * 1000 + newId();
  const order = playOrder(bars, repeats);
  const tracks = used.map((notes, t) => {
    const inBar = bars.map((bar) => notes.filter((n) => n.s >= bar.s - 1e-6 && n.s < bar.s + bar.l - 1e-6));
    const written = [];
    let now = 0;
    for (const b of order) {
      for (const n of inBar[b]) written.push(createNote(now + n.s - bars[b].s, n.l, n.p, LOUDNESS));
      now += bars[b].l;
    }
    const [title, role] = names[t];
    const track = createTrack(title, 'synth', used.length > 2 ? 'strings' : 'piano', TRACK_COLORS[t % TRACK_COLORS.length], written, { role }); // prettier-ignore
    mergeDuplicates(track);
    track.source = id;
    return track;
  });
  return {
    name,
    bpm,
    bpb: beatsPerBar || 4,
    sources: [{ id, name, bpm, shift: 0, start: 0 }],
    key: keyFrom(key, used),
    loop: { on: false, a: 0, b: (beatsPerBar || 4) * 4 },
    tracks,
  };
}
