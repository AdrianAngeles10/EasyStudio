/* Joins a song that was just opened to the project that is already open. */
import { keysApart } from '../music/theory.js';
import { nextColor, songEnd, state } from './state.js';

/* stretches or squeezes the grid: the same sound, written with k times as many beats */
export function rescaleTracks(tracks, k) {
  for (const track of tracks) {
    for (const n of track.notes) {
      n.s *= k;
      if (track.type !== 'drums') n.l *= k;
    }
    for (const c of track.clips) {
      c.s *= k;
      c.o *= k;
      c.l *= k;
    }
  }
}

export function moveTracks(tracks, beats) {
  for (const track of tracks) for (const item of [...track.notes, ...track.clips]) item.s += beats;
}

/* moves a melody or chord up or down, but never off the piano */
function transpose(tracks, keys) {
  for (const track of tracks)
    if (track.type === 'synth')
      for (const n of track.notes) {
        n.p += keys;
        if (n.p > 108) n.p -= 12;
        if (n.p < 21) n.p += 12;
      }
}

/* half and double speed are the same groove, so use whichever is closest to the project's tempo */
export const closestSpeed = (bpm, target) =>
  [1, 0.5, 2].reduce((a, k) =>
    Math.abs(Math.log2((bpm * k) / target)) < Math.abs(Math.log2((bpm * a) / target)) ? k : a,
  );

/* fits a song (a project made by buildProject) to a tempo grid, a key and a place in time */
export function fitSong(song, { speed, shift, start }) {
  const [source] = song.sources;
  rescaleTracks(song.tracks, speed);
  transpose(song.tracks, shift);
  moveTracks(song.tracks, start);
  Object.assign(source, { bpm: source.bpm * speed, shift, start });
  return song;
}

/**
 * @param options.place     'start' plays both together, 'end' puts it after what is there, or a beat number
 * @param options.matchKey  move it into the project's key
 * @param options.parts     the roles to bring along, such as ['melody', 'drums']
 */
export function addSong(song, { place, matchKey, parts }) {
  const { project } = state;
  const start = place === 'start' ? 0 : place === 'end' ? songEnd() : place;
  const shift = matchKey && project.key && song.key ? keysApart(song.key, project.key) : 0;
  fitSong(song, { speed: closestSpeed(song.bpm, project.bpm), shift, start });
  Object.assign(song.sources[0], { parts });
  project.sources.push(...song.sources);
  for (const track of song.tracks) {
    if (!parts.includes(track.role)) continue;
    track.color = nextColor();
    project.tracks.push(track);
  }
  delete project.demo;
  return song.tracks.filter((track) => project.tracks.includes(track));
}

const tracksOf = (id) => state.project.tracks.filter((track) => track.source === id);

/* moves everything that came from one song. Returns false if it is already at the start */
export function moveSong(id, beats) {
  const tracks = tracksOf(id);
  const first = Math.min(...tracks.flatMap((t) => [...t.notes, ...t.clips].map((item) => item.s)));
  const by = Math.max(-first, beats);
  if (!isFinite(by) || Math.abs(by) < 1e-6 || (beats < 0 && by > beats)) return false;
  moveTracks(tracks, by);
  state.project.sources.find((source) => source.id === id).start += by;
  return true;
}

export function removeSong(id) {
  const { project } = state;
  project.tracks = project.tracks.filter((track) => track.source !== id);
  project.sources = project.sources.filter((source) => source.id !== id);
}

/* swaps the notes that came from a song for newly found ones, keeping its place, the parts that were left out and every
   other track */
export function replaceSong(id, song) {
  const { project } = state;
  const old = project.sources.find((source) => source.id === id);
  fitSong(song, { speed: old.bpm / song.sources[0].bpm, shift: old.shift, start: old.start });
  const at = project.tracks.findIndex((track) => track.source === id);
  const kept = project.tracks.filter((track) => track.source !== id);
  kept.splice(Math.max(0, at), 0, ...song.tracks.filter((track) => !old.parts || old.parts.includes(track.role)));
  project.tracks = kept;
}
