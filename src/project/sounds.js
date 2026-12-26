/* Sounds that play as they are, on a track of their own: a file from the computer or the person's voice. Each one is a
   source with a kind, 'file' or 'voice', which songs that were turned into notes don't have.

   Such a source also has
     keepsSpeed  true: a new tempo doesn't change the sound. false: it is stretched to stay in time
     nudge       milliseconds it plays later (or earlier, below 0) than it is drawn on the grid */
import { createTrack, newId, nextColor, state } from './state.js';

export const isSound = (source) => !!source?.kind;

/* sources that are whole songs, whose tracks are shown together */
export const songSources = () => state.project.sources.filter((source) => !isSound(source));

/* recordings are shared between songs and their versions, so their ids are never used twice */
export const newSourceId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);

const LONGEST_NAME = 40;

/* "Voice", then "Voice 2" and so on */
export function freeName(name) {
  const used = new Set(state.project.tracks.map((track) => track.name));
  const short = name.slice(0, LONGEST_NAME - 4).trim() || 'Sound';
  let free = short;
  for (let i = 2; used.has(free); i++) free = `${short} ${i}`;
  return free;
}

/**
 * Puts a sound on a new track of the open song.
 * @param id                the source id its recording is kept under
 * @param options.kind      'file' or 'voice'
 * @param options.duration  in seconds
 * @param options.at        the beat it belongs at
 * @param options.lead      seconds at its start that come before that beat
 */
export function addSound(id, { name, kind, duration, at, lead = 0 }) {
  const { project } = state;
  const beats = (seconds) => (seconds * project.bpm) / 60;
  const start = Math.max(0, at - beats(lead));
  const skipped = beats(lead) - (at - start); // there is no room before the first beat
  const track = createTrack(freeName(name), 'audio', null, nextColor(), [], {
    role: kind,
    space: 0,
    vol: 0.75,
    source: id,
    clips: [{ i: newId(), s: start, o: skipped, l: beats(duration) - skipped, g: 1, m: false }],
  });
  project.sources.push({
    id,
    name: track.name,
    bpm: project.bpm,
    shift: 0,
    start,
    kind,
    keepsSpeed: kind === 'file',
    nudge: 0,
  });
  project.tracks.push(track);
  delete project.demo;
  return track;
}

/* After the tempo changed: a sound that keeps its own speed covers more or fewer beats than before */
export function keepSpeeds(project) {
  for (const source of project.sources) {
    if (!source.keepsSpeed || source.bpm === project.bpm) continue;
    const k = project.bpm / source.bpm;
    for (const track of project.tracks)
      if (track.source === source.id)
        for (const clip of track.clips) {
          clip.o *= k;
          clip.l *= k;
        }
    source.bpm = project.bpm;
  }
}

/* forgets sounds that no track plays any more */
export function dropUnusedSounds() {
  const { project } = state;
  project.sources = project.sources.filter((s) => !isSound(s) || project.tracks.some((track) => track.source === s.id));
}
