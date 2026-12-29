/* Listens to each track by itself, faster than real time, to find out how loud it really is. The volume sliders alone
   don't say, because some instruments are much louder than others. */
import { createRack } from '../audio/effects.js';
import { toneToCutoff, volumeToGain } from '../audio/mixer.js';
import { playDrum, playNote } from '../audio/synth.js';
import { isAudible, secondsPerBeat, state } from '../project/state.js';

const RATE = 44100;
const BEATS = 8;
const WINDOW = 0.05; // seconds

/* the eight beats where the track plays the most */
function busiestPart(notes) {
  const counts = new Map();
  for (const n of notes) {
    const k = Math.floor(n.s / BEATS);
    counts.set(k, (counts.get(k) ?? 0) + n.v);
  }
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0] * BEATS;
}

async function measure(track) {
  const beat = secondsPerBeat();
  const from = busiestPart(track.notes);
  const ctx = new OfflineAudioContext(1, Math.ceil(BEATS * beat * RATE), RATE);
  const input = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const rack = createRack(ctx);
  const ear = ctx.createBiquadFilter(); // ears hear low notes as quieter than they are
  input.gain.value = volumeToGain(track.vol);
  tone.frequency.value = toneToCutoff(track.tone);
  ear.type = 'highpass';
  ear.frequency.value = 150;
  rack.set(track.fx, state.project.bpm);
  input.connect(tone).connect(rack.input);
  rack.output.connect(ear).connect(ctx.destination);
  for (const n of track.notes) {
    if (n.s < from || n.s >= from + BEATS) continue;
    const at = (n.s - from) * beat;
    if (track.type === 'drums') playDrum(ctx, input, track.inst, n.p, at, n.v);
    else playNote(ctx, input, track.inst, n.p, at, n.l * beat, n.v);
  }
  const sound = (await ctx.startRendering()).getChannelData(0);
  const size = Math.round(WINDOW * RATE);
  const powers = [];
  for (let i = 0; i + size <= sound.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += sound[j] * sound[j];
    powers.push(sum / size);
  }
  /* the loudest third, so that rests and gaps don't count */
  const loud = powers.sort((a, b) => b - a).slice(0, Math.ceil(powers.length / 3));
  return 10 * Math.log10(loud.reduce((a, b) => a + b, 0) / loud.length + 1e-9);
}

/* a map from track id to loudness in decibels, for the tracks that can be heard */
export async function measureLevels() {
  const levels = new Map();
  for (const track of state.project.tracks)
    if (track.type !== 'audio' && track.notes.length && track.vol > 0 && isAudible(track))
      levels.set(track.id, await measure(track));
  return levels;
}
