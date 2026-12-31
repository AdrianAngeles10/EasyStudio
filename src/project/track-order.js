/* Copying tracks and changing their order. */
import { newId, nextColor, state } from './state.js';

const LONGEST_NAME = 40;

/* "Chords" becomes "Chords 2", and "Chords 2" becomes "Chords 3" */
function copyName(name) {
  const start = name.replace(/ \d+$/, '').slice(0, LONGEST_NAME - 4);
  const taken = new Set(state.project.tracks.map((track) => track.name));
  let number = 2;
  while (taken.has(`${start} ${number}`)) number++;
  return `${start} ${number}`;
}

/* puts a copy with the same notes, sound and effects right below the track, and returns it */
export function copyTrack(id) {
  const { tracks } = state.project;
  const at = tracks.findIndex((track) => track.id === id);
  const copy = structuredClone(tracks[at]);
  copy.id = newId();
  copy.name = copyName(copy.name);
  copy.color = nextColor();
  for (const item of [...copy.notes, ...copy.clips]) item.i = newId();
  state.project.tracks = tracks.toSpliced(at + 1, 0, copy);
  return copy;
}

/**
 * Moves a track up (steps below 0) or down between the ones it is listed with. Returns false when it stays where it was.
 * @param isTogether  says which tracks are in the same part of the list
 */
export function moveTrack(id, steps, isTogether = () => true) {
  const { tracks } = state.project;
  const together = tracks.filter(isTogether);
  const from = together.findIndex((track) => track.id === id);
  const to = Math.max(0, Math.min(together.length - 1, from + steps));
  if (from < 0 || to === from) return false;
  const rest = tracks.filter((track) => track.id !== id);
  const at = rest.indexOf(together[to]) + (to > from ? 1 : 0);
  state.project.tracks = rest.toSpliced(at, 0, together[from]);
  return true;
}
