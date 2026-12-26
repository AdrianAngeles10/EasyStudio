import assert from 'node:assert/strict';
import test from 'node:test';
import { addSound, dropUnusedSounds, freeName, keepSpeeds, songSources } from '../src/project/sounds.js';
import { state } from '../src/project/state.js';

const open = (bpm = 120) => {
  state.project = { name: 'Test', bpm, bpb: 4, sources: [], loop: { on: false, a: 0, b: 16 }, tracks: [] };
  return state.project;
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);

test('a sound file gets a track as long as the file', () => {
  const project = open();
  const track = addSound(7, { name: 'beat', kind: 'file', duration: 10, at: 4 });
  const [clip] = track.clips;
  near(clip.s, 4);
  near(clip.o, 0);
  near(clip.l, 20); // ten seconds at two beats a second
  assert.equal(project.tracks.at(-1), track);
  assert.deepEqual(songSources(), [], 'it is not a song that was turned into notes');
});

test('a voice lines up with the beat it was recorded at', () => {
  open();
  /* 0.3 seconds came before the first beat, which is 0.6 beats */
  const [later] = addSound(1, { name: 'Voice', kind: 'voice', duration: 2.3, at: 8, lead: 0.3 }).clips;
  near(later.s, 7.4);
  near(later.o, 0);
  near(later.l, 4.6);
  /* at the start of the song there is no room for it, so it is skipped */
  const [first] = addSound(2, { name: 'Voice', kind: 'voice', duration: 2.3, at: 0, lead: 0.3 }).clips;
  near(first.s, 0);
  near(first.o, 0.6);
  near(first.l, 4);
});

test('a file keeps its own speed when the tempo changes, and a voice is stretched', () => {
  const project = open(120);
  const file = addSound(1, { name: 'beat', kind: 'file', duration: 10, at: 4 });
  const voice = addSound(2, { name: 'Voice', kind: 'voice', duration: 10, at: 4 });
  project.bpm = 60;
  keepSpeeds(project);
  near(file.clips[0].l, 10); // still ten seconds
  near(file.clips[0].s, 4);
  assert.equal(project.sources[0].bpm, 60);
  near(voice.clips[0].l, 20);
  assert.equal(project.sources[1].bpm, 120);
});

test('names are never used twice, and unused sounds are forgotten', () => {
  const project = open();
  addSound(1, { name: 'Voice', kind: 'voice', duration: 1, at: 0 });
  assert.equal(freeName('Voice'), 'Voice 2');
  assert.equal(addSound(2, { name: 'Voice', kind: 'voice', duration: 1, at: 0 }).name, 'Voice 2');
  project.tracks.pop();
  dropUnusedSounds();
  assert.deepEqual(
    project.sources.map((source) => source.id),
    [1],
  );
});
