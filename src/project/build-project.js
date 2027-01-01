/* Turns what the analysis found into an editable project. Works only on data, so it can be tested without a browser. */
import { findBarStart, makeAligner } from '../analysis/beat-grid.js';
import { extractNotes, toSingleMelody } from '../analysis/humming.js';
import { findKey } from '../analysis/key.js';
import { BASS, CHORDS, LEAD, SECOND } from '../analysis/melody-lines.js';
import { findTempo } from '../analysis/tempo.js';
import { writeNotes } from '../analysis/transcribe.js';
import { TRACK_COLORS, clamp } from '../util.js';
import { createNote, createTrack, mergeDuplicates, newId } from './state.js';

const SHORTEST_NOTE = 0.06; // beats
const PART_COLORS = {
  Melody: TRACK_COLORS[0],
  Chords: TRACK_COLORS[1],
  Bass: TRACK_COLORS[2],
  'Melody 2': TRACK_COLORS[4],
  'Right hand': TRACK_COLORS[0],
  'Left hand': TRACK_COLORS[1],
};
const ROLES = {
  Melody: 'melody',
  'Melody 2': 'melody2',
  Chords: 'chords',
  Bass: 'bass',
  'Right hand': 'melody',
  'Left hand': 'chords',
};
const DRUM_COLOR = TRACK_COLORS[3];
const RECORDING_COLOR = TRACK_COLORS[7];

function readHumming(analysis, sensitivity) {
  const notes = extractNotes(analysis.heard, sensitivity, 8);
  const starts = notes.map((note) => note.t);
  const grid = findTempo(analysis.pulse, starts);
  while (grid.bpm > 140) grid.bpm = Math.round(grid.bpm * 50) / 100; // nobody hums that fast; it is half that
  const melody = toSingleMelody(notes).map((note) => ({
    ...note,
    c: clamp(0.2 + 0.5 * (note.o || 0) + 0.5 * note.a, 0, 1),
  }));
  return { notes, hits: [], grid, parts: [['Melody', 'flute', melody]] };
}

function readMusic(analysis, sensitivity, kind) {
  const { sound } = analysis.candidates;
  const isPiano = kind === 'piano' || sound === 'piano';
  const { notes, hits } = writeNotes(analysis.candidates, sensitivity, isPiano);
  const grid = analysis.candidates.g;
  const inPart = (part) => notes.filter((note) => note.part === part);
  if (isPiano) {
    const hands = [
      ['Right hand', 'concertgrand', inPart(LEAD)],
      ['Left hand', 'concertgrand', inPart(BASS)],
    ];
    return { notes, hits, grid, parts: hands };
  }
  const chords = inPart(CHORDS);
  const lengths = chords.map((note) => (note.d * grid.bpm) / 60).sort((a, b) => a - b);
  const typical = lengths[chords.length >> 1] || 0;
  if (sound === 'held') {
    const strings = [
      ['Melody', 'violins', inPart(LEAD)],
      ['Melody 2', 'violins', inPart(SECOND)],
      ['Chords', 'softstrings', chords],
      ['Bass', 'cellos', inPart(BASS)],
    ];
    return { notes, hits, grid, parts: strings };
  }
  const parts = [
    ['Melody', 'chip25', inPart(LEAD)],
    ['Melody 2', 'chipsoft', inPart(SECOND)],
    ['Chords', typical > 1.3 ? 'pad' : 'musicbox', chords],
    ['Bass', 'tri', inPart(BASS)],
  ];
  return { notes, hits, grid, parts };
}

/* beat 1 of a bar goes on a bar line, with room in front for a pickup */
function findShift({ notes, hits, grid }, hum) {
  const barStart = hum ? 0 : findBarStart(notes, hits, grid);
  const early = ((grid.first * grid.bpm) / 60 + barStart) % 4;
  return early < 0.12 ? -early : 4 - early;
}

/* the same key can't start twice at once, and has to stop before it sounds again */
function untangle(track) {
  const last = {};
  track.notes.sort((a, b) => a.s - b.s);
  track.notes = track.notes.filter((note) => {
    const before = last[note.p];
    if (before && note.s - before.s < 0.05) {
      before.c = Math.max(before.c ?? 0, note.c ?? 0) || undefined;
      return false;
    }
    if (before && before.s + before.l > note.s) before.l = Math.max(SHORTEST_NOTE, note.s - before.s);
    last[note.p] = note;
    return true;
  });
}

const withConfidence = (note, found) => {
  if (found.c != null) note.c = Math.round(found.c * 1000) / 1000;
  return note;
};

/**
 * @param analysis     what analyseSound() returned
 * @param options.kind         'piano' when the person says it is only a piano. It is also noticed without that
 * @param options.sourceId     the id the recording is kept under
 * @param options.name         what to call the song
 * @param options.duration     length of the recording in seconds
 * @param options.sensitivity  0 (only the clear notes) to 1 (every little one)
 * @param options.drums        'write' as beats, 'keep' the real ones from the recording, or 'no'
 * @param options.lineUp       move notes onto the beat
 */
export function buildProject(analysis, { sourceId = newId(), name, duration, sensitivity, drums, lineUp, kind }) {
  const { hum } = analysis;
  const found = hum ? readHumming(analysis, sensitivity) : readMusic(analysis, sensitivity, kind);
  const { notes, hits, grid, parts } = found;
  const beatsPerSecond = grid.bpm / 60;
  const shift = findShift(found, hum);
  const toBeat = (seconds) => Math.max(0, seconds * beatsPerSecond + shift);
  const align = lineUp && !hum && makeAligner([...notes, ...hits], (x) => toBeat(x.t));
  const place = (seconds) => (align ? align(toBeat(seconds)) : toBeat(seconds));

  const tracks = parts
    .filter(([part, , list]) => list.length || part === 'Melody')
    .map(([part, instrument, list]) => {
      const written = list.map((x) =>
        withConfidence(
          createNote(place(x.t), Math.max(SHORTEST_NOTE, x.d * beatsPerSecond), x.p, clamp(0.35 + x.a * 0.75, 0.2, 1)),
          x,
        ),
      );
      return createTrack(part, 'synth', instrument, PART_COLORS[part], written, { space: 0.15, role: ROLES[part] });
    });
  tracks.forEach(untangle);

  if (drums === 'write' && hits.length) {
    const beats = hits.map((h) => withConfidence(createNote(place(h.t), 0.25, h.k, clamp(h.v, 0.2, 1)), h));
    const track = createTrack('Drums', 'drums', 'punch', DRUM_COLOR, beats, { role: 'drums' });
    mergeDuplicates(track);
    tracks.push(track);
  }

  const trim = Math.max(0, -shift);
  const recordingTrack = (title, more) =>
    createTrack(title, 'audio', null, RECORDING_COLOR, [], {
      role: 'recording',
      space: 0,
      vol: 0.75,
      clips: [{ i: newId(), s: Math.max(0, shift), o: trim, l: duration * beatsPerSecond - trim, g: 1, m: false }],
      ...more,
    });
  if (drums === 'keep') tracks.push(recordingTrack('Real drums', { part: 'drums', color: DRUM_COLOR, role: 'drums' }));
  tracks.push(recordingTrack('Original', { mute: true }));

  for (const track of tracks) track.source = sourceId;
  return {
    name,
    bpm: grid.bpm,
    sources: [{ id: sourceId, name, bpm: grid.bpm, shift: 0, start: 0 }],
    bpb: 4,
    key: notes.length ? findKey(notes) : null,
    loop: { on: false, a: 0, b: 16 },
    tracks,
  };
}
