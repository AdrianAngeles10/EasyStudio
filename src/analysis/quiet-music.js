/* Music without a beat: pianos, strings, winds and choirs. Their notes start softly, ring into each other and don't
   follow a steady pulse, so they have their own judge, trained on generated pieces for those instruments. */
import { clamp } from '../util.js';
import { BASS, LEAD } from './melody-lines.js';
import { NOTE_CONTEXT_FEATURES, NOTE_FEATURES, noteContext } from './note-candidates.js';
import { CONTEXT_PER_PART, ROLE_FEATURES, roleContext, roleFeatures } from './track-roles.js';
import { scoreTrees, trainedTrees } from './trees.js';

const QUIET_CONTEXT_FEATURES = NOTE_CONTEXT_FEATURES + 2;
/* adds what both first judges thought to what is known about the notes around each one */
function quietContext(S, first, usual, g) {
  const around = noteContext(S, first, g);
  const X = new Float32Array(S.t.length * QUIET_CONTEXT_FEATURES);
  for (let q = 0; q < S.t.length; q++) {
    const o = q * QUIET_CONTEXT_FEATURES;
    X.set(around.subarray(q * NOTE_CONTEXT_FEATURES, (q + 1) * NOTE_CONTEXT_FEATURES), o);
    X[o + NOTE_CONTEXT_FEATURES] = usual[q];
    X[o + NOTE_CONTEXT_FEATURES + 1] = nearestRival(S, first, q);
  }
  return X;
}

/* how sure the judge is about the same key a moment earlier or later: a slow start looks like several starts */
function nearestRival(S, first, q) {
  const row = S.by[S.k[q]];
  const at = row.indexOf(q);
  let most = 0;
  for (const other of [row[at - 1], row[at + 1]])
    if (other !== undefined && Math.abs(S.t[other] - S.t[q]) < 0.25) most = Math.max(most, first[other]);
  return most;
}

/* how likely each candidate is to be a real note. usual: what the judge for songs with a beat made of them */
export function judgeQuietNotes(S, usual, g) {
  const trees = trainedTrees();
  const first = scoreTrees(trees.slow1[0], S.X, NOTE_FEATURES);
  return scoreTrees(trees.slow2[0], quietContext(S, first, usual, g), QUIET_CONTEXT_FEATURES);
}

/* ---- what is playing? ---- */

/* columns of the note evidence, and how much each says for a piano: how sharply notes start, and what sounds with them */
const PIANO_CLUES = [
  [0, 18.11],
  [44, -36.32],
  [24, 16.98],
  [45, -23.34],
];
const PIANO_BASE = -10.91;

/* 'piano', 'held' for strings, winds and choirs, or null. usual: as above */
export function guessSound(S, usual) {
  const sure = [...usual.keys()].filter((q) => usual[q] > 0.6);
  if (sure.length < 8) return null;
  const typical = (k) => sure.reduce((sum, q) => sum + S.X[q * NOTE_FEATURES + k], 0) / sure.length;
  if (PIANO_CLUES.reduce((sum, [k, weight]) => sum + weight * typical(k), PIANO_BASE) > 0) return 'piano';
  const staysLoud = typical(5) / typical(3);
  return staysLoud > 0.83 && typical(0) < 0.8 ? 'held' : null;
}

/* ---- the two hands of a pianist ---- */

/* sets part on every note, and how hard its key was pressed */
export function playWithHands(N, S) {
  const trees = trainedTrees();
  const left = scoreTrees(trees.hand1[0], roleFeatures(N, S), ROLE_FEATURES);
  const around = roleContext(N, [left, left.map((p) => 1 - p)]);
  const isLeft = scoreTrees(trees.hand2[0], around, 2 * CONTEXT_PER_PART);
  const rows = new Float32Array(N.length * NOTE_FEATURES);
  N.forEach(({ q }, i) => rows.set(S.X.subarray(q * NOTE_FEATURES, (q + 1) * NOTE_FEATURES), i * NOTE_FEATURES));
  const touch = scoreTrees(trees.touch[0], rows, NOTE_FEATURES);
  N.forEach((note, i) => {
    note.part = isLeft[i] > 0.5 ? BASS : LEAD;
    note.a = clamp(0.5 + 0.2 * Math.log(touch[i] / (1 - touch[i])), 0.1, 0.9);
  });
}
