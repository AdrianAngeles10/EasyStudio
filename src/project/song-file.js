/* A song as one text file, for giving to someone else. The top is for people to read, the rest is for the app.

   Nothing gets into a file unless it is on the list in cleanSong(), so ids, times, names of opened files and anything
   added to projects later stay on this computer. Opening goes through the same list, because a file from someone else
   could contain anything. */
import { DRUM_KITS, DRUM_NAMES } from '../audio/drum-kits.js';
import { EFFECTS, cleanEffects } from '../audio/effects.js';
import { INSTRUMENTS } from '../audio/instruments.js';
import { keyName } from '../music/theory.js';
import { TRACK_COLORS, clamp, formatTime } from '../util.js';
import { SECTION_NAMES } from './sections.js';

const FIRST_LINE = 'ggeasy studios song';
const DATA_LINE = '===== For the app. Please leave everything below this line as it is. =====';
const VERSION = 1;
const LONGEST_SONG = 40000; // beats
const MOST = { tracks: 200, items: 100000, sources: 50, sections: 500 };
const SPARE = 0.05; // seconds of sound kept around every clip, so that cuts don't click

/* a problem that can be told to the person as it is */
export class SongFileError extends Error {}

/* ---- the list of what a song may contain ---- */

const number = (value, low, high, otherwise) =>
  typeof value === 'number' && isFinite(value) ? clamp(Math.round(value * 1e5) / 1e5, low, high) : otherwise;

/* no line breaks or invisible characters, which could hide something or make the readable part lie */
const text = (value, otherwise, longest = 60) =>
  (typeof value === 'string' ? value : '')
    .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim()
    .slice(0, longest) || otherwise;

const list = (value, most) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > most) throw new SongFileError('This song file is damaged.');
  return value.filter((item) => item && typeof item === 'object');
};
const has = (object, key) => typeof key === 'string' && Object.hasOwn(object, key);
const isRole = (role) => typeof role === 'string' && /^[a-z0-9]{1,12}$/.test(role);

function cleanNote(note, isDrums) {
  const clean = {
    s: number(note.s, 0, LONGEST_SONG, 0),
    l: number(note.l, 0.01, LONGEST_SONG, 0.25),
    p: Math.round(isDrums ? number(note.p, 0, DRUM_NAMES.length - 1, 0) : number(note.p, 0, 127, 60)),
    v: number(note.v, 0, 1, 0.8),
  };
  if (typeof note.c === 'number') clean.c = number(note.c, 0, 1, 1);
  if (note.u) clean.u = 1;
  return clean;
}

const cleanClip = (clip) => ({
  s: number(clip.s, 0, LONGEST_SONG, 0),
  o: number(clip.o, 0, LONGEST_SONG, 0),
  l: number(clip.l, 0.001, LONGEST_SONG, 1),
  g: number(clip.g, 0, 2, 1),
  m: clip.m === true,
});

function cleanTrack(track, at) {
  const type = ['synth', 'drums', 'audio'].includes(track.type) ? track.type : 'synth';
  const isDrums = type === 'drums';
  const clean = {
    name: text(track.name, 'Track ' + (at + 1), 40),
    type,
    inst: null,
    color: /^#[0-9a-f]{6}$/i.test(track.color) ? track.color : TRACK_COLORS[at % TRACK_COLORS.length],
    vol: number(track.vol, 0, 1, 0.7),
    tone: number(track.tone, 0, 1, 1),
    echo: number(track.echo, 0, 1, 0),
    space: number(track.space, 0, 1, 0.1),
    pan: number(track.pan, -1, 1, 0),
    fx: cleanEffects(track.fx),
    mute: track.mute === true,
    solo: track.solo === true,
    notes: [],
    clips: [],
  };
  if (type === 'audio') {
    clean.clips = list(track.clips, MOST.items).map(cleanClip);
    if (['drums', 'music'].includes(track.part)) clean.part = track.part;
  } else {
    clean.inst = has(isDrums ? DRUM_KITS : INSTRUMENTS, track.inst) ? track.inst : isDrums ? 'punch' : 'piano';
    clean.notes = list(track.notes, MOST.items).map((note) => cleanNote(note, isDrums));
  }
  if (isRole(track.role)) clean.role = track.role;
  if (track.idea === true) clean.idea = true;
  return clean;
}

function cleanSource(source, bpm) {
  const clean = {
    bpm: number(source.bpm, 1, 2000, bpm),
    shift: Math.round(number(source.shift, -48, 48, 0)),
    start: number(source.start, 0, LONGEST_SONG, 0),
  };
  if (Array.isArray(source.parts)) clean.parts = source.parts.filter(isRole).slice(0, 20);
  if (['file', 'voice'].includes(source.kind))
    Object.assign(clean, {
      kind: source.kind,
      keepsSpeed: source.keepsSpeed === true,
      nudge: number(source.nudge, -300, 300, 0),
    });
  return clean;
}

/**
 * A new song with only what is allowed in one. Everything gets a new id, counted from 1.
 * @param keeps  says whether a source's sound comes along; tracks that play a sound that doesn't are left out
 * @returns { song, sourceIds }, where sourceIds[i] is the old id of song.sources[i]
 */
export function cleanSong(raw, keeps = () => true) {
  if (!raw || typeof raw !== 'object') throw new SongFileError('This song file is damaged.');
  let id = 0;
  const bpm = number(raw.bpm, 1, 1000, 120);
  const rawTracks = list(raw.tracks, MOST.tracks).filter((track) => track.type !== 'audio' || keeps(track.source));
  if (!rawTracks.length) throw new SongFileError('There is nothing in this song yet.');
  const sources = list(raw.sources, MOST.sources).filter((s) => rawTracks.some((track) => track.source === s.id));
  const sourceIds = sources.map((source) => source.id);
  const tracks = rawTracks.map((track, i) => {
    const clean = { id: ++id, ...cleanTrack(track, i) };
    for (const key of ['notes', 'clips']) clean[key] = clean[key].map((item) => ({ i: ++id, ...item }));
    const at = sourceIds.indexOf(track.source);
    if (at >= 0) clean.source = at + 1;
    else if (clean.type === 'audio') throw new SongFileError('This song file is damaged.');
    return clean;
  });
  const { loop, key } = raw;
  const song = {
    name: text(raw.name, 'My song'),
    bpm,
    bpb: Math.round(number(raw.bpb, 1, 16, 4)),
    key:
      Number.isInteger(key?.root) && key.root >= 0 && key.root < 12
        ? { root: key.root, minor: key.minor === true }
        : null,
    loop: {
      on: loop?.on === true,
      a: number(loop?.a, 0, LONGEST_SONG, 0),
      b: number(loop?.b, 0, LONGEST_SONG, 16),
    },
    /* a file's name can say more than the person wants to share, so songs in it are only numbered */
    sources: sources.map((source, i) => ({ id: i + 1, name: `Song ${i + 1}`, ...cleanSource(source, bpm) })),
    tracks,
  };
  for (const source of song.sources)
    if (source.kind) source.name = tracks.find((track) => track.source === source.id).name;
  const sections = list(raw.sections, MOST.sections);
  if (sections.length)
    song.sections = sections.map((section) => ({
      id: ++id,
      name: SECTION_NAMES.includes(section.name) ? section.name : 'Verse',
      l: number(section.l, 0.25, LONGEST_SONG, 16),
    }));
  if (raw.main && typeof raw.main === 'object')
    song.main = { vol: number(raw.main.vol, 0, 1, 0.7), fx: cleanEffects(raw.main.fx) };
  if (raw.rearranged === true) song.rearranged = true;
  return { song, sourceIds };
}

/* ---- sounds ---- */

/* the parts of a recording that can be heard in the song, in seconds: [[from, to], ...] */
export function heardParts(song, source) {
  const seconds = 60 / source.bpm;
  const spans = song.tracks
    .filter((track) => track.source === source.id)
    .flatMap((track) => track.clips.map((c) => [Math.max(0, c.o * seconds - SPARE), (c.o + c.l) * seconds + SPARE]))
    .sort((a, b) => a[0] - b[0]);
  const parts = [];
  for (const [from, to] of spans) {
    const last = parts.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else parts.push([from, to]);
  }
  return parts;
}

/**
 * Takes everything out of a recording that was cut away in the song: the ends go, and gaps in the middle become silent.
 * Changes the song's clips to fit the shorter recording.
 * @returns one Float32Array per channel
 */
export function trimSound(song, source, channels, rate) {
  const parts = heardParts(song, source);
  if (!parts.length) return channels.map(() => new Float32Array(1));
  const length = channels[0].length;
  const at = (seconds) => clamp(Math.round(seconds * rate), 0, length);
  const first = Math.min(at(parts[0][0]), length - 1);
  const last = Math.max(first + 1, at(parts.at(-1)[1]));
  const kept = channels.map((channel) => {
    const out = new Float32Array(last - first);
    for (const [from, to] of parts) out.set(channel.subarray(at(from), Math.max(at(from), at(to))), at(from) - first);
    return out;
  });
  const cut = ((first / rate) * source.bpm) / 60;
  for (const track of song.tracks)
    if (track.source === source.id) for (const clip of track.clips) clip.o = Math.max(0, clip.o - cut);
  if (cut && !source.kind) song.rearranged = true; // its notes can't be found again from only a part
  const [left, right] = kept;
  return right && right.every((x, i) => x === left[i]) ? [left] : kept;
}

/* ---- writing and reading ---- */

const lengthOf = (song) =>
  Math.max(0, ...song.tracks.flatMap((track) => [...track.notes, ...track.clips].map((item) => item.s + item.l)));

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/* what is in the file, in words: one line each */
export function describeSong(song) {
  const effects = (fx) => fx.map(({ type }) => ', ' + EFFECTS[type].name).join('');
  const about = (track) => {
    if (track.type === 'audio') return 'recorded sound' + effects(track.fx);
    const sound = (track.type === 'drums' ? DRUM_KITS : INSTRUMENTS)[track.inst].name;
    return `${sound}, ${count(track.notes.length, track.type === 'drums' ? 'hit' : 'note')}${effects(track.fx)}`;
  };
  return [
    'Song name: ' + song.name,
    `Speed: ${song.bpm} BPM`,
    'Key: ' + (song.key ? keyName(song.key) : 'not set'),
    'Length: ' + formatTime((lengthOf(song) * 60) / song.bpm),
    ...song.tracks.map((track, i) => `Track ${i + 1}: ${track.name} (${about(track)})`),
  ];
}

/* sounds: { [source id]: the WAV file as base64 } */
export const writeSongFile = (song, sounds = {}) =>
  [
    FIRST_LINE,
    '',
    'To open it: go to ggeasy studios, press "Import", then "Open a song file", and choose this file.',
    '',
    ...describeSong(song),
    '',
    DATA_LINE,
    JSON.stringify({ version: VERSION, song, sounds }),
    '',
  ].join('\r\n');

export const isSongFile = (file) => /\.txt$/i.test(file.name) || file.type === 'text/plain';

/* returns { song, sounds }, or throws a SongFileError that says what is wrong */
export function readSongFile(content) {
  const at = content.indexOf(DATA_LINE);
  if (!content.replace(/^\uFEFF/, '').startsWith(FIRST_LINE) || at < 0)
    throw new SongFileError("This text file isn't a ggeasy studios song.");
  let data;
  try {
    data = JSON.parse(content.slice(at + DATA_LINE.length));
  } catch {
    throw new SongFileError('This song file is damaged. Ask for it again.');
  }
  if (data?.version > VERSION)
    throw new SongFileError('This song was made with a newer ggeasy studios. Reload the page and try again.');
  const sound = (id) => (has(data.sounds ?? {}, String(id)) ? data.sounds[id] : null);
  const isSound = (id) => typeof sound(id) === 'string' && /^[A-Za-z0-9+/]+=*$/.test(sound(id));
  const { song, sourceIds } = cleanSong(data?.song, isSound);
  const sounds = {};
  song.sources.forEach((source, i) => {
    if (isSound(sourceIds[i])) sounds[source.id] = sound(sourceIds[i]);
  });
  return { song, sounds };
}
