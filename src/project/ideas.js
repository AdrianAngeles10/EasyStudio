/* Puts ideas into the project. Each kind of idea has its own track, and a new idea replaces the last one there, so
   people can keep trying until they like it. Tracks that hold anything else are never touched. */
import { placeChords, progressionChords, writeBass, writeBeat, writeChords, writeMelody } from '../music/compose.js';
import { findChords } from '../music/find-chords.js';
import { BEATS, PROGRESSIONS } from '../music/library.js';
import { TRACK_COLORS } from '../util.js';
import { createNote, createTrack, currentTrack, mergeDuplicates, nextColor, songEnd, state } from './state.js';

const KINDS = {
  melody: { name: 'Melody', type: 'synth', inst: 'chip25', color: TRACK_COLORS[0] },
  chords: { name: 'Chords', type: 'synth', inst: 'piano', color: TRACK_COLORS[1] },
  bass: { name: 'Bass', type: 'synth', inst: 'finger', color: TRACK_COLORS[2] },
  drums: { name: 'Drums', type: 'drums', inst: 'punch', color: TRACK_COLORS[3] },
};
const NEW_SONG_BARS = 8;

const DEFAULT_KEY = { root: 0, minor: false };
export const songKey = () => state.project.key ?? DEFAULT_KEY;

const isEmpty = (track, from, to) => !track.notes.some((n) => n.s < to - 1e-6 && n.s + n.l > from + 1e-6);

/* the track for one kind of idea: the one used before, else an empty one meant for this, else a new one */
function trackFor(kind, from, to) {
  const { tracks } = state.project;
  const found =
    tracks.find((t) => t.role === kind && t.idea) ?? tracks.find((t) => t.role === kind && isEmpty(t, from, to));
  if (found) return Object.assign(found, { idea: true });
  const { name, type, inst, color } = KINDS[kind];
  const taken = tracks.some((t) => t.color === color);
  const title = tracks.some((t) => t.name === name) ? 'New ' + name.toLowerCase() : name;
  const track = createTrack(title, type, inst, taken ? nextColor() : color, [], { role: kind, idea: true });
  tracks.push(track);
  return track;
}

function replaceNotes(kind, from, to, notes) {
  const track = trackFor(kind, from, to);
  track.notes = track.notes.filter((n) => n.s < from - 1e-6 || n.s >= to - 1e-6);
  track.notes.push(...notes.map((n) => createNote(n.s, n.l, n.p, n.v)));
  return track;
}

/* chords: from placeChords(). Returns the track they went to */
export function addChords(chords, style) {
  const from = chords[0].s;
  const last = chords[chords.length - 1];
  return replaceNotes('chords', from, last.s + last.l, writeChords(chords, style));
}

/* the track that something played by the person goes to: the open one if it is the right kind, else the first one that
   didn't come from a song they opened */
export function trackForPlaying(kind) {
  const fits = (t) => t.role === kind && t.type === KINDS[kind].type && !t.source;
  return fits(currentTrack()) ? currentTrack() : state.project.tracks.find(fits);
}

export const soundForPlaying = (kind) => trackForPlaying(kind)?.inst ?? KINDS[kind].inst;

/**
 * Adds something the person played themselves. The track stops counting as an idea, so that adding ready-made ones
 * later doesn't wipe it out.
 * @param how  'replace' what is there now, 'mix' the two, or put it on a 'new' track
 */
export function addPlayed(kind, notes, from, to, how) {
  let track = how === 'new' ? null : trackForPlaying(kind);
  if (!track) {
    const { name, type, inst, color } = KINDS[kind];
    const { tracks } = state.project;
    const title = tracks.some((t) => t.name === name) ? 'My ' + name.toLowerCase() : name;
    track = createTrack(title, type, inst, tracks.some((t) => t.color === color) ? nextColor() : color, [], {
      role: kind,
    });
    tracks.push(track);
  }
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

/* the chords already in the music, ignoring the track that is about to be replaced */
function chordsUnder(kind, from, to) {
  const others = state.project.tracks.filter((t) => !(t.role === kind && t.idea));
  return findChords(others, songKey(), from, to, state.project.bpb);
}

export function addBass(style) {
  const [from, to] = rangeForIdeas();
  return replaceNotes('bass', from, to, writeBass(chordsUnder('bass', from, to), style));
}

export function addMelody(style, seed) {
  const [from, to] = rangeForIdeas();
  return replaceNotes('melody', from, to, writeMelody(chordsUnder('melody', from, to), songKey(), style, seed));
}

export function addBeat(beat) {
  const [from, to] = rangeForIdeas();
  const notes = writeBeat(beat, from, Math.ceil((to - from) / 4)).filter((n) => n.s < to - 1e-6);
  return replaceNotes('drums', from, to, notes);
}

/* an empty project with a track ready for each part */
export function createBlankSong() {
  const make = (kind) => {
    const { name, type, inst, color } = KINDS[kind];
    return createTrack(name, type, inst, color, [], { role: kind });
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
