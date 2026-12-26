import { emit } from '../events.js';
import { keepSpeeds } from './sounds.js';
import { state } from './state.js';

const MAX_STEPS = 80;

/* undo works on whole snapshots of the project, which are small and can't get out of step */
export const history = { past: [], future: [], current: '' };

/* call after every finished edit */
export function commit() {
  keepSpeeds(state.project);
  const snapshot = JSON.stringify(state.project);
  if (snapshot === history.current) return;
  history.past.push(history.current);
  if (history.past.length > MAX_STEPS) history.past.shift();
  history.future = [];
  history.current = snapshot;
  emit('project-changed');
}

/* call after replacing the whole project; keepPast makes the replacement itself undoable */
export function resetHistory({ keepPast = false } = {}) {
  history.past = keepPast ? [...history.past, history.current].slice(-MAX_STEPS) : [];
  history.future = [];
  history.current = JSON.stringify(state.project);
}

function step(from, to) {
  if (!from.length) return;
  to.push(history.current);
  history.current = from.pop();
  state.project = JSON.parse(history.current);
  state.selection.clear();
  if (!state.project.tracks.some((track) => track.id === state.trackId)) state.trackId = state.project.tracks[0].id;
  emit('project-changed');
  emit('history-moved');
}

export const undo = () => step(history.past, history.future);

export const redo = () => step(history.future, history.past);
