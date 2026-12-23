/* Runs every listening step on a recording, in order. This is the slow part; the result can be reused. */
import { toMono } from '../audio/buffers.js';
import { MODEL_RATE } from './constants.js';
import { detectPitches } from './pitch-model.js';
import { separateDrums } from './separation.js';
import { bandLevels, semitoneLevels } from './spectrum.js';
import { measurePulse } from './tempo.js';
import { analyseRecording } from './transcribe.js';
import { loadTrees } from './trees.js';

const FULL_RATE = 44100;
/* fft size, hop, median lengths across time and pitch, and how hard drums are pushed out of the music */
const FOR_NOTES = [2048, 512, 4, 12, 16];
const FOR_DRUMS = [2048, 512, 8, 12, 2];

export class Cancelled extends Error {}

/* the steps return null when they were asked to stop */
const orCancel = (result) => {
  if (!result) throw new Cancelled();
  return result;
};

const percent = (p) => Math.round(p * 100) + '%';

/* tell(message, 0..1) reports progress; stopped() is asked now and then whether to give up */
export async function analyseSound(buffer, hum, tell, stopped) {
  /* passes a step's own 0..1 on as a slice of the whole bar */
  const slice = (message, from, size) => (p) =>
    tell(typeof message === 'function' ? message(p) : message, from + p * size);

  const full = await toMono(buffer, FULL_RATE);
  const half = await toMono(buffer, MODEL_RATE);
  if (!hum) await loadTrees();
  tell('Listening to the beat…', 0.04);
  const pulse = orCancel(await measurePulse(full, FULL_RATE, slice('Listening to the beat…', 0.04, 0.06), stopped));

  if (hum) {
    const progress = slice((p) => 'Picking out the notes… ' + percent(p), 0.1, 0.85);
    return { hum, pulse, heard: orCancel(await detectPitches(half, progress, stopped)) };
  }

  const splitting = 'Pulling the drums and music apart…';
  const forNotes = orCancel(await separateDrums(half, MODEL_RATE, ...FOR_NOTES, slice(splitting, 0.1, 0.05), stopped));
  const forDrums = orCancel(await separateDrums(full, FULL_RATE, ...FOR_DRUMS, slice(splitting, 0.15, 0.1), stopped));
  const mixBands = orCancel(await bandLevels(full, FULL_RATE, stopped));
  const drumBands = orCancel(await bandLevels(forDrums.hits, FULL_RATE, stopped));
  const mixSemitones = orCancel(await semitoneLevels(half, stopped));
  const tuneSemitones = orCancel(await semitoneLevels(forNotes.tune, stopped));
  /* the drums blur note starts and the separation loses some, so listen to both versions */
  const inMix = slice((p) => 'Listening to the whole song… ' + percent(p), 0.25, 0.33);
  const inTune = slice((p) => 'Listening without the drums… ' + percent(p), 0.58, 0.33);
  const raw = orCancel(await detectPitches(half, inMix, stopped));
  const tune = orCancel(await detectPitches(forNotes.tune, inTune, stopped));
  tell('Deciding what is really there…', 0.93);
  const candidates = await analyseRecording({ raw, tune, mixSemitones, tuneSemitones, drumBands, mixBands, pulse });
  return { hum, pulse, candidates };
}
