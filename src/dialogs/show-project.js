import { renderPanels } from '../editor/panels.js';
import { scrollToNotes, view } from '../editor/view.js';
import { emit } from '../events.js';
import { player } from '../playback/player-state.js';
import { matchTempo, pause } from '../playback/player.js';
import { loadRecordings } from '../playback/recording.js';
import { resetHistory } from '../project/history.js';
import { enterSong, markFresh, saveNow } from '../project/library.js';
import { reserveIds, state } from '../project/state.js';
import { upgradeProject } from '../project/upgrade.js';

/**
 * Replaces the open project, which stays in My saved songs. Undo brings it back.
 * @param options.fresh  a ready-made song, not worth keeping unless the person changes it
 */
export function showProject(project, { fresh = false } = {}) {
  if (player.playing) pause();
  saveNow();
  enterSong(project);
  state.project = project;
  resetHistory({ keepPast: true });
  if (fresh) markFresh();
  state.trackId = project.tracks[0].id;
  state.selection.clear();
  player.position = 0;
  Object.assign(view, { scrollX: 0, zoomX: 46, follow: true });
  emit('project-changed');
  renderPanels();
  scrollToNotes();
  matchTempo();
}

/* shows a project that was read from storage */
export async function showSaved(project) {
  upgradeProject(project);
  reserveIds(project);
  showProject(project);
  await loadRecordings(project);
  if (project.sources.length) await matchTempo();
}
