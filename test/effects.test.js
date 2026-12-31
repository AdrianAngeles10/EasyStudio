import assert from 'node:assert/strict';
import test from 'node:test';
import { EFFECTS, EFFECT_KINDS, MOST_EFFECTS, cleanEffects, createEffect, effectsTail } from '../src/audio/effects.js';
import { INSTRUMENTS } from '../src/audio/instruments.js';
import { READY_RACKS, racksFor, readyRack } from '../src/audio/ready-racks.js';
import { createStarter } from '../src/project/ideas.js';
import { STARTERS } from '../src/music/library.js';
import { cleanSong, describeSong } from '../src/project/song-file.js';

test('every knob starts inside its range and can say its value', () => {
  for (const [type, { name, does, knobs }] of Object.entries(EFFECTS)) {
    assert.ok(name && does && knobs.length, type);
    for (const { k, low, high, start, say, curve } of knobs) {
      assert.ok(low < high && start >= low && start <= high, `${type} ${k}`);
      assert.ok(curve !== 'log' || low > 0, `${type} ${k}`);
      for (const value of [low, start, high]) assert.ok(!/NaN|undefined/.test(say(value)), `${type} ${k}`);
    }
  }
});

test('ready-made racks only use values their knobs can have', () => {
  for (const id of Object.keys(READY_RACKS)) assert.deepEqual(cleanEffects(readyRack(id)), readyRack(id), id);
});

test('effects from a strange file are cleaned', () => {
  const bad = [{ type: '__proto__' }, null, { type: 'reverb', size: 1e9, mix: 'x', evil: '<img>', off: 'yes' }];
  assert.deepEqual(cleanEffects(bad), [{ ...createEffect('reverb'), size: 6 }]);
  assert.equal(cleanEffects(Array(50).fill({ type: 'eq' })).length, MOST_EFFECTS);
  assert.deepEqual(cleanEffects('no'), []);
});

test('the mixer comes along in a song file', () => {
  const project = createStarter(STARTERS[0], 5);
  project.tracks[0].pan = -0.5;
  project.tracks[0].fx = readyRack('dreamy');
  project.main = { vol: 0.6, fx: readyRack('warm') };
  const { song } = cleanSong(project);
  assert.equal(song.tracks[0].pan, -0.5);
  assert.deepEqual(song.tracks[0].fx, readyRack('dreamy'));
  assert.deepEqual(song.main, project.main);
  assert.ok(describeSong(song).some((line) => line.includes('Chorus, Delay, Reverb')));
});

test('an export waits for long effects to end', () => {
  assert.equal(effectsTail([]), 0);
  assert.equal(effectsTail(undefined), 0);
  assert.equal(effectsTail([createEffect('reverb', { size: 4 })]), 4);
  assert.equal(effectsTail([{ ...createEffect('reverb'), off: true }]), 0);
  assert.ok(effectsTail([createEffect('delay', { repeats: 0.85 })]) > 5);
});

test('every effect can be found in the list', () => {
  assert.deepEqual(Object.values(EFFECT_KINDS).flat().sort(), Object.keys(EFFECTS).sort());
});

test('every instrument has ready-made effects that suit it', () => {
  const suits = (track, source) => racksFor(track, source).suits;
  for (const inst of Object.keys(INSTRUMENTS)) {
    const { racks } = racksFor({ type: 'synth', inst });
    assert.ok(racks.length >= 5 && racks.every(({ id, name }) => name && readyRack(id).length), inst);
  }
  assert.equal(suits({ type: 'synth', inst: 'finger' }), 'a bass');
  assert.equal(suits({ type: 'synth', inst: 'piano' }), 'keys');
  assert.equal(suits({ type: 'synth', inst: 'harp' }), 'this instrument');
  assert.equal(suits({ type: 'drums' }), 'drums');
  assert.equal(suits({ type: 'audio' }, { kind: 'voice' }), 'a voice');
  assert.equal(suits({ type: 'audio' }), 'a recording');
  assert.equal(suits(), 'the whole song');
});

test('an export waits for the echoes on both sides', () => {
  const both = { time: 4, repeats: 0.5 };
  assert.ok(effectsTail([createEffect('pingpong', both)]) > effectsTail([createEffect('delay', both)]));
});
