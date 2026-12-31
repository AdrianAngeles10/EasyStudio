import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { measurePulse } from '../src/analysis/tempo.js';
import { buildProject } from '../src/project/build-project.js';
import { createDemo } from '../src/project/demo.js';
import { commit, history, redo, resetHistory, undo } from '../src/project/history.js';
import { createNote, createTrack, mergeDuplicates, songEnd, state } from '../src/project/state.js';
import { STARTERS } from '../src/music/library.js';
import { createStarter } from '../src/project/ideas.js';
import { copyTrack, moveTrack } from '../src/project/track-order.js';
import { upgradeProject } from '../src/project/upgrade.js';
import { TRACK_COLORS, formatCut, parseTime, withoutEnding } from '../src/util.js';
import { SAMPLE_RATE, clicks, fakePitches, never, quiet } from './helpers.js';

beforeEach(() => {
  state.project = createDemo();
  state.trackId = state.project.tracks[0].id;
  resetHistory();
});

test('undo and redo bring back exactly what was there', () => {
  const before = JSON.stringify(state.project);
  state.project.tracks[0].notes.pop();
  commit();
  const after = JSON.stringify(state.project);
  undo();
  assert.equal(JSON.stringify(state.project), before);
  redo();
  assert.equal(JSON.stringify(state.project), after);
});

test('an edit that changes nothing is not an undo step', () => {
  commit();
  assert.equal(history.past.length, 0);
});

test('a new edit clears what could be redone', () => {
  state.project.bpm = 100;
  commit();
  undo();
  state.project.bpm = 90;
  commit();
  assert.equal(history.future.length, 0);
});

test('the song ends on a bar line', () => {
  assert.equal(songEnd() % state.project.bpb, 0);
});

test('two notes in the same place become one, keeping the longer and louder', () => {
  const track = createTrack('Test', 'synth', 'piano', '#fff', [createNote(1, 0.5, 60, 0.4), createNote(1, 2, 60, 0.9)]);
  mergeDuplicates(track);
  assert.equal(track.notes.length, 1);
  assert.equal(track.notes[0].l, 2);
  assert.equal(track.notes[0].v, 0.9);
});

test('a hummed tune becomes a melody track plus the recording', async () => {
  const pitches = [60, 64, 67, 72];
  const tune = pitches.map((pitch, i) => [pitch, 20 + i * 43, 55 + i * 43]);
  const analysis = {
    hum: true,
    pulse: await measurePulse(clicks(120), SAMPLE_RATE, quiet, never),
    heard: fakePitches(tune, 400),
  };
  const options = { name: 'Hum', duration: 4, sensitivity: 0.5, drums: 'no', lineUp: false };
  const project = buildProject(analysis, options);
  assert.deepEqual(
    project.tracks.map((t) => t.name),
    ['Melody', 'Original'],
  );
  assert.deepEqual(
    project.tracks[0].notes.map((n) => n.p),
    pitches,
  );
  assert.ok(project.tracks[1].mute && project.tracks[1].clips.length === 1);
});

test('songs saved with an earlier look get the new track colors, and other colors stay', () => {
  const project = { sources: [], tracks: ['#7aa2ff', '#ff7f9f', '#123456'].map((color) => ({ color, inst: 'piano' })) };
  upgradeProject(project);
  assert.deepEqual(
    project.tracks.map((t) => t.color),
    [TRACK_COLORS[0], TRACK_COLORS[3], '#123456'],
  );
});

test('cut times read back as what was written', () => {
  assert.equal(formatCut(0), '0:00.0');
  assert.equal(formatCut(65.3), '1:05.3');
  assert.equal(formatCut(9.956), '0:09.96');
  assert.equal(formatCut(59.999), '1:00.0');
  for (const s of [0.01, 12.34, 60, 119.99, 754.5]) assert.ok(Math.abs(parseTime(formatCut(s)) - s) < 1e-9);
});

test('a file name loses only its ending', () => {
  assert.equal(withoutEnding('my song.v2.mp3'), 'my song.v2');
  assert.equal(withoutEnding('voice memo'), 'voice memo');
  assert.equal(withoutEnding('.mp3'), '.mp3');
});

test('a copied track is the same but separate', () => {
  state.project = createStarter(STARTERS[0], 3);
  const [first] = state.project.tracks;
  first.fx = [{ type: 'eq', low: 1, mid: 0, high: 0 }];
  const copy = copyTrack(first.id);
  assert.equal(state.project.tracks[1], copy);
  assert.deepEqual(copy.notes.map(({ s, l, p, v }) => [s, l, p, v]), first.notes.map(({ s, l, p, v }) => [s, l, p, v])); // prettier-ignore
  const ids = state.project.tracks.flatMap((track) => [track.id, ...track.notes.map((n) => n.i)]);
  assert.equal(new Set(ids).size, ids.length);
  copy.fx[0].low = 9;
  copy.notes[0].p = 1;
  assert.ok(first.fx[0].low === 1 && first.notes[0].p !== 1);
  assert.equal(copy.name, first.name + ' 2');
  assert.equal(copyTrack(copy.id).name, first.name + ' 3');
});

test('tracks move only between the ones they are listed with', () => {
  const order = () => state.project.tracks.map((track) => track.id).join('');
  state.project = { tracks: [1, 2, 3, 4, 5].map((id) => ({ id, song: id % 2 })) };
  assert.ok(moveTrack(1, 2) && order() === '23145');
  assert.ok(moveTrack(5, -9) && order() === '52314');
  assert.ok(!moveTrack(5, -1) && order() === '52314');
  assert.ok(moveTrack(5, 1, (track) => track.song) && order() === '23514');
  assert.ok(!moveTrack(4, 1, (track) => !track.song) && order() === '23514');
});
