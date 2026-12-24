import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { STARTERS } from '../src/music/library.js';
import { scaleOf } from '../src/music/theory.js';
import { addSong, closestSpeed, moveSong, removeSong, replaceSong } from '../src/project/combine.js';
import { addBass, addBeat, addMelody, createBlankSong, createStarter } from '../src/project/ideas.js';
import { createNote, createTrack, newId, songEnd, state } from '../src/project/state.js';
import { FIRST_SOURCE, upgradeProject } from '../src/project/upgrade.js';
import { BEATS } from '../src/music/library.js';

const ALL = ['melody', 'melody2', 'chords', 'bass', 'drums', 'recording'];

/* what buildProject would return for a short song */
function makeSong({ id = newId(), bpm = 120, key = { root: 0, minor: false }, pitch = 60 } = {}) {
  const clip = { i: newId(), s: 0, o: 0, l: 8, g: 1, m: false };
  const tracks = [
    createTrack('Melody', 'synth', 'piano', '#111111', [createNote(0, 1, pitch), createNote(4, 1, pitch + 4)], {
      role: 'melody',
    }),
    createTrack('Drums', 'drums', 'punch', '#222222', [createNote(0, 0.25, 0)], { role: 'drums' }),
    createTrack('Original', 'audio', null, '#333333', [], { role: 'recording', clips: [clip] }),
  ];
  for (const track of tracks) track.source = id;
  return {
    name: 'Song ' + id,
    bpm,
    bpb: 4,
    key,
    loop: {},
    tracks,
    sources: [{ id, name: 'Song ' + id, bpm, shift: 0, start: 0 }],
  };
}

beforeEach(() => {
  state.project = makeSong({ id: 5 });
});

test('half and double speed count as the same tempo', () => {
  assert.equal(closestSpeed(70, 140), 2);
  assert.equal(closestSpeed(180, 92), 0.5);
  assert.equal(closestSpeed(118, 120), 1);
});

test('an added song moves to the key and tempo of the project', () => {
  addSong(makeSong({ id: 6, bpm: 62, key: { root: 2, minor: false }, pitch: 62 }), {
    place: 'start',
    matchKey: true,
    parts: ALL,
  });
  const melody = state.project.tracks.find((t) => t.source === 6 && t.role === 'melody');
  assert.equal(melody.notes[0].p, 60);
  assert.equal(melody.notes[1].s, 8, 'twice as many beats at twice the BPM');
  assert.deepEqual(state.project.sources[1], { id: 6, name: 'Song 6', bpm: 124, shift: -2, start: 0, parts: ALL });
});

test('an added song can go after the first and leave parts out', () => {
  const end = songEnd();
  addSong(makeSong({ id: 6 }), { place: 'end', matchKey: true, parts: ['melody', 'recording'] });
  const added = state.project.tracks.filter((t) => t.source === 6);
  assert.deepEqual(
    added.map((t) => t.role),
    ['melody', 'recording'],
  );
  assert.equal(added[0].notes[0].s, end);
  assert.equal(new Set(state.project.tracks.map((t) => t.color)).size, 5, 'every track has its own color');
});

test('a whole song moves by a bar, but not to before the start', () => {
  addSong(makeSong({ id: 6 }), { place: 'start', matchKey: false, parts: ALL });
  assert.equal(moveSong(6, -4), false);
  assert.equal(moveSong(6, 4), true);
  const added = state.project.tracks.filter((t) => t.source === 6);
  assert.ok(added.every((t) => [...t.notes, ...t.clips][0].s === 4));
  assert.equal(state.project.tracks[0].notes[0].s, 0, 'the other song stays');
  removeSong(6);
  assert.equal(state.project.tracks.length, 3);
  assert.equal(state.project.sources.length, 1);
});

test('finding notes again keeps the place, tempo and other tracks', () => {
  addSong(makeSong({ id: 6, bpm: 60, key: { root: 2, minor: false }, pitch: 62 }), {
    place: 4,
    matchKey: true,
    parts: ALL,
  });
  const mine = createTrack('Mine', 'synth', 'piano', '#444444');
  state.project.tracks.push(mine);
  replaceSong(6, makeSong({ id: 6, bpm: 60, key: { root: 2, minor: false }, pitch: 64 }));
  const melody = state.project.tracks.find((t) => t.source === 6 && t.role === 'melody');
  assert.deepEqual(
    melody.notes.map((n) => [n.s, n.p]),
    [
      [4, 62],
      [12, 66],
    ],
  );
  assert.ok(state.project.tracks.includes(mine));
  assert.equal(state.project.sources.length, 2);
});

test('finding notes again leaves out the parts that were not wanted', () => {
  addSong(makeSong({ id: 6 }), { place: 'start', matchKey: true, parts: ['melody'] });
  replaceSong(6, makeSong({ id: 6 }));
  assert.deepEqual(
    state.project.tracks.filter((t) => t.source === 6).map((t) => t.role),
    ['melody'],
  );
});

test('an idea replaces the selected track of its kind and nothing else', () => {
  const before = JSON.stringify(state.project.tracks);
  const bass = addBass('drive');
  state.trackId = bass.id;
  addBass('walk');
  addMelody('catchy', 1);
  addBeat(BEATS[0]);
  assert.equal(JSON.stringify(state.project.tracks.slice(0, 3)), before);
  assert.equal(state.project.tracks.filter((t) => t.role === 'bass').length, 1);
  assert.equal(bass.notes.length, songEnd());
  assert.equal(state.project.tracks.length, 6);
});

test('ideas fill only the loop when there is one', () => {
  state.project = createBlankSong();
  addBeat(BEATS[0]);
  state.project.loop = { on: true, a: 8, b: 16 };
  state.trackId = state.project.tracks[3].id;
  const before = state.project.tracks[3].notes.filter((n) => n.s < 8 || n.s >= 16).length;
  addBeat(BEATS[3]);
  const after = state.project.tracks[3].notes;
  assert.equal(after.filter((n) => n.s < 8 || n.s >= 16).length, before);
  assert.equal(state.project.tracks.length, 4);
});

test('another melody goes on its own track when the first is not selected', () => {
  state.project = createStarter(STARTERS[0], 5);
  const [first, chords] = state.project.tracks;
  const tune = JSON.stringify(first.notes);
  state.trackId = chords.id;
  const second = addMelody('calm', 1);
  state.trackId = chords.id;
  const third = addMelody('calm', 2);
  assert.equal(JSON.stringify(first.notes), tune);
  assert.deepEqual([second.name, third.name], ['Melody 2', 'Melody 3']);
  assert.equal(new Set([first, second, third].map((t) => t.inst)).size, 3);
  assert.equal(new Set([first, second, third].map((t) => t.color)).size, 3);
  state.trackId = second.id;
  assert.equal(addMelody('calm', 3), second);
  assert.equal(addMelody('calm', 4, null).name, 'Melody 4');
  assert.equal(addMelody('calm', 5, first), first);
});

test('an empty track is filled before a new one is made', () => {
  state.project = createBlankSong();
  state.trackId = state.project.tracks[1].id;
  assert.equal(addMelody('calm', 1), state.project.tracks[0]);
  assert.equal(state.project.tracks.length, 4);
});

test('song starters make a full song in their key', () => {
  STARTERS.forEach((starter, i) => {
    state.project = createStarter(starter, 1000 + i);
    assert.equal(songEnd(), 64);
    assert.ok(state.project.tracks.every((t) => t.notes.length > 5));
    const scale = scaleOf(state.project.key);
    assert.ok(
      state.project.tracks[0].notes.every((n) => scale.includes(n.p % 12)),
      starter.name,
    );
  });
});

test('projects saved by the old version still open', () => {
  const old = {
    name: 'Old',
    bpm: 100,
    srcBpm: 90,
    tracks: [
      { type: 'synth', inst: 'gnome', color: '#ff7d9c', notes: [], clips: [] },
      { type: 'audio', inst: null, color: '#f7c6b0', notes: [], clips: [{}] },
    ],
  };
  const project = upgradeProject(old);
  assert.deepEqual(project.sources, [{ id: FIRST_SOURCE, name: 'Old', bpm: 90, shift: 0, start: 0 }]);
  assert.equal(project.tracks[1].source, FIRST_SOURCE);
  assert.equal(project.tracks[0].inst, 'squeak');
  assert.notEqual(project.tracks[0].color, '#ff7d9c');
});
