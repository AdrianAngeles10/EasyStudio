import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { MOODS, STARTERS } from '../src/music/library.js';
import { scaleOf } from '../src/music/theory.js';
import { findProblems } from '../src/project/check-song.js';
import { allBars, clearBars, copyBar, hitsInBar, setStep } from '../src/project/drum-steps.js';
import { createBlankSong, createStarter } from '../src/project/ideas.js';
import { applyMood } from '../src/project/moods.js';
import {
  addSection,
  copySection,
  makeFullSong,
  moveSection,
  removeSection,
  sectionList,
  splitIntoSections,
} from '../src/project/sections.js';
import { createNote, createTrack, songEnd, state } from '../src/project/state.js';

const track = (role) => state.project.tracks.find((t) => t.role === role);
const names = () => sectionList().map((s) => s.name);

beforeEach(() => {
  state.project = createStarter(STARTERS[0], 7);
});

test('an idea becomes a full song with sections', () => {
  const bars = makeFullSong();
  assert.equal(songEnd(), bars * 4);
  assert.deepEqual(names(), ['Intro', 'Verse', 'Chorus', 'Verse', 'Chorus', 'Break', 'Chorus', 'Ending']);
  const intro = track('melody').notes.filter((n) => n.s < 15.9);
  assert.equal(intro.length, 0);
  assert.ok(track('chords').notes.some((n) => n.s < 1));
  const ids = state.project.tracks.flatMap((t) => t.notes.map((n) => n.i));
  assert.equal(new Set(ids).size, ids.length);
});

test('every starter and a lone melody arrange without silent sections', () => {
  for (const starter of STARTERS) {
    state.project = createStarter(starter, 3);
    makeFullSong();
    for (const { start, l } of sectionList())
      assert.ok(
        state.project.tracks.some((t) => t.notes.some((n) => n.s >= start && n.s < start + l)),
        starter.name,
      );
  }
  state.project.tracks = [createTrack('Tune', 'synth', 'piano', '#fff', [createNote(0, 1, 60), createNote(5, 1, 64)])];
  delete state.project.sections;
  makeFullSong();
  assert.ok(track(undefined).notes.some((n) => n.s < 4));
});

test('moving a section there and back changes nothing', () => {
  makeFullSong();
  const picture = () =>
    JSON.stringify(state.project.tracks.map((t) => t.notes.map((n) => [n.s.toFixed(3), n.p, n.l.toFixed(3)]).sort()));
  const before = picture();
  const { id } = sectionList()[1];
  assert.ok(moveSection(id, 4));
  assert.equal(sectionList()[4].id, id);
  assert.notEqual(picture(), before);
  assert.ok(moveSection(id, 1));
  assert.equal(picture(), before);
  assert.equal(moveSection(id, 99), false);
});

test('sections can be copied, removed and added', () => {
  makeFullSong();
  const end = songEnd();
  const { id, l } = sectionList()[2];
  const copy = copySection(id);
  assert.equal(songEnd(), end + l);
  assert.equal(sectionList()[3].id, copy);
  removeSection(copy);
  assert.equal(songEnd(), end);
  addSection();
  assert.equal(sectionList().at(-1).start, end);
});

test('a note just before a section belongs to it', () => {
  makeFullSong();
  const at = sectionList()[1].start;
  const early = createNote(at - 0.03, 1, 60);
  track('melody').notes.push(early);
  moveSection(sectionList()[1].id, 0);
  assert.ok(track('melody').notes.find((n) => n.i === early.i).s < 0.01);
});

test('a recording is cut with the sections and joined up again', () => {
  const clip = { i: 1e6, s: 0, o: 0, l: 32, g: 1, m: false };
  state.project.tracks = [createTrack('Original', 'audio', null, '#fff', [], { role: 'recording', clips: [clip] })];
  state.project.sections = [1, 2, 3, 4].map((id) => ({ id: id + 1e7, name: 'Verse', l: 8 }));
  moveSection(1e7 + 1, 2);
  assert.deepEqual(
    state.project.tracks[0].clips.map((c) => [c.s, c.o, c.l]),
    [
      [0, 8, 16],
      [16, 0, 8],
      [24, 24, 8],
    ],
  );
  moveSection(1e7 + 1, 0);
  assert.deepEqual(
    state.project.tracks[0].clips.map((c) => [c.s, c.o, c.l]),
    [[0, 0, 32]],
  );
});

test('a long song is split every eight bars', () => {
  makeFullSong();
  delete state.project.sections;
  splitIntoSections();
  assert.equal(
    sectionList().reduce((sum, s) => sum + s.l, 0),
    songEnd(),
  );
});

test('moods change the key, speed and layers', () => {
  const { bpm } = state.project;
  applyMood('sadder');
  assert.equal(state.project.key.minor, true);
  assert.ok(state.project.bpm < bpm);
  for (const n of track('melody').notes) assert.ok(scaleOf(state.project.key).includes(n.p % 12));
  applyMood('happier');
  assert.equal(state.project.key.minor, false);
  const { inst } = track('melody');
  applyMood('calmer', true);
  assert.equal(track('melody').inst, inst);
  applyMood('fuller');
  applyMood('fuller');
  assert.ok(track('pad') && track('sparkle'));
  assert.deepEqual(applyMood('fuller'), []);
});

test('moods can be pressed over and over without breaking anything', () => {
  for (let i = 0; i < 40; i++) applyMood(MOODS[i % 5].id);
  assert.ok(state.project.bpm >= 60 && state.project.bpm <= 180);
  for (const t of state.project.tracks) for (const n of t.notes) assert.ok(n.l > 0 && n.v > 0 && n.v <= 1);
});

test('finds nothing wrong with the songs the app writes itself', () => {
  let total = 0;
  for (const starter of STARTERS)
    for (let seed = 1; seed < 13; seed++) {
      state.project = createStarter(starter, seed);
      const problems = findProblems();
      if (problems.length) console.log(starter.name, seed, problems.map((p) => p.title).join('; '));
      total += problems.length;
    }
  assert.ok(total < 5, `${total} false alarms`);
});

test('finds and fixes wrong notes, clashes, bad timing, mud and bad levels', () => {
  const { key } = state.project;
  const outside = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((p) => !scaleOf(key).includes(p));
  track('melody').notes.push(createNote(1, 2, 72 + outside), createNote(2.11, 0.5, track('melody').notes[0].p));
  state.project.tracks.push(
    createTrack(
      'Low',
      'synth',
      'piano',
      '#fff',
      [0, 1, 2].flatMap((s) => [createNote(s * 4, 3, 36 + key.root), createNote(s * 4, 3, 40 + key.root)]),
    ),
  );
  const levels = new Map(state.project.tracks.map((t, i) => [t.id, i === 1 ? -5 : -25]));
  const found = findProblems(levels)
    .map((p) => p.title)
    .join(' | ');
  for (const words of ['may be wrong', 'off the beat', 'muddy', 'too loud']) assert.match(found, new RegExp(words));
  for (let i = 0; i < 20; i++) findProblems()[0]?.fix();
  assert.deepEqual(
    findProblems().map((p) => p.title),
    [],
  );
});

test('the tap grid adds, removes, copies and clears hits', () => {
  state.project = createBlankSong();
  const drums = track('drums');
  assert.equal(allBars(drums).length, 8);
  setStep(drums, 0, 0, true, 0.8, [0, 1, 2]);
  setStep(drums, 0, 0, true, 0.8, [0]);
  assert.deepEqual(
    drums.notes.map((n) => n.s),
    [0, 4, 8],
  );
  setStep(drums, 0, 0, false, 0.8, [1]);
  assert.deepEqual(
    drums.notes.map((n) => n.s),
    [0, 8],
  );
  setStep(drums, 3, 6, true, 0.5, [0]);
  state.project.loop = { on: true, a: 0, b: 4 };
  assert.equal(allBars(drums).length, 8); // looping one bar to listen doesn't count
  copyBar(drums, 0, allBars(drums));
  assert.equal(drums.notes.length, 16);
  assert.equal(hitsInBar(drums, 7).get('3:6')[0].v, 0.5);
  clearBars(drums, [7]);
  assert.equal(hitsInBar(drums, 7).size, 0);
  assert.equal(drums.notes.length, 14);
});

test('a hit played slightly early belongs to the next step, even across bars', () => {
  state.project = createBlankSong();
  const drums = track('drums');
  drums.notes.push(createNote(3.96, 0.25, 1));
  assert.ok(hitsInBar(drums, 1).has('1:0'));
  setStep(drums, 1, 0, false, 0.8, [1]);
  assert.equal(drums.notes.length, 0);
});
