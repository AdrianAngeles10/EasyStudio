/* The "Make it sound more…" buttons. Each one changes the key, speed, loudness, drums and sounds together. */
import { findKey } from '../analysis/key.js';
import { writeChords } from '../music/compose.js';
import { findChords } from '../music/find-chords.js';
import { BEATS, MOODS } from '../music/library.js';
import { scaleOf } from '../music/theory.js';
import { clamp } from '../util.js';
import { addBeat } from './ideas.js';
import { sectionAt } from './sections.js';
import { createNote, createTrack, nextColor, songEnd, state } from './state.js';

const SLOWEST = 60;
const FASTEST = 180;
const KICK = 0,
  HAT = 3,
  OPEN_HAT = 4,
  CRASH = 6;

const tracksOf = (type) => state.project.tracks.filter((track) => track.type === type);

/* rewrites the song in the major or minor key on the same root: the notes that differ move by one */
function changeKeyMood(minor) {
  const { key } = state.project;
  if (key.minor === minor) return false;
  const from = scaleOf(key);
  const to = scaleOf({ ...key, minor });
  for (const track of tracksOf('synth'))
    for (const n of track.notes) if (from.includes(n.p % 12) && !to.includes(n.p % 12)) n.p += minor ? -1 : 1;
  state.project.key = { ...key, minor };
  return true;
}

function changeSpeed(by) {
  const { project } = state;
  const wanted = Math.round(project.bpm * by);
  const bpm =
    by > 1 ? Math.max(project.bpm, Math.min(FASTEST, wanted)) : Math.min(project.bpm, Math.max(SLOWEST, wanted));
  const changed = bpm !== project.bpm;
  project.bpm = bpm;
  return changed && (by > 1 ? 'faster' : 'slower');
}

function changeTracks({ tone = 0, space = 0, loudness = 1 }) {
  for (const track of state.project.tracks) {
    if (track.type === 'synth') track.tone = clamp(track.tone + tone, 0.45, 1);
    track.space = clamp(track.space + space, 0, 0.5);
    for (const n of track.notes) n.v = clamp(n.v * loudness, 0.25, 1);
  }
}

/* only the drum hits on the beat and halfway between beats stay */
function thinDrums() {
  for (const track of tracksOf('drums'))
    track.notes = track.notes.filter((n) => {
      const isMain = Math.abs(n.s * 2 - Math.round(n.s * 2)) < 0.2;
      return isMain && n.p !== CRASH && n.p !== OPEN_HAT;
    });
}

/* a kick on every beat and a hat on every half, wherever there are drums already */
function fillDrums() {
  const track = tracksOf('drums').find((t) => t.notes.length);
  if (!track) return addBeat(BEATS.find((beat) => beat.name === 'Rock'));
  const { bpb } = state.project;
  const bars = new Set(track.notes.map((n) => Math.floor(n.s / bpb)));
  const isFree = (s, p) => !track.notes.some((n) => n.p === p && Math.abs(n.s - s) < 0.12);
  for (const bar of bars)
    for (let step = 0; step < bpb * 2; step++) {
      const s = bar * bpb + step / 2;
      if (step % 2 === 0 && isFree(s, KICK)) track.notes.push(createNote(s, 0.25, KICK, 0.75));
      if (isFree(s, HAT) && isFree(s, OPEN_HAT)) track.notes.push(createNote(s, 0.25, HAT, 0.6));
    }
}

/* long bass notes turn into a run of short ones */
function drivingBass() {
  for (const track of tracksOf('synth').filter((t) => t.role === 'bass'))
    track.notes = track.notes.flatMap((n) => {
      if (n.l <= 1) return [n];
      const count = Math.round(n.l * 2);
      return Array.from({ length: count }, (_, i) => createNote(n.s + i / 2, 0.42, n.p, i % 2 ? n.v * 0.85 : n.v));
    });
}

/* ---- fuller: one new layer for each press ---- */

const LAYERS = [
  { role: 'pad', name: 'Strings', inst: 'strings', style: 'held', up: 0, vol: 0.45, space: 0.3 },
  { role: 'sparkle', name: 'Sparkle', inst: 'celesta', style: 'roll', up: 12, vol: 0.4, space: 0.3 },
];

function addLayer() {
  const { project } = state;
  const layer = LAYERS.find(({ role }) => !project.tracks.some((t) => t.role === role && t.notes.length));
  if (!layer) return null;
  const synths = tracksOf('synth').filter((t) => !LAYERS.some(({ role }) => role === t.role));
  const isPlaying = (chord) =>
    synths.some((t) => t.notes.some((n) => n.s < chord.s + chord.l - 0.1 && n.s + n.l > chord.s + 0.1));
  let chords = findChords(synths, project.key, 0, songEnd(), project.bpb).filter(isPlaying);
  if (layer.role === 'sparkle') {
    const chorus = chords.filter((chord) => sectionAt(chord.s)?.name === 'Chorus');
    if (chorus.length) chords = chorus;
  }
  if (!chords.length) return null;
  const { role, name, inst, style, up, vol, space } = layer;
  const notes = writeChords(chords, style).map((n) => createNote(n.s, n.l, n.p + up, n.v));
  const track = createTrack(name, 'synth', inst, nextColor(), notes, { role, vol, space });
  project.tracks.push(track);
  return track;
}

/* ---- the buttons ---- */

function useSounds(sounds) {
  const done = new Set(); // only the first track of each kind, or two melodies would end up sounding the same
  for (const track of state.project.tracks) {
    const kind = track.type === 'drums' ? 'drums' : track.role;
    if (!sounds[kind] || track.type === 'audio' || done.has(kind)) continue;
    track.inst = sounds[kind];
    done.add(kind);
  }
}

const CHANGES = {
  happier() {
    const moved = changeKeyMood(false);
    const speed = changeSpeed(1.06);
    changeTracks({ tone: 0.15, loudness: 1.05 });
    return [moved && 'happier chords', speed, 'brighter'];
  },
  sadder() {
    const moved = changeKeyMood(true);
    const speed = changeSpeed(0.92);
    changeTracks({ tone: -0.1, space: 0.08, loudness: 0.92 });
    return [moved && 'sadder chords', speed, 'softer'];
  },
  calmer() {
    const speed = changeSpeed(0.9);
    changeTracks({ tone: -0.1, space: 0.1, loudness: 0.85 });
    thinDrums();
    return [speed, 'softer', tracksOf('drums').some((t) => t.notes.length) && 'fewer drum hits'];
  },
  intense() {
    const speed = changeSpeed(1.08);
    changeTracks({ tone: 0.15, space: -0.05, loudness: 1.15 });
    fillDrums();
    drivingBass();
    return [speed, 'louder', 'busier drums and bass'];
  },
  fuller() {
    const track = addLayer();
    return track ? [`a new ${track.name} track`] : [];
  },
};

/* changes the song and says what it did, as a list of short phrases. An empty list means there was nothing to do */
export function applyMood(id, keepSounds) {
  const { project } = state;
  const heard = tracksOf('synth').flatMap((t) => t.notes.map((n) => ({ p: n.p, d: n.l, a: n.v })));
  if (!heard.length && !tracksOf('drums').some((t) => t.notes.length)) return [];
  project.key ??= findKey(heard);
  const did = CHANGES[id]().filter(Boolean);
  const { sounds } = MOODS.find((mood) => mood.id === id);
  if (!keepSounds && sounds) {
    useSounds(sounds);
    did.push('new sounds');
  }
  return did;
}
