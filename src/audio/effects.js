/* The effects for the rack in the mixer. Each one is a recipe: its knobs, and how to build it from Web Audio nodes.
   A track keeps its effects as a list, in the order the sound goes through them:
     track.fx = [{ type: 'reverb', size: 2.5, mix: 0.3, off: true }, ...]   (off only when it is switched off) */
import { clamp } from '../util.js';

export const MOST_EFFECTS = 8;

const percent = (v) => Math.round(v * 100) + '%';
const decibels = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
const hertz = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz');
const perSecond = (v) => v.toFixed(1) + ' / s';

/* how often the Delay repeats, in beats */
const REPEATS = [
  [0.25, '1/4 beat'],
  [1 / 3, '1/3 beat'],
  [0.5, '1/2 beat'],
  [0.75, '3/4 beat'],
  [1, '1 beat'],
  [1.5, '1½ beats'],
  [2, '2 beats'],
];
const LONGEST_DELAY = 4; // seconds

/* a knob: k its name in the project, then what it is called and from where to where it turns. curve: 'log' for pitches */
const knob = (k, name, low, high, start, say, more = {}) => ({ k, name, low, high, start, say, ...more });
const mix = (start) => knob('mix', 'Amount', 0, 1, start, percent);

/* ---- building blocks ---- */

function filter(ctx, type, frequency, q = 0.7) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

function gain(ctx, value = 1) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

/* a slow wave that moves something else */
function wobble(ctx, rate, depth, ...params) {
  const wave = ctx.createOscillator();
  const amount = gain(ctx, depth);
  wave.frequency.value = rate;
  wave.connect(amount);
  for (const param of params) amount.connect(param);
  wave.start();
  return { wave, amount, stop: () => wave.stop() };
}

/* the sound as it was next to the changed one. At half way both are at full strength */
function blend(ctx) {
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
function roomSound(ctx, seconds) {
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

const curveOf = (shape, points = 2049) =>
  Float32Array.from({ length: points }, (_, i) => shape((i / (points - 1)) * 2 - 1));

/* ---- the effects ---- */

/* build(ctx) returns { input, output, set(values, to, bpm), stop() }. to(param, value) moves a knob without a click */
export const EFFECTS = {
  eq: {
    name: 'EQ',
    does: 'Turns the low, middle or high part up or down',
    knobs: [
      knob('low', 'Low', -12, 12, 0, decibels),
      knob('mid', 'Mid', -12, 12, 0, decibels),
      knob('high', 'High', -12, 12, 0, decibels),
    ],
    build(ctx) {
      const low = filter(ctx, 'lowshelf', 160);
      const mid = filter(ctx, 'peaking', 1000, 0.8);
      const high = filter(ctx, 'highshelf', 4500);
      low.connect(mid).connect(high);
      return {
        input: low,
        output: high,
        set(v, to) {
          to(low.gain, v.low);
          to(mid.gain, v.mid);
          to(high.gain, v.high);
        },
      };
    },
  },
  compressor: {
    name: 'Compressor',
    does: 'Evens out loud and quiet parts, for more punch',
    knobs: [
      knob('squeeze', 'Squeeze', 0, 1, 0.4, percent),
      knob('speed', 'Speed', 0.001, 0.08, 0.01, (v) => Math.round(v * 1000) + ' ms', { curve: 'log' }),
      knob('gain', 'Volume', -12, 12, 0, decibels),
    ],
    build(ctx) {
      const squeeze = ctx.createDynamicsCompressor();
      const level = gain(ctx);
      squeeze.knee.value = 10;
      squeeze.release.value = 0.18;
      squeeze.connect(level);
      return {
        input: squeeze,
        output: level,
        set(v, to) {
          const threshold = -6 - 30 * v.squeeze;
          const ratio = 1.5 + 6 * v.squeeze;
          to(squeeze.threshold, threshold);
          to(squeeze.ratio, ratio);
          to(squeeze.attack, v.speed);
          /* browsers turn the result up by themselves, more than sounds right next to the other tracks */
          const boost = -threshold * (1 - 1 / ratio) * 0.6;
          to(level.gain, 10 ** ((v.gain - boost * 0.55) / 20));
        },
      };
    },
  },
  distortion: {
    name: 'Distortion',
    does: 'Makes it rough and crunchy, like a loud guitar amp',
    knobs: [
      knob('drive', 'Drive', 0, 1, 0.4, percent),
      knob('tone', 'Tone', 800, 12000, 5000, hertz, { curve: 'log' }),
      mix(0.7),
    ],
    build(ctx) {
      const both = blend(ctx);
      const push = gain(ctx);
      const shape = ctx.createWaveShaper();
      const smooth = filter(ctx, 'lowpass', 5000, 0.5);
      const level = gain(ctx);
      const REACH = 50; // the curve covers sounds this loud after pushing
      shape.curve = curveOf((x) => Math.tanh(x * REACH), 8193);
      shape.oversample = '2x';
      both.input.connect(push).connect(shape).connect(smooth).connect(level).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          const drive = 1.5 * 24 ** v.drive;
          to(push.gain, drive / REACH);
          to(level.gain, 1.1 / drive ** 0.62);
          to(smooth.frequency, v.tone);
          both.set(v.mix, to);
        },
      };
    },
  },
  lofi: {
    name: 'Lo-fi',
    does: 'Like an old radio or game console',
    knobs: [knob('dirt', 'Dirt', 0, 1, 0.5, percent), mix(0.8)],
    build(ctx) {
      const both = blend(ctx);
      const thin = filter(ctx, 'highpass', 200);
      const steps = ctx.createWaveShaper();
      const dull = filter(ctx, 'lowpass', 4000);
      let made = null;
      both.input.connect(thin).connect(steps).connect(dull).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          const count = Math.round(2 ** (7 - 4.5 * v.dirt)); // how many levels of loudness are left
          if (count !== made) steps.curve = curveOf((x) => Math.round(x * count) / count, 4097);
          made = count;
          to(thin.frequency, 60 + 340 * v.dirt);
          to(dull.frequency, 9000 * 0.22 ** v.dirt);
          both.set(v.mix, to);
        },
      };
    },
  },
  filter: {
    name: 'Filter',
    does: 'Cuts away everything below or above a point',
    knobs: [
      knob('low', 'Cut lows', 20, 2000, 20, hertz, { curve: 'log' }),
      knob('high', 'Cut highs', 200, 18000, 18000, hertz, { curve: 'log' }),
      knob('edge', 'Edge', 0, 1, 0.1, percent),
    ],
    build(ctx) {
      const low = filter(ctx, 'highpass', 20);
      const high = filter(ctx, 'lowpass', 18000);
      low.connect(high);
      return {
        input: low,
        output: high,
        set(v, to) {
          to(low.frequency, v.low);
          to(high.frequency, v.high);
          to(low.Q, v.edge * 14);
          to(high.Q, v.edge * 14);
        },
      };
    },
  },
  chorus: {
    name: 'Chorus',
    does: 'Sounds like several playing at once, and wider',
    knobs: [
      knob('rate', 'Speed', 0.1, 5, 0.8, perSecond, { curve: 'log' }),
      knob('depth', 'Depth', 0, 1, 0.5, percent),
      mix(0.5),
    ],
    build(ctx) {
      const both = blend(ctx);
      const waves = [-0.8, 0.8].map((side, i) => {
        const late = ctx.createDelay(0.1);
        const pan = ctx.createStereoPanner();
        late.delayTime.value = 0.016 + 0.007 * i;
        pan.pan.value = side;
        both.input.connect(late).connect(pan).connect(both.wet);
        return wobble(ctx, 1, 0, late.delayTime);
      });
      return {
        ...both,
        set(v, to) {
          waves.forEach(({ wave, amount }, i) => {
            to(wave.frequency, v.rate * (1 + 0.17 * i));
            to(amount.gain, (0.005 * v.depth) / Math.max(1, v.rate));
          });
          both.set(v.mix, to);
        },
        stop: () => waves.forEach((w) => w.stop()),
      };
    },
  },
  phaser: {
    name: 'Phaser',
    does: 'A slow swoosh that moves through the sound',
    knobs: [
      knob('rate', 'Speed', 0.05, 4, 0.4, perSecond, { curve: 'log' }),
      knob('depth', 'Depth', 0, 1, 0.7, percent),
      mix(0.5),
    ],
    build(ctx) {
      const both = blend(ctx);
      const stages = [350, 700, 1400, 2800].map((hz) => filter(ctx, 'allpass', hz, 0.6));
      stages.reduce((from, to) => (from.connect(to), to), both.input).connect(both.wet);
      const sweep = wobble(ctx, 0.4, 0, ...stages.map((stage) => stage.detune));
      return {
        ...both,
        set(v, to) {
          to(sweep.wave.frequency, v.rate);
          to(sweep.amount.gain, 1500 * v.depth);
          both.set(v.mix, to);
        },
        stop: sweep.stop,
      };
    },
  },
  tremolo: {
    name: 'Tremolo',
    does: 'The volume goes up and down quickly',
    knobs: [knob('rate', 'Speed', 0.5, 16, 5, perSecond, { curve: 'log' }), knob('depth', 'Depth', 0, 1, 0.5, percent)],
    build(ctx) {
      const level = gain(ctx);
      const pulse = wobble(ctx, 5, 0, level.gain);
      return {
        input: level,
        output: level,
        set(v, to) {
          to(pulse.wave.frequency, v.rate);
          to(pulse.amount.gain, v.depth / 2);
          to(level.gain, 1 - v.depth / 2);
        },
        stop: pulse.stop,
      };
    },
  },
  delay: {
    name: 'Delay',
    does: 'Repeats the sound in time with the song',
    knobs: [
      knob('time', 'Time', 0, REPEATS.length - 1, 3, (v) => REPEATS[Math.round(v)][1], { step: 1 }),
      knob('repeats', 'Repeats', 0, 0.85, 0.4, percent),
      mix(0.25),
    ],
    build(ctx) {
      const both = blend(ctx);
      const late = ctx.createDelay(LONGEST_DELAY);
      const again = gain(ctx, 0);
      const soft = filter(ctx, 'lowpass', 4500);
      both.input.connect(late).connect(soft).connect(both.wet);
      soft.connect(again).connect(late);
      return {
        ...both,
        set(v, to, bpm) {
          to(late.delayTime, Math.min(LONGEST_DELAY, (REPEATS[Math.round(v.time)][0] * 60) / bpm));
          to(again.gain, v.repeats);
          both.set(v.mix, to);
        },
      };
    },
  },
  reverb: {
    name: 'Reverb',
    does: 'Puts it in a room, from small to huge',
    knobs: [
      knob('size', 'Size', 0.3, 6, 2, (v) => v.toFixed(1) + ' s'),
      knob('dull', 'Brightness', 1000, 12000, 6000, hertz, { curve: 'log' }),
      mix(0.25),
    ],
    build(ctx) {
      const both = blend(ctx);
      const room = ctx.createConvolver();
      const tone = filter(ctx, 'lowpass', 6000);
      let made = 0;
      both.input.connect(tone).connect(room).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          const size = Math.max(0.3, Math.round(v.size * 4) / 4);
          if (size !== made) room.buffer = roomSound(ctx, size);
          made = size;
          to(tone.frequency, v.dull);
          both.set(v.mix, to);
        },
      };
    },
  },
};

/* whole racks for one press, for people who don't want to turn knobs */
export const READY_RACKS = {
  warm: { name: 'Warm', fx: [['eq', { low: 3, mid: 0.5, high: -4 }], ['compressor', { squeeze: 0.3 }]] }, // prettier-ignore
  clear: { name: 'Clear and upfront', fx: [['filter', { low: 90 }], ['eq', { low: -2, mid: 1.5, high: 4 }], ['compressor', { squeeze: 0.45 }]] }, // prettier-ignore
  punchy: { name: 'Punchy', fx: [['compressor', { squeeze: 0.6, speed: 0.03 }], ['eq', { low: 4, mid: -2, high: 3 }]] }, // prettier-ignore
  hall: { name: 'Big hall', fx: [['reverb', { size: 4, mix: 0.35 }]] },
  dreamy: { name: 'Dreamy', fx: [['chorus', { rate: 0.5, depth: 0.7 }], ['delay', { time: 3, repeats: 0.45, mix: 0.25 }], ['reverb', { size: 5, mix: 0.4 }]] }, // prettier-ignore
  crunchy: { name: 'Crunchy', fx: [['distortion', { drive: 0.55, mix: 0.8 }], ['compressor', { squeeze: 0.4 }]] }, // prettier-ignore
  radio: { name: 'Old radio', fx: [['filter', { low: 400, high: 3200, edge: 0.15 }], ['lofi', { dirt: 0.45, mix: 0.7 }]] }, // prettier-ignore
  underwater: { name: 'Underwater', fx: [['filter', { high: 600, edge: 0.25 }], ['phaser', { rate: 0.2, depth: 0.8 }], ['reverb', { size: 3, mix: 0.3 }]] }, // prettier-ignore
};

/* ---- effects as they are saved ---- */

/* a new effect with its knobs where they start, or where values says */
export const createEffect = (type, values = {}) => ({
  type,
  ...Object.fromEntries(EFFECTS[type].knobs.map(({ k, start }) => [k, values[k] ?? start])),
});

export const readyRack = (id) => READY_RACKS[id].fx.map(([type, values]) => createEffect(type, values));

/* keeps only real effects with values a knob can have. For files made by someone else */
export function cleanEffects(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((fx) => fx && typeof fx.type === 'string' && Object.hasOwn(EFFECTS, fx.type))
    .slice(0, MOST_EFFECTS)
    .map((fx) => {
      const clean = createEffect(fx.type);
      for (const { k, low, high, step } of EFFECTS[fx.type].knobs) {
        if (!Number.isFinite(fx[k])) continue;
        const value = clamp(fx[k], low, high);
        clean[k] = step ? Math.round(value / step) * step : Math.round(value * 1e5) / 1e5;
      }
      if (fx.off === true) clean.off = true;
      return clean;
    });
}

/* how long the effects can still be heard after the last note, in seconds */
export function effectsTail(list = [], bpm = 120) {
  let tail = 0;
  for (const fx of list) {
    if (fx.off || !fx.mix) continue;
    if (fx.type === 'reverb') tail += fx.size;
    if (fx.type === 'delay') {
      const every = (REPEATS[Math.round(fx.time)][0] * 60) / bpm;
      tail += every * (1 + (fx.repeats > 0.02 ? Math.log(0.01) / Math.log(fx.repeats) : 0));
    }
  }
  return Math.min(12, tail);
}

/* ---- effects as they sound ---- */

/* a row of effects between input and output that follows the list it is given */
export function createRack(ctx) {
  const input = gain(ctx);
  const output = gain(ctx);
  let order = null; // the types that are connected now
  let built = [];

  function rebuild(list) {
    input.disconnect();
    for (const effect of built) {
      effect.output.disconnect();
      effect.stop?.();
    }
    built = list.map((fx) => EFFECTS[fx.type].build(ctx));
    let from = input;
    for (const effect of built) {
      from.connect(effect.input);
      from = effect.output;
    }
    from.connect(output);
  }

  return {
    input,
    output,
    set(list = [], bpm = 120) {
      const active = list.filter((fx) => !fx.off);
      const wanted = active.map((fx) => fx.type).join();
      const isNew = wanted !== order;
      if (isNew) rebuild(active);
      order = wanted;
      const to = (param, value) =>
        isNew ? (param.value = value) : param.setTargetAtTime(value, ctx.currentTime, 0.02);
      active.forEach((fx, i) => built[i].set(fx, to, bpm));
    },
    remove() {
      rebuild([]);
      output.disconnect();
    },
  };
}
