/* Drum hits seen as a grid: sixteen steps to a bar, counted from the start of the song. Hits that are a little early or
   late belong to the step they are closest to, and keep their own timing. */
import { createNote, songEnd, state } from './state.js';

export const STEPS_PER_BEAT = 4;
const HIT_LENGTH = 0.25;
const NEW_SONG_BARS = 8;

export const stepsPerBar = () => state.project.bpb * STEPS_PER_BEAT;

const stepOf = (n) => Math.round(n.s * STEPS_PER_BEAT);

/* the hits of one bar as a map from "drum:step in the bar" to its notes */
export function hitsInBar(track, bar) {
  const steps = stepsPerBar();
  const hits = new Map();
  for (const n of track.notes) {
    const step = stepOf(n) - bar * steps;
    if (step < 0 || step >= steps) continue;
    const key = `${n.p}:${step}`;
    if (!hits.has(key)) hits.set(key, []);
    hits.get(key).push(n);
  }
  return hits;
}

/* turns one square on or off in each of these bars. Squares that are on already keep the hit they have */
export function setStep(track, drum, step, isOn, loudness, bars) {
  const steps = stepsPerBar();
  const wanted = new Set(bars.map((bar) => bar * steps + step));
  const isHere = (n) => n.p === drum && wanted.has(stepOf(n));
  if (!isOn) {
    track.notes = track.notes.filter((n) => !isHere(n));
    return;
  }
  for (const n of track.notes) if (isHere(n)) wanted.delete(stepOf(n));
  for (const at of wanted) track.notes.push(createNote(at / STEPS_PER_BEAT, HIT_LENGTH, drum, loudness));
}

export function clearBars(track, bars) {
  const steps = stepsPerBar();
  const gone = new Set(bars);
  track.notes = track.notes.filter((n) => !gone.has(Math.floor(stepOf(n) / steps)));
}

/* makes these bars the same as one bar */
export function copyBar(track, from, bars) {
  const { bpb } = state.project;
  const others = bars.filter((bar) => bar !== from);
  const hits = [...hitsInBar(track, from).values()].flat();
  clearBars(track, others);
  for (const bar of others)
    for (const n of hits) track.notes.push(createNote(Math.max(0, n.s + (bar - from) * bpb), n.l, n.p, n.v));
}

/* a loop of one bar is there to listen while tapping, so it doesn't limit what "every bar" means */
export function hasLongLoop() {
  const { loop, bpb } = state.project;
  return loop.on && loop.b - loop.a > bpb + 0.01;
}

/* every bar of the loop, or of the song. A song that is only drums so far gets room to grow */
export function allBars(track) {
  const { loop, bpb, tracks } = state.project;
  let [from, to] = [0, songEnd()];
  if (hasLongLoop()) [from, to] = [loop.a, loop.b];
  else if (!tracks.some((t) => t !== track && (t.notes.length || t.clips.length)))
    to = Math.max(to, NEW_SONG_BARS * bpb);
  return barsBetween(from, to);
}

export function barsBetween(from, to) {
  const { bpb } = state.project;
  const first = Math.floor(from / bpb + 0.01);
  return Array.from({ length: Math.max(1, Math.ceil(to / bpb - 0.01) - first) }, (_, i) => first + i);
}
