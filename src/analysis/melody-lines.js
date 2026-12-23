/* Follows tunes through time. Judging notes one by one mixes two melodies that play at once, so this looks for the best
   way to thread every note into a lead line, a second line, the chords or the bass, as a whole. */

export const LEAD = 0,
  CHORDS = 1,
  BASS = 2,
  SECOND = 3;

export const LINK_FEATURES = 32;
const REACH = 8; // how many notes back a line may continue from
const LONGEST_GAP = 5; // seconds
const TOGETHER = 0.05; // notes starting closer than this can't be in the same line
/* columns of the note evidence that say something about the instrument: how it fades and which overtones it has */
const TIMBRE = [3, 4, 5, 7, 8, 9, 57, 59, 60, 61, 65, 67, 68, 69];

/* for each note, the melodic notes before it that it might follow on from: [index, row in X] */
function linkCandidates(N, S, melodic, bpm) {
  const rows = [],
    from = [],
    recent = [];
  for (let i = 0; i < N.length; i++) {
    from.push([]);
    if (melodic[i] < 0.12) continue;
    const y = N[i],
      wy = y.q * S.w;
    let between = 0;
    for (let r = recent.length - 1; r >= 0 && between < REACH; r--) {
      const j = recent[r],
        x = N[j],
        dt = y.t - x.t;
      if (dt > LONGEST_GAP) break;
      if (dt < TOGETHER) continue;
      const jump = y.p - x.p,
        gap = y.t - x.t - x.d,
        wx = x.q * S.w;
      from[i].push([j, rows.length]);
      rows.push([
        jump,
        Math.abs(jump),
        dt,
        (dt * bpm) / 60,
        gap,
        Math.min(0, gap) / x.d,
        x.d,
        y.d,
        y.p,
        y.a - x.a,
        y.c - x.c,
        melodic[i],
        melodic[j],
        between++,
        S.X[wy] - S.X[wx],
        S.X[wy + 1] - S.X[wx + 1],
        ...TIMBRE.map((k) => S.X[wy + k] - S.X[wx + k]),
        Math.abs(S.X[wy + 59] - S.X[wx + 59]) + Math.abs(S.X[wy + 61] - S.X[wx + 61]),
        jump % 12 === 0 ? 1 : 0,
      ]);
    }
    recent.push(i);
  }
  return { from, X: Float32Array.from(rows.flat()) };
}

const log = (p) => Math.log(Math.max(1e-4, p));
const odds = (p) => log(p) - log(1 - p);

/* how the clues are weighed against each other, fitted on generated songs */
const LINK_WEIGHT = 1,
  NEW_LINE_COST = -1;

/* link[row]: how likely the two notes are in the same line.
   Keeps the best score for every pair of (last lead note, last second note), one note at a time. */
function threadLines(N, P, from, link) {
  const n = P[0].length;
  let states = new Map([['-1,-1', { a: -1, b: -1, score: 0, path: null }]]);
  for (let i = 0; i < n; i++) {
    const next = new Map(),
      follow = new Map(from[i].map(([j, row]) => [j, LINK_WEIGHT * odds(link[row])]));
    const offer = (a, b, score, part, path) => {
      const key = a + ',' + b,
        old = next.get(key);
      if (!old || score > old.score) next.set(key, { a, b, score, path: { part, before: path } });
    };
    const rest = P[CHORDS][i] >= P[BASS][i] ? CHORDS : BASS;
    for (const { a, b, score, path } of states.values()) {
      offer(a, b, score + log(P[rest][i]), rest, path);
      if (P[LEAD][i] + P[SECOND][i] < 0.12) continue;
      /* a line that has been silent for a long time may start again anywhere */
      const step = (last) =>
        follow.get(last) ?? (last < 0 || N[i].t - N[last].t >= TOGETHER ? NEW_LINE_COST : -Infinity);
      offer(i, b, score + log(P[LEAD][i]) + step(a), LEAD, path);
      offer(a, i, score + log(P[SECOND][i]) + step(b), SECOND, path);
    }
    states = next;
    if (states.size > 160) {
      const kept = [...states].sort((x, y) => y[1].score - x[1].score).slice(0, 120);
      states = new Map(kept);
    }
  }
  let best = null;
  for (const s of states.values()) if (!best || s.score > best.score) best = s;
  const parts = [];
  for (let p = best.path; p; p = p.before) parts.push(p.part);
  return parts.reverse();
}

/* ---- does each line keep the same sound all the way through? ---- */

const SOUND = [0, 1, 3, 4, 8, 9, 57, 59, 60, 61, 67, 68, 69];
const ENOUGH = 8; // notes needed before a line's sound means anything

function describe(rows) {
  const mean = rows[0].map((_, k) => rows.reduce((sum, row) => sum + row[k], 0) / rows.length);
  const spread = mean.map((m, k) => rows.reduce((sum, row) => sum + (row[k] - m) ** 2, 0) / rows.length);
  return { mean, spread, count: rows.length };
}

/* compares every note with the typical note of both lines and shifts its chances towards the closer one, so that the
   lines don't swap places halfway through the song */
function compareWithLines(N, S, P, parts) {
  const rows = N.map((x) => [x.p, x.a * 20, Math.log(x.d + 0.05) * 4, ...SOUND.map((k) => S.X[x.q * S.w + k])]);
  const lead = rows.filter((_, i) => parts[i] === LEAD),
    second = rows.filter((_, i) => parts[i] === SECOND);
  if (lead.length < ENOUGH || second.length < ENOUGH) return P;
  const a = describe(lead),
    b = describe(second);
  const spread = a.spread.map(
    (v, k) => (v * a.count + b.spread[k] * b.count) / (a.count + b.count) + (k === 0 ? 6 : 0.05),
  );
  const out = P.map((p) => Float32Array.from(p));
  rows.forEach((row, i) => {
    let closer = 0; // above 0: more like the lead
    row.forEach((v, k) => (closer += ((v - b.mean[k]) ** 2 - (v - a.mean[k]) ** 2) / 2 / spread[k]));
    closer = Math.max(-3, Math.min(3, closer * 0.35));
    const both = P[LEAD][i] + P[SECOND][i];
    const before = Math.log((P[LEAD][i] + 1e-4) / (P[SECOND][i] + 1e-4));
    const share = 1 / (1 + Math.exp(-(before * 0.4 + closer)));
    out[LEAD][i] = both * share;
    out[SECOND][i] = both * (1 - share);
  });
  return out;
}

/* is there really a second tune, or only the tops of some chords? */
function isRealTune(N, P, parts) {
  const second = N.flatMap((_, i) => (parts[i] === SECOND ? [i] : []));
  const leads = parts.filter((part) => part === LEAD).length;
  if (second.length < 6 || second.length < leads * 0.05) return false;
  const certainty = second.reduce((sum, i) => sum + P[SECOND][i], 0) / second.length;
  const startsWithChord = (i) => {
    for (let j = Math.max(0, i - 6); j < Math.min(N.length, i + 7); j++)
      if (parts[j] === CHORDS && Math.abs(N[j].t - N[i].t) < TOGETHER) return true;
    return false;
  };
  return certainty >= 0.12 && second.filter(startsWithChord).length <= second.length * 0.8;
}

/* a line plays one note at a time, so each note stops where the next begins */
function trimOverlaps(N, parts, part) {
  let last = null;
  N.forEach((x, i) => {
    if (parts[i] !== part) return;
    if (last && last.t + last.d > x.t) last.d = Math.max(0.05, x.t - last.t);
    last = x;
  });
}

/* P: for each part, how likely each note is to be in it. scoreLinks: how likely two notes are in the same line.
   Returns the part of every note */
export function followLines(N, S, P, bpm, scoreLinks) {
  const melodic = P[LEAD].map((p, i) => p + P[SECOND][i]);
  const { from, X } = linkCandidates(N, S, melodic, bpm);
  const link = scoreLinks(X);
  const firstTry = threadLines(N, P, from, link);
  let parts = threadLines(N, compareWithLines(N, S, P, firstTry), from, link);
  if (!isRealTune(N, P, parts)) parts = parts.map((part) => (part === SECOND ? CHORDS : part));
  trimOverlaps(N, parts, LEAD);
  trimOverlaps(N, parts, SECOND);
  return parts;
}
