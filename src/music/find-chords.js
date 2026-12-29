/* Works out which chord fits each bar of the music that is already there, so that a new bass line or melody goes with
   any song, whether it was opened from a file or written by hand. */
import { chordTones, chordsInKey, nameChord } from './theory.js';

/* tracks: the tracks to listen to. Returns one chord per bar, from beat `from` to beat `to` */
export function findChords(tracks, key, from, to, bar = 4) {
  const fitting = chordsInKey(key).map(({ root, quality }) => ({ root, quality }));
  const others = Array.from({ length: 24 }, (_, i) => ({ root: i % 12, quality: i < 12 ? 'maj' : 'min' }));
  const same = (a, b) => a.root === b.root && a.quality === b.quality;
  const choices = [...fitting, ...others.filter((c) => !fitting.some((f) => same(f, c)))];
  const notes = tracks.filter((t) => t.type === 'synth').flatMap((t) => t.notes);
  const out = [];
  for (let s = from; s < to - 1e-6; s += bar) {
    const weight = new Float64Array(12);
    let lowest = null;
    for (const n of notes) {
      const heard = Math.min(n.s + n.l, s + bar) - Math.max(n.s, s);
      if (heard <= 0.05) continue;
      weight[n.p % 12] += heard;
      if (!lowest || n.p < lowest.p) lowest = n;
    }
    const total = weight.reduce((a, b) => a + b, 0);
    let best = out.length ? out[out.length - 1] : fitting[0];
    if (total) {
      const score = (chord, i) => {
        const inside = chordTones(chord).reduce((sum, pc) => sum + weight[pc], 0) / total;
        return (
          inside +
          (lowest.p % 12 === chord.root ? 0.2 : 0) +
          (i < fitting.length ? 0.12 : 0) -
          (chord.quality === 'dim' ? 0.1 : 0)
        );
      };
      best = choices.reduce((a, c, i) => (score(c, i) > a.score ? { chord: c, score: score(c, i) } : a), {
        score: -1,
      }).chord;
    }
    out.push({ root: best.root, quality: best.quality, s, l: Math.min(bar, to - s) });
  }
  return out;
}

/* the chord sounding just before a beat, or null if it is quiet there. The Chords track knows best. Some rhythms rest
   before the next chord, so it looks back a whole bar if it has to */
export const chordBefore = (tracks, key, beat) =>
  chordWithin(tracks, key, beat, 2) ?? chordWithin(tracks, key, beat, 4);

function chordWithin(tracks, key, beat, reach) {
  const synths = tracks.filter((t) => t.type === 'synth');
  const from = Math.max(0, beat - reach);
  const isHeard = (n) => n.s < beat - 0.05 && n.s + n.l > from + 0.05;
  const chordTracks = synths.filter((t) => t.role === 'chords' && t.notes.some(isHeard));
  const heard = (chordTracks.length ? chordTracks : synths).flatMap((t) => t.notes.filter(isHeard));
  if (!heard.length) return null;
  return (
    nameChord(heard.map((n) => n.p)) ?? findChords(chordTracks.length ? chordTracks : synths, key, from, beat, reach)[0]
  );
}
