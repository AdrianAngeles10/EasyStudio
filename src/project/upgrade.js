/* Projects saved by older versions get the fields that newer code expects. */
import { TRACK_COLORS } from '../util.js';

const RENAMED = { gnome: 'squeak', candy: 'bouncy', holiday: 'bells' };
const OLD_COLORS = ['#ff7d9c', '#63e0b4', '#ffd95a', '#7cc8ff', '#ff9f5a', '#c9a2ff', '#b8e466', '#f7c6b0'];
export const FIRST_SOURCE = 1e9; // the id given to the one recording older projects could have

export function upgradeProject(project) {
  if (!project.sources) {
    const hasRecording = project.tracks.some((track) => track.type === 'audio');
    project.sources = hasRecording
      ? [{ id: FIRST_SOURCE, name: project.name, bpm: project.srcBpm ?? project.bpm, shift: 0, start: 0 }]
      : [];
    if (hasRecording) for (const track of project.tracks) track.source = FIRST_SOURCE;
    delete project.srcBpm;
  }
  for (const track of project.tracks) {
    track.inst = RENAMED[track.inst] ?? track.inst;
    const old = OLD_COLORS.indexOf(track.color);
    if (old >= 0) track.color = TRACK_COLORS[old];
  }
  return project;
}
