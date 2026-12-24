/* Puts ideas into the project. An idea only replaces what is on the selected track, so people can keep trying until they
   like it. When something else is selected, it goes on an empty track of its kind or a new one. */
import { placeChords, progressionChords, writeBass, writeBeat, writeChords, writeMelody } from '../music/compose.js';
import { findChords } from '../music/find-chords.js';
import { BEATS, PROGRESSIONS } from '../music/library.js';
import { TRACK_COLORS } from '../util.js';
import { createNote, createTrack, currentTrack, mergeDuplicates, nextColor, songEnd, state } from './state.js';

/* sounds: the first is for the first track of a kind, the rest keep further tracks from sounding the same */
const KINDS = {
  melody: { name: 'Melody', type: 'synth', sounds: ['chip25', 'flute', 'celesta', 'whistle'], color: TRACK_COLORS[0] },
  chords: { name: 'Chords', type: 'synth', sounds: ['piano', 'epiano', 'strings'], color: TRACK_COLORS[1] },
  bass: { name: 'Bass', type: 'synth', sounds: ['finger', 'sub', 'cello'], color: TRACK_COLORS[2] },
  drums: { name: 'Drums', type: 'drums', sounds: ['punch', 'lofi', 'rock'], color: TRACK_COLORS[3] },
};
const NEW_SONG_BARS = 8;

const DEFAULT_KEY = { root: 0, minor: false };
export const songKey = () => state.project.key ?? DEFAULT_KEY;

const isEmpty = (track, from, to) => !track.notes.some((n) => n.s < to - 1e-6 && n.s + n.l > from + 1e-6);

/* the tracks of one kind that didn't come from a song the person opened */
const tracksFor = (kind) =>
  state.project.tracks.filter((t) => t.role === kind && t.type === KINDS[kind].type && !t.source);

/* Melody, then Melody 2, Melody 3 and so on */
function newTrack(kind) {
  const { name, type, sounds, color } = KINDS[kind];
  const { tracks } = state.project;
  const isUsed = (key, value) => tracks.some((t) => t[key] === value);
  let title = name;
  for (let i = 2; isUsed('name', title); i++) title = `${name} ${i}`;
  const inst = sounds.find((sound) => !isUsed('inst', sound)) ?? sounds[0];
  const track = createTrack(title, type, inst, isUsed('color', color) ? nextColor() : color, [], { role: kind });
  tracks.push(track);
  return track;
}

/**
 * Where an idea could go.
 * @returns to       the track it goes to unless the person says otherwise, or null for a new one
 * @returns replace  a track with music on it that it could replace, or null
 */
export function placesForIdea(kind) {
  const [from, to] = rangeForIdeas();
  const own = tracksFor(kind);
  const selected = own.find((t) => t === currentTrack());
  const isFull = (t) => !isEmpty(t, from, to);
  const last = own.filter((t) => t.idea && isFull(t)).pop();
  const replace = selected && isFull(selected) ? selected : (last ?? own.filter(isFull).pop() ?? null);
  /* what people played themselves is only replaced when they ask for it */
  if (selected && (selected.idea || !isFull(selected))) return { to: selected, replace };
  return { to: own.find((t) => !isFull(t)) ?? null, replace };
}

/* target: a track, or null for a new one */
function putNotes(kind, target, from, to, notes) {
  const track = target ?? newTrack(kind);
  track.idea = true;
  track.notes = track.notes.filter((n) => n.s < from - 1e-6 || n.s >= to - 1e-6);
  track.notes.push(...notes.map((n) => createNote(n.s, n.l, n.p, n.v)));
  return track;
}

/* chords: from placeChords(). Returns the track they went to */
export function addChords(chords, style) {
  const from = chords[0].s;
  const last = chords[chords.length - 1];
  const to = last.s + last.l;
  const own = tracksFor('chords');
  const target =
    own.find((t) => t === currentTrack()) ?? own.find((t) => t.idea) ?? own.find((t) => isEmpty(t, from, to));
  return putNotes('chords', target, from, to, writeChords(chords, style));
}

/* the track that something played by the person goes to: the open one if it is the right kind, else the first one that
   didn't come from a song they opened */
export function trackForPlaying(kind) {
  const own = tracksFor(kind);
  return own.find((t) => t === currentTrack()) ?? own[0];
}

export const soundForPlaying = (kind) => trackForPlaying(kind)?.inst ?? KINDS[kind].sounds[0];

/**
 * Adds something the person played themselves. The track stops counting as an idea, so that adding ready-made ones
 * later doesn't wipe it out.
 * @param how  'replace' what is there now, 'mix' the two, or put it on a 'new' track
 */
export function addPlayed(kind, notes, from, to, how) {
  const track = (how === 'new' ? null : trackForPlaying(kind)) ?? newTrack(kind);
  delete track.idea;
  if (how === 'replace') track.notes = track.notes.filter((n) => n.s < from - 1e-6 || n.s >= to - 1e-6);
  track.notes.push(...notes.map((n) => createNote(from + n.s, n.l, n.p, n.v)));
  mergeDuplicates(track);
  return track;
}

/* beats, bass and melodies fill the loop if there is one, else the whole song */
export function rangeForIdeas() {
  const { loop, bpb, tracks } = state.project;
  if (loop.on && loop.b > loop.a) return [loop.a, loop.b];
  const isBlank = tracks.every((t) => !t.notes.length && !t.clips.length);
  return [0, isBlank ? NEW_SONG_BARS * bpb : songEnd()];
}

/* the chords already in the music. Other tracks of the same kind only count when there is nothing else to go by */
function chordsUnder(kind, target, from, to) {
  const { tracks, bpb } = state.project;
  const others = tracks.filter((t) => t.role !== kind);
  const hasNotes = others.some((t) => t.type === 'synth' && t.notes.length);
  return findChords(hasNotes ? others : tracks.filter((t) => t !== target), songKey(), from, to, bpb);
}

/* target: a track to put it on, or null for a new one. Leave it out to follow what is selected */
export function addBass(style, target = placesForIdea('bass').to) {
  const [from, to] = rangeForIdeas();
  return putNotes('bass', target, from, to, writeBass(chordsUnder('bass', target, from, to), style));
}

export function addMelody(style, seed, target = placesForIdea('melody').to) {
  const [from, to] = rangeForIdeas();
  const chords = chordsUnder('melody', target, from, to);
  return putNotes('melody', target, from, to, writeMelody(chords, songKey(), style, seed));
}

export function addBeat(beat, target = placesForIdea('drums').to) {
  const [from, to] = rangeForIdeas();
  const notes = writeBeat(beat, from, Math.ceil((to - from) / 4)).filter((n) => n.s < to - 1e-6);
  return putNotes('drums', target, from, to, notes);
}

/* an empty project with a track ready for each part */
export function createBlankSong() {
  const make = (kind) => {
    const { name, type, sounds, color } = KINDS[kind];
    return createTrack(name, type, sounds[0], color, [], { role: kind });
  };
  return {
    name: 'My song',
    bpm: 120,
    bpb: 4,
    key: { ...DEFAULT_KEY },
    loop: { on: false, a: 0, b: 16 },
    sources: [],
    tracks: ['melody', 'chords', 'bass', 'drums'].map(make),
  };
}

/* a whole short song in one mood. The seed decides the key and the tune, so every press gives a different one */
export function createStarter(starter, seed) {
  const project = createBlankSong();
  const byName = (list, name) => list.find((x) => x.name === name);
  project.name = starter.name + ' song';
  project.bpm = starter.bpm;
  project.key = { root: seed % 12, minor: starter.minor };
  const chords = placeChords(progressionChords(byName(PROGRESSIONS, starter.chords), project.key), 0, 4, 4);
  const parts = [
    [writeMelody(chords, project.key, starter.melody, seed), starter.melodyInst, { echo: 0.2 }],
    [writeChords(chords, starter.style), starter.inst, { vol: 0.6, space: 0.2 }],
    [writeBass(chords, starter.bass), starter.bassInst, { vol: 0.75 }],
    [writeBeat(byName(BEATS, starter.beat), 0, chords.length), starter.kit, {}],
  ];
  parts.forEach(([notes, inst, more], i) =>
    Object.assign(
      project.tracks[i],
      { inst, idea: true, notes: notes.map((n) => createNote(n.s, n.l, n.p, n.v)) },
      more,
    ),
  );
  return project;
}
