import assert from 'node:assert/strict';
import test from 'node:test';
import { CHORDS, LEAD, SECOND, followLines } from '../src/analysis/melody-lines.js';

/* notes with no evidence about their sound, so only pitch and timing can tell the lines apart */
function makeSong(list) {
  const N = list.map(([t, p, d], q) => ({ t, p, d, a: 0.5, c: 0.9, q }));
  return { N, S: { X: new Float32Array(N.length * 80), w: 80 } };
}
const chances = (N, ...shares) => shares.map((share) => N.map((x) => (typeof share === 'function' ? share(x) : share)));
/* stands in for the trained trees: small jumps are likely to be the same tune */
const nearbyNotes = (X) => Array.from({ length: X.length / 32 }, (_, i) => (X[i * 32 + 1] < 6 ? 0.95 : 0.05));

test('two tunes at once are followed separately', () => {
  const list = [];
  for (let i = 0; i < 24; i++) {
    list.push([i * 0.5, 76 + (i % 4), 0.45]);
    if (i % 2) list.push([i * 0.5 + 0.02, 62 + (i % 3), 0.9]);
  }
  const { N, S } = makeSong(list);
  const high = (x) => (x.p > 70 ? 0.5 : 0.35);
  const P = chances(N, high, 0.1, 0.05, (x) => 0.85 - high(x));
  const parts = followLines(N, S, P, 120, nearbyNotes);
  assert.ok(N.every((x, i) => parts[i] === (x.p > 70 ? LEAD : SECOND)));
});

test('a melody never overlaps itself', () => {
  const { N, S } = makeSong(Array.from({ length: 20 }, (_, i) => [i * 0.25, 70 + (i % 5), 0.6]));
  const parts = followLines(N, S, chances(N, 0.9, 0.05, 0.02, 0.03), 120, nearbyNotes);
  const lead = N.filter((_, i) => parts[i] === LEAD);
  assert.ok(lead.length > 15);
  assert.ok(lead.every((x, i) => !i || lead[i - 1].t + lead[i - 1].d <= x.t + 1e-9));
});

test('a few stray notes do not become a second tune', () => {
  const list = Array.from({ length: 30 }, (_, i) => [i * 0.5, 72 + (i % 3), 0.4]);
  list.push([20, 50, 0.4], [20.5, 51, 0.4]);
  const { N, S } = makeSong(list);
  const low = (x) => (x.p < 60 ? 0.6 : 0.05);
  const parts = followLines(
    N,
    S,
    chances(N, (x) => 0.9 - low(x), 0.07, 0.03, low),
    120,
    nearbyNotes,
  );
  assert.ok(!parts.includes(SECOND));
  assert.equal(parts.at(-1), CHORDS);
});
