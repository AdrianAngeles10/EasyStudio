import assert from 'node:assert/strict';
import test from 'node:test';
import { makeAligner } from '../src/analysis/beat-grid.js';
import { separateDrums } from '../src/analysis/separation.js';
import { findTempo, measurePulse } from '../src/analysis/tempo.js';
import { loadTrees, trainedTrees } from '../src/analysis/trees.js';
import { SAMPLE_RATE, clicks, never, quiet } from './helpers.js';

test('finds the pulse of a steady click', async () => {
  const pulse = await measurePulse(clicks(120), SAMPLE_RATE, quiet, never);
  const starts = Array.from({ length: 16 }, (_, i) => i * 0.5);
  const { bpm } = findTempo(pulse, starts);
  /* a bare click has no bars, so half speed is just as right */
  assert.ok(
    [60, 120, 180].some((right) => Math.abs(bpm - right) < 1.5),
    `got ${bpm}`,
  );
});

test('separates clicks from a held tone', async () => {
  const { tune, hits } = await separateDrums(clicks(120), SAMPLE_RATE, 2048, 512, 8, 12, 2, quiet, never);
  const power = (x, from, to) =>
    x.subarray(from * SAMPLE_RATE, to * SAMPLE_RATE).reduce((sum, v) => sum + v * v, 0) / (to - from);
  assert.ok(power(tune, 2.3, 2.4) > 20 * power(hits, 2.3, 2.4), 'between clicks only the tone sounds');
  assert.ok(power(hits, 2, 2.005) > power(tune, 2, 2.005), 'right on a click it is mostly drums');
});

test('stops when asked to', async () => {
  assert.equal(await separateDrums(clicks(120), SAMPLE_RATE, 2048, 512, 8, 12, 2, quiet, () => true), null);
});

test('lines notes up with the beat but leaves music that is off the grid alone', () => {
  const near = Array.from({ length: 32 }, (_, i) => i / 4 + (i % 3) * 0.01);
  assert.ok(Math.abs(makeAligner(near, (b) => b)(1.27) - 1.25) < 1e-9);
  const loose = Array.from({ length: 60 }, (_, i) => i * 0.3717);
  assert.equal(
    makeAligner(loose, (b) => b),
    false,
  );
});

test('the trained trees are complete', async () => {
  await loadTrees();
  for (const sets of Object.values(trainedTrees()))
    for (const set of sets) {
      assert.ok(set.root.length);
      assert.ok([set.t, set.l, set.r].every((column) => column.length === set.f.length));
    }
});

test('music without drums may be slow, and is not written twice as fast', async () => {
  const beats = Array.from({ length: 24 }, (_, i) => 0.5 + i); // one note a second
  const pulse = await measurePulse(clicks(60, 25), SAMPLE_RATE, quiet, never);
  const { bpm } = findTempo(pulse, beats, true);
  assert.ok(Math.abs(bpm - 60) < 1, bpm);
});
