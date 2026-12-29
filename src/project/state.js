import { nearestInScale, scaleOf } from '../music/theory.js';
import { TRACK_COLORS } from '../util.js';

/* everything the app knows right now. Other modules read and change these fields; nothing else is shared */
export const state = {
  project: null, // the song: tempo, key, loop and tracks. This is what gets saved
  recordings: new Map(), // the opened files by source id: { buf, peaks, analysis, name, drums, music }
  stayInKey: true, // new and dragged notes snap to the song's key
  selection: new Set(), // ids of the selected notes or clips
  trackId: 0,
  tool: 'draw',
  noteLength: 0.5, // length and loudness for the next drawn note
  noteVelocity: 0.8,
  cleaning: false, // is the Clean filter open?
  doubtful: new Set(), // ids of notes the Clean filter has crossed out; they are not played
  nextId: 1,
};

export const LOWEST_PITCH = 21, // the range of a piano, as MIDI note numbers
  HIGHEST_PITCH = 108;

export const newId = () => state.nextId++;

/* after opening a saved project: new ids have to be higher than every id in it. Recordings have their own kind of id */
export function reserveIds(project) {
  const ids = project.tracks.flatMap((t) => [t.id, ...t.notes.map((n) => n.i), ...t.clips.map((c) => c.i)]);
  ids.push(...(project.sections ?? []).map((section) => section.id));
  state.nextId = ids.reduce((most, id) => Math.max(most, id + 1), state.nextId);
}

export const createTrack = (name, type, inst, color, notes = [], more = {}) => ({
  id: newId(),
  name,
  type,
  inst,
  color,
  vol: 0.7,
  tone: 1,
  echo: 0,
  space: 0.1,
  pan: 0, // -1 is left, 1 is right
  fx: [], // the effects, in order. See audio/effects.js
  mute: false,
  solo: false,
  notes,
  clips: [],
  ...more,
});

/* s start and l length in beats, p pitch (or drum row), v loudness 0-1. Found notes also have c, how sure the app is,
   and u once the person has changed them */
export const createNote = (s, l, p, v = 0.8) => ({ i: newId(), s, l, p, v });

export const currentTrack = () => state.project.tracks.find((t) => t.id === state.trackId) || state.project.tracks[0];

export const currentItems = () => (currentTrack().type === 'audio' ? currentTrack().clips : currentTrack().notes);

export const songEnd = () => {
  let e = state.project.bpb;
  for (const t of state.project.tracks) {
    for (const n of t.notes) e = Math.max(e, n.s + n.l);
    for (const c of t.clips) e = Math.max(e, c.s + c.l);
  }
  return Math.ceil(e / state.project.bpb - 0.01) * state.project.bpb;
};

export const secondsPerBeat = () => 60 / state.project.bpm;

export const playRange = () =>
  state.project.loop.on && state.project.loop.b > state.project.loop.a
    ? [state.project.loop.a, state.project.loop.b]
    : [0, songEnd()];

export function isAudible(t) {
  const solo = state.project.tracks.some((x) => x.solo);
  return solo ? t.solo : !t.mute;
}

export const inKey = (p) => !state.project.key || scaleOf(state.project.key).includes(p % 12);

/* the pitch itself, or the closest one in the key when "Stay in key" is on */
export const helpfulPitch = (p) => (state.stayInKey && state.project.key ? nearestInScale(p, state.project.key) : p);

export const selectedItems = () => currentItems().filter((n) => state.selection.has(n.i));

/* the opened song a recording track plays: { id, name, bpm, shift, start }. bpm is the recording's own tempo, shift how
   many keys it is moved up or down, and start the beat where the song was placed */
export const sourceOf = (track) => state.project.sources.find((source) => source.id === track.source);

export const recordingBeats = (track) => {
  const recording = state.recordings.get(track.source);
  return recording ? (recording.buf.duration * sourceOf(track).bpm) / 60 : 0;
};

/* a color no track has yet, if there is one */
export function nextColor() {
  const { tracks } = state.project;
  const used = tracks.map((t) => t.color);
  return TRACK_COLORS.find((c) => !used.includes(c)) ?? TRACK_COLORS[tracks.length % TRACK_COLORS.length];
}

/* two notes on the same key at the same moment become one */
export function mergeDuplicates(t) {
  const seen = new Map();
  t.notes = t.notes.filter((n) => {
    const k = n.p + '|' + n.s.toFixed(3),
      o = seen.get(k);
    if (o) {
      o.l = Math.max(o.l, n.l);
      o.v = Math.max(o.v, n.v);
      if (o.c != null) o.c = n.c == null ? undefined : Math.max(o.c, n.c);
      return false;
    }
    seen.set(k, n);
    return true;
  });
}
