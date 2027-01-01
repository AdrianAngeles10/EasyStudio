import { clamp } from '../util.js';
import { nextTask } from './constants.js';
import {
  DRUM_CONTEXT_FEATURES,
  DRUM_FEATURES,
  DRUM_KINDS,
  drumContext,
  findDrumCandidates,
} from './drum-candidates.js';
import { LINK_FEATURES, followLines } from './melody-lines.js';
import {
  NOTE_CONTEXT_FEATURES,
  NOTE_FEATURES,
  findNoteCandidates,
  measureLengths,
  noteContext,
} from './note-candidates.js';
import { guessSound, judgeQuietNotes, playWithHands } from './quiet-music.js';
import { findTempo } from './tempo.js';
import { CONTEXT_PER_PART, ROLE_FEATURES, roleContext, roleFeatures } from './track-roles.js';
import { scoreTrees, trainedTrees } from './trees.js';

/* how likely a note or drum hit must be to get written down; the slider moves these */
const NOTE_THRESHOLD = 0.5,
  DRUM_THRESHOLDS = [0.5, 0.42, 0.45, 0.4, 0.5, 0.42];

/* songs with drums are all above this, music without them below */
const NO_DRUMS = 0.1;
const QUIET_THRESHOLD = 0.42;
/* how far a note may fade before it counts as ended: a pedal keeps notes going, a big hall only seems to */
const PIANO_FADE = 0.2,
  QUIET_FADE = 0.7;

/* everything that takes time happens once here; writeNotes() below is quick, so the slider can be changed freely */
export async function analyseRecording({ raw, tune, mixSemitones, tuneSemitones, drumBands, mixBands, pulse }) {
  const B = trainedTrees(),
    D = findDrumCandidates(drumBands.Z, mixBands.Z, drumBands.n),
    heardWith = findTempo(pulse, D.t); // the judges were trained with this one
  await nextTask();
  const d1 = DRUM_KINDS.map((_, k) => scoreTrees(B.d1[k], D.X, DRUM_FEATURES)),
    again = drumContext(D, d1, heardWith),
    dq = DRUM_KINDS.map((_, k) => scoreTrees(B.d2[k], again[k], DRUM_CONTEXT_FEATURES));
  await nextTask();
  const S = findNoteCandidates(raw, tune, mixSemitones, tuneSemitones, D.flux, heardWith);
  await nextTask();
  const q1 = scoreTrees(B.n1[0], S.X, NOTE_FEATURES);
  await nextTask();
  const q = scoreTrees(B.n2[0], noteContext(S, q1, heardWith), NOTE_CONTEXT_FEATURES);
  await nextTask();
  const quiet = judgeQuietNotes(S, q, heardWith);
  await nextTask();
  const hasDrums = drumShare(d1) > NO_DRUMS;
  const sound = hasDrums ? null : guessSound(S, q);
  const g = hasDrums
    ? heardWith
    : findTempo(pulse, S.t.filter((_, i) => quiet[i] > 0.5), true); // prettier-ignore
  /* now that the real hits are known, use them to place the grid more exactly */
  const dev = [],
    add = (t) => {
      const b = ((t - g.first) * g.bpm) / 15;
      if (Math.abs(b - Math.round(b)) < 0.4) dev.push(b - Math.round(b));
    };
  D.t.forEach((t, i) => {
    if (Math.max(dq[0][i], dq[1][i], dq[2][i]) > 0.6) add(t);
  });
  if (dev.length < 12)
    S.t.forEach((t, i) => {
      if (q[i] > 0.7) add(t);
    });
  dev.sort((a, b) => a - b);
  if (dev.length) g.first += (dev[dev.length >> 1] * 15) / g.bpm;
  return { g, S, q, quiet, hasDrums, sound, D: { t: D.t, X: D.X }, dq };
}

/* how many of the possible hits really sound like a kick, snare or hat */
function drumShare([kicks, snares, hats]) {
  let real = 0;
  kicks.forEach((kick, i) => (real += Math.max(kick, snares[i], hats[i])));
  return real / (kicks.length || 1);
}

/* turns the scores of one set of trees per part into chances that add up to 1 */
function shareOut(scores) {
  const odds = scores.map((p) => p.map((v) => v / (1 - v + 1e-9)));
  const total = odds[0].map((_, i) => odds.reduce((sum, o) => sum + o[i], 0));
  return odds.map((o) => o.map((v, i) => v / total[i]));
}

/* sets part on every note: lead, chords, bass or second tune */
function assignParts(N, S, bpm) {
  const B = trainedTrees(),
    judge = (trees, X, width) => shareOut(trees.map((set) => scoreTrees(set, X, width))),
    alone = judge(B.t1, roleFeatures(N, S), ROLE_FEATURES),
    together = judge(B.t2, roleContext(N, alone), alone.length * CONTEXT_PER_PART);
  followLines(N, S, together, bpm, (X) => scoreTrees(B.link[0], X, LINK_FEATURES)).forEach(
    (part, i) => (N[i].part = part),
  );
}

/* isPiano: two hands on one piano instead of a melody, chords and bass */
export function writeNotes(K, sens, isPiano = K.sound === 'piano') {
  const isQuiet = isPiano || !K.hasDrums;
  const { S } = K,
    q = isQuiet ? K.quiet : K.q,
    need = clamp((isQuiet ? QUIET_THRESHOLD : NOTE_THRESHOLD) - (sens - 0.5) * 0.75, 0.08, 0.92),
    keep = [];
  for (let i = 0; i < q.length; i++) if (q[i] > need) keep.push(i);
  const N = measureLengths(S, keep, isPiano ? PIANO_FADE : isQuiet ? QUIET_FADE : undefined);
  N.forEach((x) => (x.c = q[x.q]));
  if (N.length && isPiano) playWithHands(N, S);
  else if (N.length) assignParts(N, S, K.g.bpm);
  return { notes: N, hits: isPiano ? [] : writeHits(K, sens) };
}

function writeHits(K, sens) {
  const hits = [],
    C = K.dq,
    row = { kick: 0, snare: 1, hat: 3, open: 4, crash: 6, tom: 5 };
  let real = 0;
  for (let i = 0; i < K.D.t.length; i++) real += Math.max(C[0][i], C[1][i], C[2][i]);
  K.D.t.forEach((t, i) => {
    const on = DRUM_KINDS.map((k, j) => C[j][i] > clamp(DRUM_THRESHOLDS[j] - (sens - 0.5) * 0.6, 0.08, 0.92));
    if (on[3] || on[4]) on[2] = on[2] && C[2][i] > Math.max(C[3][i], C[4][i]);
    if (on[4] && on[3]) on[C[4][i] > C[3][i] ? 3 : 4] = false;
    DRUM_KINDS.forEach((k, j) => {
      if (!on[j]) return;
      const b = [
        [0, 3],
        [5, 8],
        [10, 12],
        [10, 12],
        [8, 12],
        [2, 6],
      ][j];
      let v = -9;
      for (let z = b[0]; z < b[1]; z++) v = Math.max(v, K.D.X[i * DRUM_FEATURES + z * 4]);
      hits.push({ t, k: row[k], v: clamp(Math.exp(v / 1.9), 0.25, 1), c: C[j][i] });
    });
  });
  /* one drum can't be struck twice within a twentieth of a second: keep the surer one */
  hits.sort((a, b) => b.c - a.c);
  const once = [];
  for (const h of hits) if (!once.some((o) => o.k === h.k && Math.abs(o.t - h.t) < 0.055)) once.push(h);
  hits.length = 0;
  hits.push(...once.sort((a, b) => a.t - b.t));
  return real / (K.D.t.length || 1) < 0.06 || hits.length < 4 ? [] : hits;
}
