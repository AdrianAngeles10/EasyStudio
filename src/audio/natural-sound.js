/* Works out what a real instrument does when it's played, one overtone at a time: how strong each overtone starts, how
   the wooden body or the mouth changes it, and how quickly it dies away. Nothing here is a recording. */
const RATE = 32000;
const HEAD = 0.7; // seconds for the start of a held note, before the part that repeats
const LOOP = 2; // seconds that repeat while a note is held
const BLOCK = 128;
const HIGHEST = 13500; // Hz

export function randomFrom(seed) {
  let x = (Math.abs(Math.round(seed)) % 2147483646) + 1;
  for (let i = 0; i < 3; i++) x = (x * 16807) % 2147483647;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

/* how much louder the body makes one pitch */
function bodyGain(body, hz) {
  if (!body) return 1;
  let sum = 0.18;
  for (const [center, q, level] of body) sum += level / Math.hypot(1, q * (hz / center - center / hz));
  return sum;
}

/* the overtones of one note: { hz, level, order, time }. time is how long it takes to fade out */
function overtones(k, f) {
  const list = [];
  const time = (hz, share = 1) => {
    if (!k.fade) return Infinity;
    const [ring, damp] = k.fade;
    return (share * ring * Math.min(1.8, Math.sqrt(220 / f))) / (1 + damp * (hz / 1000));
  };
  if (k.modes) {
    k.modes.forEach(([ratio, level, share], i) => {
      const hz = f * ratio;
      if (hz < HIGHEST) list.push({ hz, level: level * bodyGain(k.body, hz), order: i + 1, time: time(hz, share) });
    });
    return list;
  }
  for (let n = 1; n <= 70; n++) {
    const hz = f * n * Math.sqrt(1 + (k.stiff ?? 0) * n * n);
    if (hz > HIGHEST || (k.levels && n > k.levels.length)) break;
    let level = k.levels ? k.levels[n - 1] : n ** -(k.slope ?? 1);
    if (k.spot) level *= Math.abs(Math.sin(n * Math.PI * k.spot)) + 0.03;
    if (k.top) level *= Math.exp(-hz / k.top);
    level *= bodyGain(k.body, hz);
    if (level > 0) list.push({ hz, level, order: n, time: time(hz) });
  }
  return list;
}

function addWave(out, hz, phase, levelAt) {
  const turn = 2 * Math.cos((2 * Math.PI * hz) / RATE);
  let a = Math.sin(phase),
    b = Math.sin(phase - (2 * Math.PI * hz) / RATE),
    level = levelAt(0);
  for (let i = 0; i < out.length; i += BLOCK) {
    const next = levelAt((i + BLOCK) / RATE),
      end = Math.min(out.length, i + BLOCK),
      step = (next - level) / BLOCK;
    for (let j = i; j < end; j++) {
      out[j] += a * level;
      level += step;
      const c = turn * a - b;
      b = a;
      a = c;
    }
    level = next;
    if (i > RATE * 0.1 && Math.abs(level) < 2e-5) return;
  }
}

/* noise around one pitch, made so that its end runs smoothly into its start */
function filteredNoise(length, hz, q, random) {
  const w = (2 * Math.PI * Math.min(hz, 12000)) / RATE,
    alpha = Math.sin(w) / (2 * q),
    raw = Float32Array.from({ length }, () => random() * 2 - 1),
    out = new Float32Array(length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0,
    sum = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < length; i++) {
      const y = (alpha * (raw[i] - x2) + 2 * Math.cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha);
      x2 = x1;
      x1 = raw[i];
      y2 = y1;
      y1 = out[i] = y;
      if (pass) sum += y * y;
    }
  const scale = 1 / Math.sqrt(sum / length + 1e-12);
  return out.map((y) => y * scale);
}

function loudness(data, from, to) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += data[i] * data[i];
  return Math.sqrt(sum / (to - from)) + 1e-9;
}

/* one note as samples. Held notes also say which part to repeat. speed corrects the pitch, because the overtones of a
   held note are moved a hair so that a whole number of waves fits in the loop. */
export function renderNatural(k, f, seed) {
  const held = !k.fade,
    base = held ? Math.max(1, Math.round(f * LOOP)) / LOOP : f,
    list = overtones(k, base),
    random = randomFrom(seed * 7919 + 13),
    longest = Math.max(...list.map((o) => o.time)),
    seconds = held ? HEAD + LOOP : Math.min(6, longest * 1.05 + 0.1),
    data = new Float32Array(Math.ceil(seconds * RATE)),
    bloom = k.bloom ?? (held ? 0.05 : 0.0012);
  for (const o of list) {
    const phase = random() * 2 * Math.PI;
    if (held) {
      /* higher overtones arrive a little later, and every overtone keeps drifting */
      const rise = Math.min(0.12, bloom * (0.3 + 0.12 * o.order)),
        drift = (k.drift ?? 0.12) * Math.min(1.6, 0.6 + o.order * 0.08),
        speeds = [1, 2, 3, 5].map((n) => (n + Math.floor(random() * 3)) / LOOP),
        turns = speeds.map(() => random() * 2 * Math.PI);
      addWave(data, k.modes ? Math.round(o.hz * LOOP) / LOOP : o.hz, phase, (t) => {
        let sway = 0;
        for (let i = 0; i < 4; i++) sway += Math.sin(2 * Math.PI * speeds[i] * t + turns[i]);
        return o.level * (1 - Math.exp(-t / rise)) * (1 + (drift * sway) / 2);
      });
    } else {
      /* two strings that are never perfectly in tune, one ringing longer than the other */
      const strings = k.pair ? [-0.5, 0.5] : [0];
      strings.forEach((side, i) => {
        const time = i ? o.time : o.time * (k.pair ? 0.55 : 1),
          share = k.pair ? (i ? 0.4 : 0.6) : 1;
        addWave(
          data,
          o.hz * 2 ** ((side * (k.pair ?? 0)) / 1200),
          phase + i * 0.6,
          (t) => o.level * share * (1 - Math.exp(-t / bloom)) * Math.exp((-6.9 * t) / time),
        );
      });
    }
  }
  const from = held ? Math.round(HEAD * RATE) : 0,
    to = held ? data.length : Math.min(data.length, Math.round(0.15 * RATE)),
    size = loudness(data, from, to);
  for (let i = 0; i < data.length; i++) data[i] /= size;
  if (k.air) {
    const [level, hz, q] = k.air,
      noise = filteredNoise(LOOP * RATE, hz < 20 ? base * hz : hz, q, random);
    for (let i = 0; i < data.length; i++)
      data[i] += level * noise[i % noise.length] * (1 - Math.exp(-i / (0.02 * RATE))) * (1 + 1.5 * Math.exp(-i / 1500));
  }
  if (k.knock) {
    /* the hammer, fingertip, stick or tongue that starts the note */
    const [hz, level, time] = k.knock,
      noise = filteredNoise(Math.ceil(time * 5 * RATE), hz, 1.2, random);
    for (let i = 0; i < Math.min(noise.length, data.length); i++)
      data[i] += level * noise[i] * Math.min(1, i / 20) * Math.exp(-i / (time * RATE));
  }
  for (let i = 0; i < data.length; i++) data[i] *= 0.25;
  if (!held) for (let i = 1; i <= 400; i++) data[data.length - i] *= i / 400;
  return { data, rate: RATE, speed: f / base, loop: held ? [HEAD, HEAD + LOOP] : null };
}
