/* Projects saved by older versions get the fields that newer code expects. */
import { TRACK_COLORS } from '../util.js';

const RENAMED = { gnome: 'squeak', candy: 'bouncy', holiday: 'bells' };
/* the track colors of earlier looks, in the same order as TRACK_COLORS */
const OLD_COLORS = [
  ['#ff7d9c', '#63e0b4', '#ffd95a', '#7cc8ff', '#ff9f5a', '#c9a2ff', '#b8e466', '#f7c6b0'],
  ['#7aa2ff', '#ffb35c', '#ffd447', '#ff7f9f', '#5fd0e6', '#b79bff', '#ff8a5c', '#b9c4de'],
  ['#6d9fd6', '#dba14f', '#cfc060', '#d4727b', '#5fae9f', '#a18bcb', '#cf8258', '#a7abae'],
  ['#74b9e8', '#f2b64c', '#8fce7e', '#f07f6e', '#5fcbb8', '#b9a1ec', '#ee9abb', '#b9b6b1'],
];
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
    for (const colors of OLD_COLORS) track.color = TRACK_COLORS[colors.indexOf(track.color)] ?? track.color;
  }
  return project;
}
