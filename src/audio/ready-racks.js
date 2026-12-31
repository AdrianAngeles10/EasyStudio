/* Whole racks of effects for one press, for people who don't want to turn knobs. */
import { createEffect } from './effects.js';
import { INSTRUMENTS } from './instruments.js';

/* for every track, and for the whole song */
// prettier-ignore
const GENERAL = {
  warm: { name: 'Warm', fx: [['eq', { low: 3, mid: 0.5, high: -4 }], ['compressor', { squeeze: 0.3 }]] },
  clear: { name: 'Clear and upfront', fx: [['filter', { low: 90 }], ['eq', { low: -2, mid: 1.5, high: 4 }], ['compressor', { squeeze: 0.45 }]] },
  punchy: { name: 'Punchy', fx: [['compressor', { squeeze: 0.6, speed: 0.03 }], ['eq', { low: 4, mid: -2, high: 3 }]] },
  loud: { name: 'Louder', fx: [['compressor', { squeeze: 0.35, speed: 0.02 }], ['limiter', { gain: 6 }]] },
  hall: { name: 'Big hall', fx: [['reverb', { size: 4, mix: 0.35 }]] },
  dreamy: { name: 'Dreamy', fx: [['chorus', { rate: 0.5, depth: 0.7 }], ['delay', { time: 3, repeats: 0.45, mix: 0.25 }], ['reverb', { size: 5, mix: 0.4 }]] },
  crunchy: { name: 'Crunchy', fx: [['distortion', { drive: 0.55, mix: 0.8 }], ['compressor', { squeeze: 0.4 }]] },
  radio: { name: 'Old radio', fx: [['filter', { low: 400, high: 3200, edge: 0.15 }], ['lofi', { dirt: 0.45, mix: 0.7 }]] },
  underwater: { name: 'Underwater', fx: [['filter', { high: 600, edge: 0.25 }], ['phaser', { rate: 0.2, depth: 0.8 }], ['reverb', { size: 3, mix: 0.3 }]] },
};

/* for one kind of instrument */
// prettier-ignore
const BY_KIND = {
  guitar: {
    guitarClean: { name: 'Clean and shiny', fx: [['compressor', { squeeze: 0.4 }], ['chorus', { rate: 0.7, depth: 0.4, mix: 0.35 }], ['reverb', { size: 1.8, mix: 0.2 }]] },
    guitarBlues: { name: 'Blues amp', fx: [['overdrive', { drive: 0.45, mix: 0.7 }], ['amp', { drive: 0.05, bass: 1 }], ['reverb', { size: 1.2, mix: 0.18 }]] },
    guitarRock: { name: 'Rock amp', fx: [['amp', { drive: 0.6, bass: 2, treble: 1 }], ['reverb', { size: 1.4, mix: 0.12 }]] },
    guitarMetal: { name: 'Heavy metal', fx: [['compressor', { squeeze: 0.5 }], ['amp', { drive: 0.95, bass: 6, treble: 4 }]] },
    guitarFuzz: { name: 'Fuzz', fx: [['fuzz', { drive: 0.6, tone: 2800, mix: 0.9 }], ['reverb', { size: 1.2, mix: 0.12 }]] },
    guitarSurf: { name: 'Surf', fx: [['tremolo', { rate: 6, depth: 0.45 }], ['reverb', { size: 3, dull: 9000, mix: 0.4 }]] },
    guitarFunk: { name: 'Funky wah', fx: [['compressor', { squeeze: 0.5 }], ['wah', { rate: 3.5, depth: 0.7, mix: 0.8 }]] },
  },
  bass: {
    bassRound: { name: 'Deep and round', fx: [['eq', { low: 5, mid: -1, high: -5 }], ['compressor', { squeeze: 0.5 }]] },
    bassPunch: { name: 'Punchy', fx: [['compressor', { squeeze: 0.65, speed: 0.03 }], ['eq', { low: 3, mid: 2, high: 1 }]] },
    bassGrowl: { name: 'Growl', fx: [['overdrive', { drive: 0.65, tone: 2500, mix: 0.6 }], ['compressor', { squeeze: 0.5 }]] },
    bassFuzz: { name: 'Fuzzy', fx: [['fuzz', { drive: 0.4, tone: 1800, mix: 0.45 }], ['compressor', { squeeze: 0.5 }]] },
    bassWah: { name: 'Funky wah', fx: [['wah', { rate: 2, depth: 0.6, mix: 0.6 }], ['compressor', { squeeze: 0.5 }]] },
  },
  drums: {
    drumPunch: { name: 'Punchy', fx: [['compressor', { squeeze: 0.6, speed: 0.03 }], ['eq', { low: 4, mid: -3, high: 3 }]] },
    drumRoom: { name: 'Big room', fx: [['compressor', { squeeze: 0.5, speed: 0.02 }], ['reverb', { size: 1.4, mix: 0.25 }]] },
    drumSmash: { name: 'Smashed', fx: [['distortion', { drive: 0.45, tone: 8000, mix: 0.45 }], ['compressor', { squeeze: 0.9 }], ['limiter', { gain: 9 }]] },
    drumLofi: { name: 'Dusty', fx: [['lofi', { dirt: 0.45, mix: 0.6 }], ['filter', { high: 7000 }]] },
    drumTape: { name: 'Swirling', fx: [['flanger', { rate: 0.15, depth: 0.8, mix: 0.4 }]] },
    drumDub: { name: 'Dub echo', fx: [['delay', { time: 3, repeats: 0.55, mix: 0.25 }], ['reverb', { size: 2, mix: 0.2 }]] },
  },
  keys: {
    keysRoom: { name: 'Concert room', fx: [['eq', { low: 1, high: 1.5 }], ['reverb', { size: 2.6, mix: 0.28 }]] },
    keysLofi: { name: 'Lo-fi', fx: [['lofi', { dirt: 0.25, mix: 0.6 }], ['vibrato', { rate: 0.8, depth: 0.12 }], ['filter', { high: 5000 }]] },
    keysSwirl: { name: 'Swirling', fx: [['phaser', { rate: 0.35, depth: 0.7 }], ['chorus', { rate: 0.8, mix: 0.3 }]] },
    keysPan: { name: 'Side to side', fx: [['autopan', { rate: 3, depth: 0.7 }], ['reverb', { size: 1.5, mix: 0.18 }]] },
    keysAmp: { name: 'Dirty amp', fx: [['overdrive', { drive: 0.55 }], ['tremolo', { rate: 5, depth: 0.3 }], ['reverb', { size: 1.2, mix: 0.15 }]] },
  },
  voice: {
    voiceStudio: { name: 'Studio', fx: [['filter', { low: 100 }], ['compressor', { squeeze: 0.5 }], ['eq', { low: -2, mid: 1, high: 3 }], ['reverb', { size: 1.5, mix: 0.15 }]] },
    voiceDouble: { name: 'Doubled', fx: [['compressor', { squeeze: 0.4 }], ['wide', { width: 0.7, apart: 18 }]] },
    voiceEcho: { name: 'Stage echo', fx: [['compressor', { squeeze: 0.4 }], ['pingpong', { time: 4, repeats: 0.35, mix: 0.2 }], ['reverb', { size: 3, mix: 0.25 }]] },
    voicePhone: { name: 'Telephone', fx: [['filter', { low: 500, high: 3000, edge: 0.2 }], ['overdrive', { drive: 0.45, mix: 0.7 }]] },
    voiceRobot: { name: 'Robot', fx: [['robot', { pitch: 60, mix: 0.65 }], ['chorus', { rate: 0.4, mix: 0.4 }]] },
  },
  acoustic: {
    softHall: { name: 'Concert hall', fx: [['reverb', { size: 3.5, mix: 0.33 }]] },
    softClose: { name: 'Close and warm', fx: [['eq', { low: 2.5, mid: 1, high: -3 }], ['compressor', { squeeze: 0.35 }], ['reverb', { size: 1, mix: 0.12 }]] },
    softWide: { name: 'Bigger group', fx: [['chorus', { rate: 0.4, depth: 0.6, mix: 0.3 }], ['wide', { width: 0.5 }], ['reverb', { size: 2.5, mix: 0.22 }]] },
    softBright: { name: 'Bright', fx: [['sparkle', { amount: 0.4 }], ['eq', { high: 3 }], ['reverb', { size: 1.8, mix: 0.18 }]] },
    softEcho: { name: 'Mountain echo', fx: [['pingpong', { time: 5, repeats: 0.4, mix: 0.25 }], ['reverb', { size: 4, mix: 0.25 }]] },
  },
  synth: {
    synthWide: { name: 'Huge and wide', fx: [['chorus', { rate: 0.6, depth: 0.5, mix: 0.25 }], ['wide', { width: 0.7 }], ['reverb', { size: 2, mix: 0.18 }]] },
    synthBounce: { name: 'Bouncing echo', fx: [['pingpong', { time: 3, repeats: 0.5, mix: 0.3 }]] },
    synthSpace: { name: 'Outer space', fx: [['phaser', { rate: 0.15, depth: 0.9 }], ['pingpong', { time: 4, repeats: 0.5, mix: 0.25 }], ['reverb', { size: 6, mix: 0.4 }]] },
    synthDirty: { name: 'Dirty', fx: [['distortion', { drive: 0.5, tone: 6000, mix: 0.7 }], ['limiter', { gain: 2 }]] },
    synthJet: { name: 'Jet plane', fx: [['flanger', { rate: 0.12, depth: 0.9, mix: 0.6 }]] },
    synthGame: { name: 'Old console', fx: [['lofi', { dirt: 0.65, mix: 0.8 }]] },
  },
};

export const READY_RACKS = Object.assign({ ...GENERAL }, ...Object.values(BY_KIND));

export const readyRack = (id) => READY_RACKS[id].fx.map(([type, values]) => createEffect(type, values));

/* what the instruments of a group are treated as. The first that fits counts. Guitars share a group with harps and such,
   so those go by their own name */
const KINDS = [
  [/bass$/i, 'bass'],
  [/keys/i, 'keys'],
  [/singers|voices/i, 'voice'],
  [/chip|synth|pads/i, 'synth'],
];
const WORDS = {
  guitar: 'a guitar',
  bass: 'a bass',
  drums: 'drums',
  keys: 'keys',
  voice: 'a voice',
  acoustic: 'this instrument',
  synth: 'a synth',
};

/* the ready-made racks that suit a track, or the whole song when there is no track. source is where its sound came from */
export function racksFor(track, source) {
  const ids = (racks) => Object.entries(racks).map(([id, { name }]) => ({ id, name }));
  const kind = kindOf(track, source);
  if (!kind)
    return {
      suits: track ? 'a recording' : 'the whole song',
      racks: ids(GENERAL).filter(({ id }) => /^(warm|clear|punchy|loud|hall)$/.test(id)),
    };
  return { suits: WORDS[kind], racks: ids(BY_KIND[kind]) };
}

function kindOf(track, source) {
  if (!track) return null;
  if (track.type === 'drums' || track.part === 'drums') return 'drums';
  if (track.type === 'audio') return source?.kind === 'voice' ? 'voice' : null;
  const { g: group = '', name = '' } = INSTRUMENTS[track.inst] ?? {};
  if (/guitar/i.test(name) && !/bass/i.test(name)) return 'guitar';
  return KINDS.find(([words]) => words.test(group))?.[1] ?? 'acoustic';
}

export const generalRacks = () => Object.entries(GENERAL).map(([id, { name }]) => ({ id, name }));
