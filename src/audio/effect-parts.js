/* The pieces that the effects are built from. */

export const percent = (v) => Math.round(v * 100) + '%';
export const decibels = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
export const hertz = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz');
export const perSecond = (v) => v.toFixed(1) + ' / s';

/* how often the Delay repeats, in beats */
export const REPEATS = [
  [0.25, '1/4 beat'],
  [1 / 3, '1/3 beat'],
  [0.5, '1/2 beat'],
  [0.75, '3/4 beat'],
  [1, '1 beat'],
  [1.5, '1½ beats'],
  [2, '2 beats'],
];
export const LONGEST_DELAY = 4; // seconds

/* a knob: k its name in the project, then what it is called and from where to where it turns. curve: 'log' for pitches */
export const knob = (k, name, low, high, start, say, more = {}) => ({ k, name, low, high, start, say, ...more });
export const mix = (start) => knob('mix', 'Amount', 0, 1, start, percent);

/* ---- building blocks ---- */

export function filter(ctx, type, frequency, q = 0.7) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

export function gain(ctx, value = 1) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

/* a slow wave that moves something else */
export function wobble(ctx, rate, depth, ...params) {
  const wave = ctx.createOscillator();
  const amount = gain(ctx, depth);
  wave.frequency.value = rate;
  wave.connect(amount);
  for (const param of params) amount.connect(param);
  wave.start();
  return { wave, amount, stop: () => wave.stop() };
}

/* the sound as it was next to the changed one. At half way both are at full strength */
export function blend(ctx) {
  const input = gain(ctx);
  const output = gain(ctx);
  const dry = gain(ctx);
  const wet = gain(ctx, 0);
  input.connect(dry).connect(output);
  wet.connect(output);
  return {
    input,
    output,
    wet,
    set(amount, to) {
      to(dry.gain, Math.min(1, 2 - 2 * amount));
      to(wet.gain, Math.min(1, 2 * amount));
    },
  };
}

/* the sound of a room: noise that dies away. Kept, because working it out takes a moment */
const rooms = new Map();
export function roomSound(ctx, seconds) {
  const key = seconds + '|' + ctx.sampleRate;
  if (rooms.has(key)) return rooms.get(key);
  const length = Math.round(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 7;
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let y = 0;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      const t = i / length;
      y += (seed / 1073741824 - 1 - y) * (0.7 - 0.5 * t); // the high part dies first, as in a real room
      data[i] = y * Math.exp(-6.9 * t) * Math.min(1, i / 200);
    }
  }
  if (rooms.size > 12) rooms.delete(rooms.keys().next().value);
  rooms.set(key, buffer);
  return buffer;
}

export const curveOf = (shape, points = 2049) =>
  Float32Array.from({ length: points }, (_, i) => shape((i / (points - 1)) * 2 - 1));
