export const ROLE_FEATURES = 30,
  CONTEXT_PER_PART = 4;

export function roleFeatures(N, S) {
  const n = N.length,
    X = new Float32Array(n * ROLE_FEATURES),
    all = N.map((x) => x.p).sort((a, b) => a - b),
    pct = (p) => {
      let a = 0,
        b = n;
      while (a < b) {
        const m = (a + b) >> 1;
        if (all[m] < p) a = m + 1;
        else b = m;
      }
      return a / (n || 1);
    };
  let from = 0;
  for (let i = 0; i < n; i++) {
    const x = N[i];
    let o = i * ROLE_FEATURES;
    const put = (v) => (X[o++] = v);
    while (N[from].t < x.t - 4) from++;
    let ab = 0,
      be = 0,
      ga = 36,
      gb = 36,
      sa = 0,
      sb = 0,
      sg = 36,
      su = 36,
      near = [],
      prev = null,
      nx = null,
      loud = 0,
      same = 0;
    for (let j = from; j < n && N[j].t < x.t + 4; j++) {
      const y = N[j];
      if (j === i) continue;
      const dt = y.t - x.t;
      near.push(y.p);
      if (Math.abs(dt) < 2) loud = Math.max(loud, y.a);
      if (y.p === x.p) same++;
      if (Math.min(x.t + x.d, y.t + y.d) - Math.max(x.t, y.t) > 0.03) {
        if (y.p > x.p) {
          ab++;
          ga = Math.min(ga, y.p - x.p);
        } else if (y.p < x.p) {
          be++;
          gb = Math.min(gb, x.p - y.p);
        }
      }
      if (Math.abs(dt) < 0.04) {
        if (y.p > x.p) {
          sa++;
          sg = Math.min(sg, y.p - x.p);
        } else {
          sb++;
          su = Math.min(su, x.p - y.p);
        }
      }
      if (
        dt < -0.04 &&
        Math.abs(y.p - x.p) < 13 &&
        (!prev || Math.abs(y.t + y.d - x.t) < Math.abs(prev.t + prev.d - x.t))
      )
        prev = y;
      if (dt > 0.04 && Math.abs(y.p - x.p) < 13 && !nx) nx = y;
    }
    near.sort((a, b) => a - b);
    const m = near[near.length >> 1] ?? x.p,
      h = near[Math.floor(near.length * 0.9)] ?? x.p,
      l = near[Math.floor(near.length * 0.1)] ?? x.p,
      w = x.q * S.w;
    put(x.p);
    put(pct(x.p));
    put(x.p - m);
    put(x.p - h);
    put(x.p - l);
    put(ab);
    put(be);
    put(ga);
    put(gb);
    put(sa);
    put(sb);
    put(sg);
    put(su);
    put(x.d);
    put(x.a);
    put(x.a - loud);
    put(x.c);
    put(same);
    put(near.length);
    put(prev ? x.p - prev.p : 20);
    put(prev ? x.t - prev.t : 5);
    put(nx ? nx.p - x.p : 20);
    put(nx ? nx.t - x.t : 5);
    put(S.X[w]);
    put(S.X[w + 1]);
    for (const j of [57, 59, 61]) put(S.X[w + j]);
    put(S.X[w + 5] - S.X[w + 3]);
    put(S.X[w + 53]);
  }
  return X;
}

export function roleContext(N, P) {
  /* notes of one part stay close together in pitch, so ask the neighbours */
  const n = N.length,
    kinds = P.length,
    w = kinds * CONTEXT_PER_PART,
    X = new Float32Array(n * w);
  let from = 0;
  for (let i = 0; i < n; i++) {
    const x = N[i];
    while (N[from].t < x.t - 5) from++;
    const s = P.map(() => 0),
      e = P.map(() => 0),
      u = P.map(() => 0);
    let a = 1e-6,
      b = 1e-6,
      c = 1e-6;
    for (let j = from; j < n && N[j].t < x.t + 5; j++) {
      if (j === i) continue;
      const y = N[j],
        d = Math.abs(y.p - x.p),
        dt = Math.abs(y.t - x.t),
        v = Math.exp((-d * d) / 18 - dt / 2);
      a += v;
      for (let q = 0; q < kinds; q++) s[q] += v * P[q][j];
      if (dt < 0.04) {
        b++;
        for (let q = 0; q < kinds; q++) e[q] += P[q][j];
      }
      if (d < 1) {
        c++;
        for (let q = 0; q < kinds; q++) u[q] += P[q][j];
      }
    }
    let o = i * w;
    for (let q = 0; q < kinds; q++) {
      X[o++] = P[q][i];
      X[o++] = s[q] / a;
      X[o++] = e[q];
      X[o++] = u[q] / c;
    }
  }
  return X;
}
