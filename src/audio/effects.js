/* The effects for the rack in the mixer. Each one is a recipe: its knobs, and how to build it from Web Audio nodes.
   A track keeps its effects as a list, in the order the sound goes through them:
     track.fx = [{ type: 'reverb', size: 2.5, mix: 0.3, off: true }, ...]   (off only when it is switched off) */
import { clamp } from '../util.js';
import {
  LONGEST_DELAY,
  REPEATS,
  blend,
  curveOf,
  decibels,
  filter,
  gain,
  hertz,
  knob,
  mix,
  perSecond,
  percent,
  roomSound,
  wobble,
} from './effect-parts.js';
import { MORE_EFFECTS } from './more-effects.js';

export const MOST_EFFECTS = 8;

/* ---- the effects ---- */

/* build(ctx) returns { input, output, set(values, to, bpm), stop() }. to(param, value) moves a knob without a click */
const FIRST_EFFECTS = {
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

export const EFFECTS = { ...FIRST_EFFECTS, ...MORE_EFFECTS };

/* the order in the list of effects to add */
export const EFFECT_KINDS = {
  'Rough and loud': ['overdrive', 'distortion', 'fuzz', 'amp', 'lofi', 'robot'],
  'Space and echo': ['reverb', 'delay', 'pingpong'],
  'Movement and width': ['chorus', 'flanger', 'phaser', 'tremolo', 'vibrato', 'wah', 'autopan', 'wide'],
  'Tone and loudness': ['eq', 'filter', 'sparkle', 'compressor', 'limiter'],
};

/* ---- effects as they are saved ---- */

/* a new effect with its knobs where they start, or where values says */
export const createEffect = (type, values = {}) => ({
  type,
  ...Object.fromEntries(EFFECTS[type].knobs.map(({ k, start }) => [k, values[k] ?? start])),
});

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
    if (fx.type === 'delay' || fx.type === 'pingpong') {
      const sides = fx.type === 'pingpong' ? 2 : 1;
      const every = (sides * REPEATS[Math.round(fx.time)][0] * 60) / bpm;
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
