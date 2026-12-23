import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { readBeatbox } from '../src/analysis/beatbox.js';
import { followPitch, readNotes } from '../src/analysis/voice.js';
import { fitHummed, keyOfTune, keysToFit } from '../src/project/hummed.js';
import { addMelody, addPlayed, createBlankSong } from '../src/project/ideas.js';
import { state } from '../src/project/state.js';

const C = { root: 0, minor: false };

/* a wobbly voice: notes as [start, length, pitch], a little out of tune and sliding into every note */
function sing(notes, rate = 22050, tuning = 0.3) {
  const sound = new Float32Array(rate * 5);
  let phase = 0;
  for (const [start, length, pitch] of notes)
    for (let i = 0; i < length * rate; i++) {
      const t = i / rate;
      const bent = pitch + tuning - 1.5 * Math.exp(-t / 0.03) + 0.35 * Math.sin(2 * Math.PI * 5.5 * t);
      phase += (440 * 2 ** ((bent - 69) / 12)) / rate;
      const fade = Math.min(1, t / 0.03, (length - t) / 0.04) * 0.2;
      for (let h = 1; h < 6; h++) sound[Math.floor(start * rate) + i] += (Math.sin(2 * Math.PI * phase * h) / h) * fade;
    }
  return sound;
}

beforeEach(() => {
  state.project = createBlankSong();
});

test('reads a wobbly, out of tune voice as steady notes', async () => {
  const notes = readNotes(
    await followPitch(
      sing([
        [0.3, 0.4, 57],
        [0.8, 0.4, 59],
        [1.3, 0.4, 59],
        [1.8, 0.8, 52],
      ]),
    ),
  );
  assert.deepEqual(
    notes.map((n) => n.p),
    [57, 59, 59, 52],
  );
  notes.forEach((n, i) => assert.ok(Math.abs(n.t - [0.3, 0.8, 1.3, 1.8][i]) < 0.08));
});

test('silence and hiss are not notes', async () => {
  assert.deepEqual(readNotes(await followPitch(new Float32Array(22050))), []);
  const hiss = Float32Array.from({ length: 22050 }, (_, i) => Math.sin(i * i * 0.7) * 0.1);
  assert.ok(readNotes(await followPitch(hiss)).length < 2);
  assert.deepEqual(await readBeatbox(new Float32Array(44100), 44100), []);
});

test('tells a boom from a hiss', async () => {
  const rate = 44100;
  const sound = new Float32Array(rate * 2);
  const at = (seconds, make) => {
    for (let i = 0; i < 0.2 * rate; i++) sound[Math.floor(seconds * rate) + i] += make(i / rate, i);
  };
  const boom = (t) => Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t / 0.06) * 0.6;
  const ts = (t, i) => Math.sin(2 * Math.PI * 8000 * t + 3 * Math.sin(i * i)) * Math.exp(-t / 0.03) * 0.2;
  at(0.2, boom);
  at(0.7, ts);
  at(1.2, boom);
  assert.deepEqual(
    (await readBeatbox(sound, rate)).map((h) => h.p),
    [0, 3, 0],
  );
});

test('lines up late humming, moves it into range and into the key', () => {
  const heard = [
    [0.1, 0.8, 48],
    [1.12, 0.8, 52],
    [2.08, 0.4, 55],
    [2.6, 0.45, 54],
  ].map(([s, l, p]) => ({ s, l, p, v: 0.8 }));
  const melody = fitHummed(heard, { kind: 'melody', onBeat: true, key: C });
  assert.deepEqual(
    melody.map((n) => n.s),
    [0, 1, 2, 2.5],
  );
  assert.deepEqual(
    melody.map((n) => n.p),
    [72, 76, 79, 77],
  );
  const bass = fitHummed(heard, { kind: 'bass', onBeat: true, key: null });
  assert.deepEqual(
    bass.map((n) => n.p),
    [36, 40, 43, 42],
  );
});

test('a tune in another key is moved, one in the right key is not', () => {
  const tune = (root) => [0, 2, 4, 5, 7, 9, 11].map((step) => ({ p: 60 + root + step, l: 1 }));
  assert.equal(keysToFit(tune(0), C), 0);
  assert.equal(keysToFit(tune(1), C), -1);
});

test('two beatbox hits on one step become one', () => {
  const hits = [0.02, 0.1, 1.05].map((s) => ({ s, p: 0, v: 0.8 }));
  assert.deepEqual(
    fitHummed(hits, { kind: 'drums', onBeat: true, key: null }).map((n) => n.s),
    [0, 1],
  );
});

test('what people hum is safe from ready-made ideas', () => {
  const track = addPlayed('melody', [{ s: 0, l: 1, p: 72, v: 0.8 }], 0, 4, 'replace');
  addMelody('calm', 1);
  assert.equal(track.notes.length, 1);
  addPlayed('melody', [{ s: 1, l: 1, p: 74, v: 0.8 }], 0, 4, 'mix');
  assert.equal(track.notes.length, 2);
  addPlayed('melody', [{ s: 2, l: 1, p: 76, v: 0.8 }], 0, 4, 'replace');
  assert.deepEqual(
    track.notes.map((n) => n.p),
    [76],
  );
});

test('the key of a hummed tune holds its notes', () => {
  const tune = (pitches) => pitches.map((p) => ({ p, l: 1 }));
  assert.deepEqual(keyOfTune(tune([55, 59, 62, 60, 59, 57, 55])), { root: 7, minor: false });
  assert.deepEqual(keyOfTune(tune([57, 60, 64, 62, 60, 59, 57])), { root: 9, minor: true });
});
