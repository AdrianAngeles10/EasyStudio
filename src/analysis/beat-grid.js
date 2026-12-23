export const gridOffset = (t, g, div) => {
  const b = (((t - g.first) * g.bpm) / 60) * div;
  return Math.abs(b - Math.round(b)) / div;
};

/* the best evidence for the same thing at other places in the song, in beats */
const REPEAT_BEATS = [0.5, 1, 2, 4, 8, 16];

export function repeatEvidence(ts, ps, t, beat, tol, put) {
  for (const L of REPEAT_BEATS)
    for (const d of [-1, 1]) {
      const want = t + d * L * beat;
      let a = 0,
        b = ts.length;
      while (a < b) {
        const m = (a + b) >> 1;
        if (ts[m] < want - tol) a = m + 1;
        else b = m;
      }
      let best = 0;
      for (; a < ts.length && ts[a] <= want + tol; a++) if (ps[a] > best) best = ps[a];
      put(best);
    }
}

/* which beat is beat one: kicks, crashes, bass notes and chord changes gather there, snares don't */
const BAR_WEIGHTS = [0.3, -1.15, 6.0, 0.15, 1.09, -1.5, 0.51, 0.85, 2.5];

function barClues(N, hits, g) {
  const c = [0, 1, 2, 3].map(() => new Float64Array(9)),
    at = (t) => {
      const b = ((t - g.first) * g.bpm) / 60,
        r = Math.round(b);
      return Math.abs(b - r) < 0.12 ? ((r % 4) + 4) % 4 : -1;
    },
    beat = 60 / g.bpm;
  let end = 0,
    bassP = -1;
  for (const h of hits) {
    const b = at(h.t);
    end = Math.max(end, h.t);
    if (b < 0) continue;
    if (h.k === 0) c[b][0] += h.c;
    if (h.k === 1) c[b][1] += h.c;
    if (h.k === 6) c[b][2] += h.c;
  }
  const seen = {};
  for (const x of N) {
    const b = at(x.t),
      l = Math.min(4, x.d / beat);
    end = Math.max(end, x.t);
    if (x.part === 2) {
      if (b >= 0) {
        c[b][3] += l;
        if (x.p % 12 !== bassP) c[b][4] += 1;
      }
      bassP = x.p % 12;
    } else if (x.part === 1) {
      const z = seen[x.p];
      if (b >= 0) {
        c[b][5] += l / 3;
        if (z === undefined || x.t - z > beat * 3.2) c[b][6] += 1 / 3;
      }
      seen[x.p] = x.t;
    } else if (b >= 0) c[b][7] += l;
  }
  const first = Math.min(...[...N, ...hits].map((x) => x.t)),
    f = N.length + hits.length ? at(first) : -1,
    bars = Math.max(1, end / beat / 4);
  c.forEach((v) => {
    for (let i = 0; i < 8; i++) v[i] = Math.min(2, v[i] / bars);
  });
  if (f >= 0) c[f][8] = 1;
  return c;
}

export function findBarStart(N, hits, g) {
  const s = barClues(N, hits, g).map((v) => {
    let t = 0;
    v.forEach((x, i) => (t += x * BAR_WEIGHTS[i]));
    return t;
  });
  return s.indexOf(Math.max(...s));
}

/* pull starts onto the sixteenth grid, keeping any swing; does nothing when the music doesn't sit on the grid */
export function makeAligner(list, beats) {
  if (list.length < 12) return false;
  const pos = list.map(beats),
    odd = [],
    dev = pos.map((b) => {
      const q = Math.round(b * 4),
        d = b - q / 4;
      if (q & 1) odd.push(d);
      return d;
    });
  odd.sort((a, b) => a - b);
  const mid = odd.length > 8 ? odd[odd.length >> 1] : 0,
    sw = mid > 0.035 ? mid : 0,
    near = dev.filter((d, i) => Math.abs(d - (Math.round(pos[i] * 4) & 1 ? sw : 0)) < 0.055).length / dev.length;
  if (near < 0.66) return false;
  return (b) => {
    const q = Math.round(b * 4),
      to = q / 4 + (q & 1 ? sw : 0);
    return Math.abs(b - to) < 0.085 ? Math.max(0, to) : b;
  };
}
