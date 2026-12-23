import { DRUM_NAMES } from '../audio/drum-kits.js';
import { $, showStatus } from '../dom.js';
import { nextInScale } from '../music/theory.js';
import { player } from '../playback/player-state.js';
import { play, playheadBeat, previewNote, previewNotes, restartIfPlaying } from '../playback/player.js';
import { rescaleTracks } from '../project/combine.js';
import { commit } from '../project/history.js';
import {
  HIGHEST_PITCH,
  LOWEST_PITCH,
  currentItems,
  currentTrack,
  inKey,
  mergeDuplicates,
  newId,
  selectedItems,
  state,
} from '../project/state.js';
import { clamp, pitchName } from '../util.js';
import { renderPanels, renderToolbar } from './panels.js';
import { scrollToPitches, snapBeat, view } from './view.js';

const clipboard = { content: [] };

const itemsToEdit = () =>
  state.selection.size ? selectedItems() : currentTrack().type === 'audio' ? [] : currentTrack().notes;

export function deleteSelected() {
  if (!state.selection.size) return showStatus('Select something first, then delete.');
  const t = currentTrack();
  if (t.type === 'audio') t.clips = t.clips.filter((c) => !state.selection.has(c.i));
  else t.notes = t.notes.filter((n) => !state.selection.has(n.i));
  state.selection.clear();
  commit();
  restartIfPlaying();
  renderToolbar();
}

export function duplicateSelected() {
  const s = selectedItems();
  if (!s.length) return showStatus('Select some notes first, then duplicate.');
  const a = Math.min(...s.map((n) => n.s)),
    b = Math.max(...s.map((n) => n.s + n.l)),
    q = +$('snap').value || 0.25,
    w = Math.ceil((b - a) / q - 0.01) * q,
    c = s.map((n) => ({ ...n, i: newId(), s: n.s + w }));
  currentItems().push(...c);
  state.selection = new Set(c.map((n) => n.i));
  commit();
  restartIfPlaying();
}

export function copySelected() {
  const s = selectedItems();
  if (s.length) {
    clipboard.content = [currentTrack().type, s.map((n) => ({ ...n }))];
    showStatus(s.length + ' copied. Paste puts it at the playhead.');
  }
}

export function pasteItems() {
  if (clipboard.content[0] !== currentTrack().type) return;
  const a = Math.min(...clipboard.content[1].map((n) => n.s)),
    h = snapBeat(playheadBeat(), 1),
    c = clipboard.content[1].map((n) => ({ ...n, i: newId(), s: n.s - a + h }));
  currentItems().push(...c);
  state.selection = new Set(c.map((n) => n.i));
  commit();
  restartIfPlaying();
  renderToolbar();
}

export function splitAtPlayhead() {
  const h = playheadBeat(),
    t = currentTrack(),
    l = currentItems(),
    hit = l.filter(
      (n) => n.s < h - 0.02 && n.s + n.l > h + 0.02 && (!state.selection.size || state.selection.has(n.i)),
    );
  if (!hit.length || t.type === 'drums')
    return showStatus('Put the playhead over a note or the recording, then split.');
  state.selection.clear();
  for (const n of hit) {
    const r = { ...n, i: newId(), s: h, l: n.s + n.l - h };
    if (t.type === 'audio') r.o = n.o + h - n.s;
    n.l = h - n.s;
    l.push(r);
    state.selection.add(r.i);
  }
  commit();
  restartIfPlaying();
  renderToolbar();
}

export function fixTiming() {
  if (currentTrack().type === 'audio') return;
  const s = +$('snap').value || 0.25;
  for (const n of itemsToEdit()) {
    const e = n.s + n.l;
    n.s = Math.round(n.s / s) * s;
    if (currentTrack().type !== 'drums') n.l = Math.max(s, Math.round(e / s) * s - n.s);
  }
  mergeDuplicates(currentTrack());
  commit();
  showStatus('Lined up with the beat. Undo if it lost the feel you wanted.');
}

export function fixKey() {
  if (currentTrack().type !== 'synth' || !state.project.key) return;
  let c = 0;
  for (const n of itemsToEdit())
    if (!inKey(n.p)) {
      n.p += inKey(n.p - 1) ? -1 : 1;
      c++;
    }
  commit();
  showStatus(c ? c + (c === 1 ? ' note' : ' notes') + ' moved into the key.' : 'Every note already fits the key.');
}

const namesOf = (notes) =>
  [...new Set(notes.map((n) => n.p))]
    .sort((a, b) => a - b)
    .map(pitchName)
    .join(' ');

/* moves the selected notes one step or one octave up (1) or down (-1). With "Stay in key" on, a step is the next note of
   the key, so a chord turns into the next chord that fits */
export function changePitch(direction, octave) {
  const notes = selectedItems();
  if (currentTrack().type !== 'synth' || !notes.length) return;
  const { key } = state.project;
  const move = (p) =>
    octave ? p + 12 * direction : state.stayInKey && key ? nextInScale(p, key, direction) : p + direction;
  if (notes.some((n) => move(n.p) < LOWEST_PITCH || move(n.p) > HIGHEST_PITCH))
    return showStatus(`These notes can't go any ${direction > 0 ? 'higher' : 'lower'}.`);
  const before = namesOf(notes);
  for (const n of notes) {
    n.p = move(n.p);
    if (notes.length < 9) n.u = 1;
  }
  commit();
  renderToolbar();
  scrollToPitches(notes.map((n) => n.p));
  showStatus(
    new Set(notes.map((n) => n.p)).size < 6
      ? `${before} is now ${namesOf(notes)}.`
      : `${notes.length} notes moved ${direction > 0 ? 'up' : 'down'}.`,
  );
  if (player.playing) return;
  const start = Math.min(...notes.map((n) => n.s));
  const first = notes.filter((n) => n.s < start + 0.1).map((n) => ({ ...n, s: 0, l: Math.min(n.l, 1) }));
  previewNotes(first, 'synth', currentTrack().inst);
}

export function nudgeSelected(dp, db) {
  const t = currentTrack(),
    s = selectedItems();
  if (!s.length) return;
  if (dp && t.type === 'synth') return changePitch(Math.sign(dp), Math.abs(dp) === 12);
  if (s.length < 9) s.forEach((n) => (n.u = 1));
  if (db) {
    const f = Math.max(-Math.min(...s.map((n) => n.s)), db);
    s.forEach((n) => (n.s += f));
  }
  if (dp && t.type === 'drums') {
    const row = (n) => n.p - Math.sign(dp);
    if (s.every((n) => row(n) >= 0 && row(n) < DRUM_NAMES.length)) {
      s.forEach((n) => (n.p = row(n)));
      if (!player.playing) previewNote(s[0].p, s[0].v);
    }
  }
  commit();
  if (t.type === 'audio') restartIfPlaying();
}

export function rescaleGrid(k) {
  state.project.bpm = Math.round(state.project.bpm * k * 100) / 100;
  for (const source of state.project.sources) {
    source.bpm *= k;
    source.start *= k;
  }
  rescaleTracks(state.project.tracks, k);
  for (const section of state.project.sections ?? []) section.l *= k;
  state.project.loop.a *= k;
  state.project.loop.b *= k;
  player.position = playheadBeat() * k;
  view.zoomX = clamp(view.zoomX / k, 4, 260);
  view.scrollX *= k;
  if (player.playing) play(player.position);
  if (player.context) player.mixer.bpm(state.project.bpm);
  commit();
  renderPanels();
}
