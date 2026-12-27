/* Plays the acoustic instruments. No two notes come out quite the same, and a section really is several players. */
import { randomFrom, renderNatural } from './natural-sound.js';

const MOST_KEPT = 220;
const kept = new Map();
let count = 0;

function noteBuffer(ctx, id, recipe, p) {
  const key = id + p;
  let note = kept.get(key);
  if (!note) {
    const made = renderNatural(recipe, 440 * 2 ** ((p - 69) / 12), p);
    const buffer = ctx.createBuffer(1, made.data.length, made.rate);
    buffer.getChannelData(0).set(made.data);
    note = { buffer, speed: made.speed, loop: made.loop };
    if (kept.size >= MOST_KEPT) kept.delete(kept.keys().next().value);
  } else kept.delete(key);
  kept.set(key, note); // the newest are at the end, so the least used go first
  return note;
}

/* gets a note ready before it's needed. Returns true if there was work to do */
export function prepareNatural(ctx, id, I, p) {
  if (!I?.real || kept.has(id + p)) return false;
  noteBuffer(ctx, id, I.real, p);
  return true;
}

export function playNatural(ctx, out, id, I, p, t, dur, v) {
  const note = noteBuffer(ctx, id, I.real, p),
    random = randomFrom(++count * 131 + p),
    vary = (amount) => (random() * 2 - 1) * amount,
    players = I.players ?? 1,
    level = v * I.lv * (1 + vary(0.05)),
    end = t + Math.max(dur, I.a + 0.01, I.ring ?? 0),
    stop = end + I.r * 1.6 + 0.02,
    g = ctx.createGain(),
    touch = ctx.createBiquadFilter(),
    parts = [],
    nodes = [g, touch];
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + I.a);
  g.gain.setTargetAtTime(0, end, I.r / 4);
  /* playing harder is brighter, not only louder */
  touch.type = 'lowpass';
  touch.Q.value = 0.4;
  touch.frequency.value = Math.min(15000, 900 + 15000 * v ** 1.4);
  touch.connect(g).connect(out);
  for (let i = 0; i < players; i++) {
    const s = ctx.createBufferSource(),
      share = ctx.createGain(),
      late = players > 1 ? random() * (I.loose ?? 0.03) : 0,
      side = players > 1 ? (i / (players - 1)) * 2 - 1 : 0;
    s.buffer = note.buffer;
    s.playbackRate.value = note.speed;
    s.detune.value = vary(2.5) + side * (I.spread ?? 7) + (players > 1 ? vary(3) : 0);
    share.gain.value = 1 / Math.sqrt(players);
    s.connect(share);
    if (players > 1) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = (i % 2 ? 1 : -1) * (0.15 + (0.5 * i) / players);
      share.connect(pan).connect(touch);
      nodes.push(pan);
    } else share.connect(touch);
    nodes.push(share);
    if (note.loop) {
      s.loop = true;
      [s.loopStart, s.loopEnd] = note.loop;
    }
    if (I.scoop) {
      const from = ctx.createConstantSource();
      from.offset.setValueAtTime(I.scoop[0] * 100, t);
      from.offset.setTargetAtTime(0, t, I.scoop[1] / 2);
      from.connect(s.detune);
      from.start(t);
      parts.push(from);
    }
    if (I.vib && dur > 0.3) {
      /* a hand or a breath that wavers: the pitch moves, and the loudness with it */
      const [rate, cents, wait] = I.vib,
        l = ctx.createOscillator(),
        pitch = ctx.createGain(),
        swell = ctx.createGain(),
        begin = t + wait * (0.8 + random() * 0.5);
      l.frequency.value = rate * (1 + vary(players > 1 ? 0.14 : 0.06));
      for (const [param, depth] of [
        [pitch.gain, cents],
        [swell.gain, (0.004 * cents) / Math.sqrt(players)],
      ]) {
        param.setValueAtTime(0, t);
        param.setValueAtTime(0, begin);
        param.linearRampToValueAtTime(depth, begin + 0.35);
      }
      l.connect(pitch).connect(s.detune);
      l.connect(swell).connect(share.gain);
      l.start(t);
      parts.push(l);
    }
    const inside = players > 1 && note.loop ? note.loop[0] + random() * (note.loop[1] - note.loop[0]) * 0.99 : 0;
    s.start(t + late, inside);
    parts.push(s);
  }
  parts.forEach((x) => x.stop(stop));
  parts.at(-1).onended = () => nodes.forEach((x) => x.disconnect());
  return {
    stop(at) {
      g.gain.cancelScheduledValues(at);
      g.gain.setTargetAtTime(0, at, 0.008);
      parts.forEach((x) => {
        try {
          x.stop(at + 0.06);
        } catch {}
      });
    },
  };
}
