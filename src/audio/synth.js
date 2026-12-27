import { DRUM_KITS } from './drum-kits.js';
import { INSTRUMENTS } from './instruments.js';
import { playNatural, prepareNatural } from './natural-voice.js';

const noiseCache = new WeakMap();

function noiseFor(ctx) {
  let k = noiseCache.get(ctx);
  if (k) return k;
  const n = ctx.sampleRate,
    noise = ctx.createBuffer(1, n, n),
    crunch = ctx.createBuffer(1, n, n);
  const a = noise.getChannelData(0),
    b = crunch.getChannelData(0);
  let h = 0,
    seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
  for (let i = 0; i < n; i++) {
    a[i] = rnd();
    if (i % 5 === 0) h = rnd() > 0 ? 0.8 : -0.8;
    b[i] = h;
  }
  noiseCache.set(ctx, (k = { noise, crunch, waves: {} }));
  return k;
}

function createTone(ctx, I, id, f) {
  const o = ctx.createOscillator();
  if (I.w) {
    const K = noiseFor(ctx);
    o.setPeriodicWave(
      (K.waves[id] ||= ctx.createPeriodicWave(new Float32Array(I.w.length + 1), Float32Array.from([0, ...I.w]), {
        disableNormalization: false,
      })),
    );
  } else o.type = I.t || 'sine';
  o.frequency.value = f;
  return o;
}

/* a plucked string: a burst of noise going round a loop that gets duller each time (Karplus-Strong) */
const stringCache = new Map();

function pluckedString(ctx, id, k, p, f) {
  const sr = ctx.sampleRate,
    key = id + p + '/' + sr;
  let b = stringCache.get(key);
  if (b) return b;
  const len = Math.ceil(sr * Math.min(4, k.t * 1.1 + 0.1)),
    N = Math.max(2, Math.floor(sr / f - k.dull)),
    damp = 10 ** (-3 / (f * k.t)),
    buf = ctx.createBuffer(1, len, sr),
    y = buf.getChannelData(0),
    x = new Float32Array(N);
  let seed = 1 + p * 7919,
    lp = 0;
  for (let i = 0; i < N; i++) {
    seed = (seed * 16807) % 2147483647;
    lp += (seed / 1073741824 - 1 - lp) * (1 - k.soft * 0.85);
    x[i] = lp;
  }
  let mean = 0;
  for (const v of x) mean += v / N;
  const at = Math.max(1, Math.round(N * k.pick));
  for (let i = 0; i < len; i++) {
    const e = i < N ? x[i] - mean - (x[(i - at + N) % N] - mean) * 0.9 : 0;
    y[i] = e + (i >= N ? damp * ((1 - k.dull) * y[i - N] + k.dull * (i > N ? y[i - N - 1] : 0)) : 0);
  }
  let e = 1e-9;
  const m = Math.min(len, Math.floor(sr * 0.12));
  for (let i = 0; i < m; i++) e += y[i] * y[i];
  const g = 0.35 / Math.sqrt(e / m);
  for (let i = 0; i < len; i++) y[i] *= g * Math.min(1, (len - i) / 400);
  if (stringCache.size > 240) stringCache.delete(stringCache.keys().next().value);
  stringCache.set(key, (b = { buf, rate: (f * (N + k.dull)) / sr }));
  return b;
}

const driveCurves = {},
  driveCurve = (k) =>
    (driveCurves[k] ||= Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(k * (i / 512 - 1)) / Math.tanh(k)));

/* gets one note ready ahead of time. Returns true if that took any work */
export const prepareNote = (ctx, id, p) => prepareNatural(ctx, id, INSTRUMENTS[id], p);

export function playNote(ctx, out, id, p, t, dur, v) {
  const I = INSTRUMENTS[id] || INSTRUMENTS.chip;
  if (I.real) return playNatural(ctx, out, id, I, p, t, dur, v);
  const f = 440 * 2 ** ((p - 69) / 12),
    g = ctx.createGain(),
    L = v * I.lv,
    own = I.parts || I.ks,
    end = t + Math.max(dur, I.a + 0.01, I.ring || 0),
    stop = end + I.r * 1.6 + 0.02;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(L, t + I.a);
  if (!own) g.gain.setTargetAtTime(L * I.s, t + I.a, I.d / 2.5);
  g.gain.setTargetAtTime(0, end, I.r / 4);
  const os = [],
    low = [],
    tune = [],
    lfo = (rate, depth, to, from = 0) => {
      const l = ctx.createOscillator(),
        lg = ctx.createGain();
      l.frequency.value = rate;
      if (from) {
        lg.gain.setValueAtTime(0, t);
        lg.gain.linearRampToValueAtTime(depth, t + from);
      } else lg.gain.value = depth;
      l.connect(lg);
      to.forEach((x) => lg.connect(x));
      low.push(l);
    };
  let into = g;
  const before = (n) => {
    n.connect(into);
    into = n;
  };
  if (I.cab) {
    const c = ctx.createBiquadFilter(),
      h = ctx.createBiquadFilter();
    c.type = 'lowpass';
    c.frequency.value = 4200;
    h.type = 'highpass';
    h.frequency.value = 90;
    before(c);
    before(h);
  }
  if (I.cut) {
    const q = ctx.createBiquadFilter(),
      top = (x) => Math.min(16000, x),
      c = top(f * I.cut + 300);
    q.type = 'lowpass';
    q.Q.value = I.q || 1;
    q.frequency.setValueAtTime(c, t);
    if (I.sweep) {
      const [m, w] = I.sweep === 1 ? [1.8, 0.12] : I.sweep;
      q.frequency.setTargetAtTime(top(f * m + 200), t, w);
    }
    before(q);
    if (I.wob) lfo(I.wob[0], I.wob[1] * 1200, [q.detune]);
  }
  if (I.form) {
    const mix = into,
      inp = ctx.createGain();
    for (const [hz, q, l] of I.form) {
      const b = ctx.createBiquadFilter(),
        bg = ctx.createGain();
      b.type = 'bandpass';
      b.frequency.value = hz;
      b.Q.value = q;
      bg.gain.value = l;
      inp.connect(b).connect(bg).connect(mix);
    }
    const dry = ctx.createGain();
    dry.gain.value = 0.12;
    inp.connect(dry).connect(mix);
    into = inp;
  }
  if (I.drive) {
    const s = ctx.createWaveShaper();
    s.curve = driveCurve(I.drive);
    s.oversample = '2x';
    before(s);
  }
  if (I.fm) {
    const m = ctx.createOscillator(),
      mg = ctx.createGain();
    m.frequency.value = f * I.fm[0];
    mg.gain.setValueAtTime(f * I.fm[1], t);
    mg.gain.setTargetAtTime(0, t, I.d / 4);
    const c = ctx.createOscillator();
    c.frequency.value = f;
    m.connect(mg).connect(c.frequency);
    os.push(m, c);
    c.connect(into);
    tune.push(m.detune, c.detune);
  } else if (I.parts) {
    for (const [m, l, d] of I.parts) {
      if (f * m > 17000) continue;
      const o = ctx.createOscillator(),
        e = ctx.createGain(),
        len = d * Math.min(1.6, Math.max(0.35, (500 / f) ** 0.35));
      o.frequency.value = f * m;
      e.gain.setValueAtTime(l, t);
      e.gain.setTargetAtTime(0, t, len / 3);
      o.connect(e).connect(into);
      os.push(o);
      tune.push(o.detune);
    }
  } else if (I.ks) {
    const s = ctx.createBufferSource(),
      b = pluckedString(ctx, id, I.ks, p, f);
    s.buffer = b.buf;
    s.playbackRate.value = b.rate;
    s.connect(into);
    os.push(s);
    tune.push(s.detune);
  } else {
    const sides = I.wide ? [-1, -0.45, 0, 0.5, 1].map((x) => x * I.two) : I.two ? [-I.two, I.two] : [0];
    for (const dt of sides) {
      const o = createTone(ctx, I, id, f);
      o.detune.value = dt;
      o.connect(into);
      os.push(o);
      tune.push(o.detune);
    }
    if (I.sub) {
      const o = createTone(ctx, I, id, f / 2),
        sg = ctx.createGain();
      sg.gain.value = I.sub;
      o.connect(sg).connect(into);
      os.push(o);
      tune.push(o.detune);
    }
  }
  const noise = () => {
    const s = ctx.createBufferSource();
    s.buffer = noiseFor(ctx).noise;
    s.loop = true;
    return s;
  };
  if (I.breath) {
    const s = noise(),
      b = ctx.createBiquadFilter(),
      bg = ctx.createGain();
    b.type = 'bandpass';
    b.frequency.value = Math.min(9000, f * 2);
    b.Q.value = 1.5;
    bg.gain.value = I.breath * 2;
    s.connect(b).connect(bg).connect(g);
    os.push(s);
  }
  if (I.knock) {
    const [hz, l, d] = I.knock,
      s = noise(),
      b = ctx.createBiquadFilter(),
      e = ctx.createGain();
    b.type = 'bandpass';
    b.frequency.value = hz;
    e.gain.setValueAtTime(l * 2, t);
    e.gain.exponentialRampToValueAtTime(0.0005, t + d * 3);
    s.connect(b).connect(e).connect(g);
    os.push(s);
  }
  if (I.vib && dur > 0.35) {
    const [rate, cents, wait] = I.vib === 1 ? [5.5, 14, 0.6] : I.vib;
    lfo(rate, cents, tune, wait);
  }
  if (I.slide) {
    const s = ctx.createConstantSource();
    s.offset.setValueAtTime(I.slide[0] * 100, t);
    s.offset.setTargetAtTime(0, t, I.slide[1] / 2);
    tune.forEach((x) => s.connect(x));
    low.push(s);
  }
  let last = g;
  if (I.trem) {
    last = ctx.createGain();
    last.gain.value = 1 - I.trem[1] / 2;
    g.connect(last);
    lfo(I.trem[0], I.trem[1] / 2, [last.gain]);
  }
  last.connect(out);
  const all = [...low, ...os];
  all.forEach((o) => {
    o.start(t);
    o.stop(stop);
  });
  os[0].onended = () => {
    last.disconnect();
  };
  return {
    stop(at) {
      g.gain.cancelScheduledValues(at);
      g.gain.setTargetAtTime(0, at, 0.008);
      all.forEach((o) => {
        try {
          o.stop(at + 0.06);
        } catch {}
      });
    },
  };
}

export function playDrum(ctx, out, id, k, t, v) {
  const K = noiseFor(ctx),
    kt = DRUM_KITS[id] || DRUM_KITS.punch,
    g = ctx.createGain();
  g.gain.value = v;
  g.connect(out);
  let longest = null,
    far = 0;
  for (const x of kt.d[k] || []) {
    const e = ctx.createGain(),
      at = x.at || 0,
      end = t + at + x.d;
    let s;
    if (x.hiss) {
      const b = ctx.createBiquadFilter();
      s = ctx.createBufferSource();
      s.buffer = kt.crunch ? K.crunch : K.noise;
      s.loop = true;
      b.type = x.ty;
      b.frequency.value = x.f;
      b.Q.value = x.q;
      e.gain.setValueAtTime(0, t);
      e.gain.setValueAtTime(x.l, t + at);
      s.connect(b).connect(e);
      s.start(t, (k * 0.13) % 0.5);
    } else {
      s = ctx.createOscillator();
      s.type = x.ty;
      s.frequency.setValueAtTime(x.a, t);
      s.frequency.exponentialRampToValueAtTime(x.b, t + x.fall);
      e.gain.setValueAtTime(x.l, t);
      s.connect(e);
      s.start(t);
    }
    e.gain.exponentialRampToValueAtTime(0.001, end);
    e.connect(g);
    s.stop(end + 0.02);
    if (end > far) {
      far = end;
      longest = s;
    }
  }
  if (longest) longest.onended = () => g.disconnect();
  return {
    stop(at) {
      g.gain.setTargetAtTime(0, at, 0.008);
    },
  };
}
