/* More effects, written the same way as the ones in effects.js. */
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
  wobble,
} from './effect-parts.js';

const REACH = 50; // the curves cover sounds this loud after pushing

/* pushes the sound into a curve that bends it, then turns it back down */
function bender(ctx, shape) {
  const push = gain(ctx);
  const bend = ctx.createWaveShaper();
  const level = gain(ctx);
  bend.curve = curveOf((x) => shape(x * REACH), 8193);
  bend.oversample = '2x';
  push.connect(bend).connect(level);
  return {
    input: push,
    output: level,
    set(drive, loudness, to) {
      to(push.gain, drive / REACH);
      to(level.gain, loudness);
    },
  };
}

export const MORE_EFFECTS = {
  overdrive: {
    name: 'Overdrive',
    does: 'Soft and warm, like an amp that is turned up a little',
    knobs: [
      knob('drive', 'Drive', 0, 1, 0.4, percent),
      knob('tone', 'Tone', 800, 12000, 4500, hertz, { curve: 'log' }),
      mix(1),
    ],
    build(ctx) {
      const both = blend(ctx);
      /* the two halves of the wave bend differently, which sounds warmer. The filter takes out the shift that gives */
      const warm = bender(ctx, (x) => (x > 0 ? Math.tanh(x) : Math.tanh(x * 0.6) / 0.8));
      const steady = filter(ctx, 'highpass', 30);
      const smooth = filter(ctx, 'lowpass', 4500, 0.5);
      both.input.connect(warm.input);
      warm.output.connect(steady).connect(smooth).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          const drive = 1.2 * 9 ** v.drive;
          warm.set(drive, 1.25 / drive ** 0.72, to);
          to(smooth.frequency, v.tone);
          both.set(v.mix, to);
        },
      };
    },
  },
  fuzz: {
    name: 'Fuzz',
    does: 'Buzzing and wild, the roughest one',
    knobs: [
      knob('drive', 'Drive', 0, 1, 0.5, percent),
      knob('tone', 'Tone', 600, 9000, 3000, hertz, { curve: 'log' }),
      mix(0.8),
    ],
    build(ctx) {
      const both = blend(ctx);
      const thin = filter(ctx, 'highpass', 70);
      const buzz = bender(ctx, (x) => Math.max(-0.8, Math.min(1, x * 1.5)));
      const steady = filter(ctx, 'highpass', 40);
      const smooth = filter(ctx, 'lowpass', 3000, 0.6);
      both.input.connect(thin).connect(buzz.input);
      buzz.output.connect(steady).connect(smooth).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          const drive = 8 * 12 ** v.drive;
          buzz.set(drive, 0.5 / drive ** 0.3, to);
          to(smooth.frequency, v.tone);
          both.set(v.mix, to);
        },
      };
    },
  },
  amp: {
    name: 'Guitar amp',
    does: 'Plays it through an amp and its speaker',
    knobs: [
      knob('drive', 'Drive', 0, 1, 0.4, percent),
      knob('bass', 'Bass', -12, 12, 0, decibels),
      knob('treble', 'Treble', -12, 12, 0, decibels),
    ],
    build(ctx) {
      const tight = filter(ctx, 'highpass', 90);
      const tube = bender(ctx, Math.tanh);
      const bass = filter(ctx, 'lowshelf', 180);
      const treble = filter(ctx, 'highshelf', 2400);
      /* a speaker in a box: not much below 80 Hz or above 5 kHz, and a bump where it bites */
      const low = filter(ctx, 'highpass', 75);
      const bite = filter(ctx, 'peaking', 2300, 1);
      const high = filter(ctx, 'lowpass', 4800, 0.8);
      bite.gain.value = 5;
      tight.connect(tube.input);
      tube.output.connect(bass).connect(treble).connect(low).connect(bite).connect(high);
      return {
        input: tight,
        output: high,
        set(v, to) {
          const drive = 1.2 * 40 ** v.drive;
          tube.set(drive, 1.2 / drive ** 0.62, to);
          to(bass.gain, v.bass);
          to(treble.gain, v.treble);
        },
      };
    },
  },
  robot: {
    name: 'Robot',
    does: 'Metal and strange, like a robot talking',
    knobs: [knob('pitch', 'Pitch', 20, 800, 70, hertz, { curve: 'log' }), mix(0.6)],
    build(ctx) {
      const both = blend(ctx);
      const ring = gain(ctx, 0); // the wave turns the sound up and down so fast that it becomes a new sound
      const wave = wobble(ctx, 70, 1.3, ring.gain);
      both.input.connect(ring).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          to(wave.wave.frequency, v.pitch);
          both.set(v.mix, to);
        },
        stop: wave.stop,
      };
    },
  },
  pingpong: {
    name: 'Ping-pong',
    does: 'Echoes that jump from left to right',
    knobs: [
      knob('time', 'Time', 0, REPEATS.length - 1, 2, (v) => REPEATS[Math.round(v)][1], { step: 1 }),
      knob('repeats', 'Repeats', 0, 0.85, 0.45, percent),
      mix(0.3),
    ],
    build(ctx) {
      const both = blend(ctx);
      const middle = gain(ctx);
      middle.channelCount = 1;
      middle.channelCountMode = 'explicit';
      const soft = filter(ctx, 'lowpass', 5000);
      const again = gain(ctx, 0);
      const [left, right] = [-0.9, 0.9].map((side) => {
        const late = ctx.createDelay(LONGEST_DELAY);
        const pan = ctx.createStereoPanner();
        pan.pan.value = side;
        late.connect(pan).connect(both.wet);
        return late;
      });
      both.input.connect(middle).connect(soft).connect(left).connect(right).connect(again).connect(left);
      return {
        ...both,
        set(v, to, bpm) {
          const time = Math.min(LONGEST_DELAY, (REPEATS[Math.round(v.time)][0] * 60) / bpm);
          to(left.delayTime, time);
          to(right.delayTime, time);
          to(again.gain, v.repeats);
          both.set(v.mix, to);
        },
      };
    },
  },
  flanger: {
    name: 'Flanger',
    does: 'Like a jet plane flying through the sound',
    knobs: [
      knob('rate', 'Speed', 0.05, 5, 0.25, perSecond, { curve: 'log' }),
      knob('depth', 'Depth', 0, 1, 0.7, percent),
      mix(0.5),
    ],
    build(ctx) {
      const both = blend(ctx);
      const late = ctx.createDelay(0.05);
      const again = gain(ctx, 0.5);
      late.delayTime.value = 0.007;
      both.input.connect(late).connect(both.wet);
      late.connect(again).connect(late);
      const sweep = wobble(ctx, 0.25, 0, late.delayTime);
      return {
        ...both,
        set(v, to) {
          to(sweep.wave.frequency, v.rate);
          to(sweep.amount.gain, 0.0038 * v.depth);
          both.set(v.mix * 0.9, to);
        },
        stop: sweep.stop,
      };
    },
  },
  vibrato: {
    name: 'Vibrato',
    does: 'The pitch shakes, like a singer or an old tape',
    knobs: [
      knob('rate', 'Speed', 0.5, 10, 5.5, perSecond, { curve: 'log' }),
      knob('depth', 'Depth', 0, 1, 0.35, percent),
    ],
    build(ctx) {
      const late = ctx.createDelay(0.1);
      late.delayTime.value = 0.014;
      const shake = wobble(ctx, 5.5, 0, late.delayTime);
      return {
        input: late,
        output: late,
        set(v, to) {
          /* up to one semitone. Slow shaking needs a longer way to go for the same change of pitch */
          to(shake.wave.frequency, v.rate);
          to(shake.amount.gain, Math.min(0.012, (0.0595 * v.depth) / (2 * Math.PI * v.rate)));
        },
        stop: shake.stop,
      };
    },
  },
  wah: {
    name: 'Wah',
    does: 'Opens and closes, as if it says "wah"',
    knobs: [
      knob('rate', 'Speed', 0.2, 8, 2, perSecond, { curve: 'log' }),
      knob('depth', 'Depth', 0, 1, 0.7, percent),
      mix(0.8),
    ],
    build(ctx) {
      const both = blend(ctx);
      const mouth = filter(ctx, 'lowpass', 900, 9);
      const sweep = wobble(ctx, 2, 0, mouth.detune);
      both.input.connect(mouth).connect(both.wet);
      return {
        ...both,
        set(v, to) {
          to(sweep.wave.frequency, v.rate);
          to(sweep.amount.gain, 1900 * v.depth);
          both.set(v.mix, to);
        },
        stop: sweep.stop,
      };
    },
  },
  autopan: {
    name: 'Auto-pan',
    does: 'Moves from left to right and back by itself',
    knobs: [
      knob('rate', 'Speed', 0.05, 8, 0.5, perSecond, { curve: 'log' }),
      knob('depth', 'How far', 0, 1, 0.7, percent),
    ],
    build(ctx) {
      const pan = ctx.createStereoPanner();
      const sweep = wobble(ctx, 0.5, 0, pan.pan);
      return {
        input: pan,
        output: pan,
        set(v, to) {
          to(sweep.wave.frequency, v.rate);
          to(sweep.amount.gain, v.depth);
        },
        stop: sweep.stop,
      };
    },
  },
  wide: {
    name: 'Wide',
    does: 'Spreads it out to both sides',
    knobs: [
      knob('width', 'Width', 0, 1, 0.6, percent),
      knob('apart', 'Apart', 5, 35, 14, (v) => Math.round(v) + ' ms'),
    ],
    build(ctx) {
      const both = blend(ctx);
      const sides = [-1, 1].map((side) => {
        const late = ctx.createDelay(0.1);
        const pan = ctx.createStereoPanner();
        pan.pan.value = side;
        both.input.connect(late).connect(pan).connect(both.wet);
        return late;
      });
      return {
        ...both,
        set(v, to) {
          to(sides[0].delayTime, v.apart / 1000);
          to(sides[1].delayTime, (v.apart * 1.6) / 1000); // not the same, or it would be in the middle again
          both.set(v.width * 0.5, to);
        },
      };
    },
  },
  sparkle: {
    name: 'Sparkle',
    does: 'Adds shine on top, for dull sounds',
    knobs: [
      knob('amount', 'Amount', 0, 1, 0.4, percent),
      knob('from', 'Starts at', 1500, 8000, 3000, hertz, { curve: 'log' }),
    ],
    build(ctx) {
      const input = gain(ctx);
      const output = gain(ctx);
      const top = filter(ctx, 'highpass', 3000);
      const shine = bender(ctx, Math.tanh);
      const clean = filter(ctx, 'highpass', 3000);
      input.connect(output);
      input.connect(top).connect(shine.input);
      shine.output.connect(clean).connect(output);
      return {
        input,
        output,
        set(v, to) {
          shine.set(12, 0.35 * v.amount, to);
          to(top.frequency, v.from);
          to(clean.frequency, v.from * 1.3);
        },
      };
    },
  },
  limiter: {
    name: 'Limiter',
    does: 'Makes it louder but stops the loudest peaks',
    knobs: [knob('gain', 'Louder', 0, 18, 5, decibels)],
    build(ctx) {
      const push = gain(ctx);
      const stop = ctx.createDynamicsCompressor();
      const level = gain(ctx, 0.8); // takes back what browsers add by themselves
      stop.threshold.value = -4;
      stop.knee.value = 0;
      stop.ratio.value = 20;
      stop.attack.value = 0.002;
      stop.release.value = 0.12;
      push.connect(stop).connect(level);
      return { input: push, output: level, set: (v, to) => to(push.gain, 10 ** (v.gain / 20)) };
    },
  },
};
