import { DRUM_KITS } from '../audio/drum-kits.js';
import { INSTRUMENTS, INSTRUMENT_GROUPS } from '../audio/instruments.js';
import { playDrum } from '../audio/synth.js';
import { $, listen, showStatus } from '../dom.js';
import { emit } from '../events.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { player } from '../playback/player-state.js';
import { matchTempo, previewNote, restartIfPlaying } from '../playback/player.js';
import { moveSong, removeSong } from '../project/combine.js';
import { commit } from '../project/history.js';
import { dropUnusedSounds, songSources } from '../project/sounds.js';
import { createTrack, currentTrack, nextColor, selectedItems, sourceOf, state } from '../project/state.js';
import { copyTrack, moveTrack } from '../project/track-order.js';
import { NOTE_NAMES, escapeHtml } from '../util.js';
import { updateCleanPreview } from './clean-filter.js';
import { TRACK_KNOBS, trackKnob } from './knob.js';
import { symbol, symbolFor } from './symbols.js';
import { initTrackDrag } from './track-drag.js';
import { requestDraw, scrollToNotes } from './view.js';

export function selectTrack(id) {
  if (state.trackId === id) return;
  const was = currentTrack().type;
  state.trackId = id;
  state.selection.clear();
  if (currentTrack().type !== was || currentTrack().type === 'synth') scrollToNotes();
  renderPanels();
  requestDraw();
}

function soundMenu(t) {
  const item = ([k, v]) => `<option value="${k}"${k === t.inst ? ' selected' : ''}>${v.name}</option>`;
  if (t.type === 'drums') return Object.entries(DRUM_KITS).map(item).join('');
  return INSTRUMENT_GROUPS.map(
    (g) =>
      `<optgroup label="${g}">${Object.entries(INSTRUMENTS)
        .filter(([, v]) => v.g === g)
        .map(item)
        .join('')}</optgroup>`,
  ).join('');
}

/* a taste of the new sound: a short beat for a kit, one note for an instrument */
function previewSound() {
  if (currentTrack().type !== 'drums') {
    const l = currentTrack().notes;
    const usual = /bass$/i.test(INSTRUMENTS[currentTrack().inst].g) ? 40 : 72;
    return previewNote(l.length ? l[0].p : usual, 0.8, 0.9);
  }
  wakeAudio();
  const out = player.mixer.chain(currentTrack().id);
  [
    [0, 0],
    [3, 0.15],
    [1, 0.3],
    [3, 0.45],
  ].forEach(([k, d]) =>
    playDrum(player.context, out, currentTrack().inst, k, player.context.currentTime + 0.01 + d, 0.8),
  );
}

const ICONS = {
  /* a speaker, and the same speaker crossed out */
  sound: '<path d="M2 7h3l4-4v12l-4-4H2zM11 6a4 4 0 0 1 0 6M13 3.500a7 7 0 0 1 0 11" />',
  muted: '<path d="M2 7h3l4-4v12l-4-4H2zM11.500 6.500l5 5M16.500 6.500l-5 5" />',
  trash: '<path d="M3 5h12M7 5V3h4v2M5 5l1 10h6l1-10M8 8v4M10 8v4" />',
  /* two pages */
  copy: '<path d="M7 7h8v8H7zM11 7V3H3v8h4" />',
  /* six dots */
  grip: '<path class="full" d="M6 3h2v2H6zM10 3h2v2h-2zM6 8h2v2H6zM10 8h2v2h-2zM6 13h2v2H6zM10 13h2v2h-2z" />',
  /* headphones */
  alone: '<path d="M3 11V9a6 6 0 0 1 12 0v2M3 11h2.500v4H4a1 1 0 0 1-1-1zM15 11h-2.500v4H14a1 1 0 0 0 1-1z" />',
};
export const icon = (name) => `<svg class="line" viewBox="0 0 18 18" aria-hidden="true">${ICONS[name]}</svg>`;

const SOUND_KINDS = { file: 'Sound file', voice: 'Your mic' };
const RECORDING_PARTS = { drums: 'Real drums', music: 'Without drums' };

function soundName(track) {
  if (track.type === 'audio') return RECORDING_PARTS[track.part] ?? SOUND_KINDS[sourceOf(track)?.kind] ?? 'Recording';
  return (track.type === 'drums' ? DRUM_KITS : INSTRUMENTS)[track.inst]?.name ?? '';
}

function trackRow(track) {
  const name = escapeHtml(track.name);
  return `<div class="tr" data-t="${track.id}" style="--c:${track.color}" aria-current="${track.id === state.trackId}">
    <b></b><button class="grip" title="Drag to move this track" aria-label="Move ${name}. Use the arrow keys">${icon('grip')}</button>${symbol(symbolFor(track, sourceOf(track)))}<button class="nm">${name}<small>${escapeHtml(soundName(track))}</small></button>
    <button class="cap m" aria-pressed="${track.mute}" title="${track.mute ? 'Turn on' : 'Turn off'}" aria-label="Mute ${name}">${icon(track.mute ? 'muted' : 'sound')}<span>${track.mute ? 'Muted' : 'Mute'}</span></button>
    <button class="cap s" aria-pressed="${track.solo}" title="Hear only this" aria-label="Hear only ${name}">${icon('alone')}<span>Solo</span></button>
    <button class="cap quiet copy" title="Duplicate this track" aria-label="Duplicate ${name}">${icon('copy')}<span>Copy</span></button>
    <button class="cap quiet del" title="Remove this track" aria-label="Remove ${name}">${icon('trash')}<span>Delete</span></button>
  </div>`;
}

/* with more than one song in the project, each song's tracks sit under its name and can be moved together */
function songHeading(source) {
  const name = escapeHtml(source.name);
  return `<div class="song" data-song="${source.id}"><span title="${name}">${name}</span>
    <button data-move="-1" title="Move this song one bar earlier" aria-label="Move ${name} one bar earlier">◀</button>
    <button data-move="1" title="Move this song one bar later" aria-label="Move ${name} one bar later">▶</button>
    <button data-remove title="Remove this song" aria-label="Remove ${name}">✕</button></div>`;
}

function renderTracks() {
  const { tracks } = state.project;
  const sources = songSources();
  const ownTracks = tracks.filter((t) => !sources.some((source) => source.id === t.source));
  const rows = (list) => list.map(trackRow).join('');
  const grouped = sources.length > 1 || (sources.length === 1 && ownTracks.length > 0);
  $('list').innerHTML = grouped
    ? sources.map((s) => songHeading(s) + rows(tracks.filter((t) => t.source === s.id))).join('') +
      (ownTracks.length ? '<div class="song"><span>Added by you</span></div>' + rows(ownTracks) : '')
    : rows(tracks);
}

const nudgeText = (ms) => (ms ? `${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'}` : 'On time');

/* what only a sound file or a voice has */
const soundControls = ({ keepsSpeed, nudge }) =>
  `<label title="For a recording that sounds a little early or late">Timing <span id="nudgeSay">${nudgeText(nudge)}</span><input type="range" id="nudge" min="-300" max="300" step="5" value="${nudge}"></label>
  <label>If the BPM changes<select id="speedy"><option value="keep">Keep its own speed</option><option value="fit"${keepsSpeed ? '' : ' selected'}>Stretch to fit</option></select></label>`;

let shownTrack = null;

export function renderPanels() {
  renderTracks();
  const t = currentTrack(),
    source = sourceOf(t);
  $('fx').innerHTML =
    `<label>Name<input type="text" id="tName" maxlength="40" value="${escapeHtml(t.name)}"></label>` +
    (t.type === 'audio'
      ? (source?.kind ? soundControls(source) : '') +
        `<label>Play<select id="part">${[
          ['', 'Whole recording'],
          ['drums', 'Just the drums'],
          ['music', 'Without the drums'],
        ]
          .map(([v, n]) => `<option value="${v}"${v === (t.part || '') ? ' selected' : ''}>${n}</option>`)
          .join(
            '',
          )}</select></label><label>Clip volume<input type="range" id="clipG" min="0" max="1.5" step=".01" value="1"></label>`
      : `<label>Sound<select id="inst">${soundMenu(t)}</select></label>`) +
    `<div class="knobs" style="--c:${t.color}">${Object.keys(TRACK_KNOBS)
      .map((k) => trackKnob(t, k, 'bar'))
      .join('')}</div>` +
    `<button id="bEffects" class="cap" title="Distortion, reverb, echo and more for ${escapeHtml(t.name)}">${symbol('sparkle')}<span>Effects</span>${t.fx?.length ? `<span class="count">${t.fx.length}</span>` : ''}</button>` +
    `<button id="bMixer" class="cap" aria-expanded="false" aria-controls="mixer" title="All tracks side by side, with effects (M)"><svg class="line" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 2v5M4 11v5M9 2v2M9 8v8M14 2v8M14 14v2M2 9h4M7 6h4M12 12h4" /></svg><span>Mixer</span></button>` +
    (t.type === 'audio'
      ? '<button id="clipM">Mute clip</button>' + (source?.kind ? '' : '<button id="again">Find notes again</button>')
      : '');
  showName();
  $('bpm').value = Math.round(state.project.bpm * 100) / 100;
  $('key').value = state.project.key ? state.project.key.root + (state.project.key.minor ? 'm' : '') : '';
  $('bLoop').setAttribute('aria-pressed', state.project.loop.on);
  $('stay').checked = state.stayInKey;
  document.querySelectorAll('.n').forEach((e) => (e.hidden = t.type !== 'synth'));
  document
    .querySelectorAll('[data-tool]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === state.tool));
  renderToolbar();
  updateCleanPreview();
  emit('panels-shown');
  if (state.trackId === shownTrack) return;
  shownTrack = state.trackId;
  emit('track-selected');
}

/* says which song a track is from when that isn't obvious */
const fromSong = (track) =>
  songSources().length > 1 && songSources().includes(sourceOf(track)) ? ` (${sourceOf(track).name})` : '';

/* the project's name, at the top and in the browser tab. Never changes it under someone who is typing */
function showName() {
  const box = $('projectName');
  if (box !== document.activeElement) box.value = state.project.name;
  document.title = `${state.project.name} - ggeasy studios`;
}

export function renderToolbar() {
  const t = currentTrack(),
    o = state.project.tracks.filter((x) => x !== t && x.type === 'synth'),
    any = state.selection.size > 0;
  for (const b of ['bDup', 'bDel']) $(b).disabled = !any;
  $('send').disabled = !any || !o.length;
  const notes = t.type === 'synth' ? selectedItems().length : 0;
  $('pitch').hidden = !notes;
  $('pitchSay').textContent = notes === 1 ? '1 note' : notes + ' notes';
  $('bQuant').disabled = t.type === 'audio';
  $('bSplit').disabled = t.type === 'drums';
  $('send').innerHTML =
    '<option value="">Move to…</option>' +
    o.map((x) => `<option value="${x.id}">${escapeHtml(x.name + fromSong(x))}</option>`).join('');
  if ($('clipG')) {
    const c = selectedItems()[0];
    $('clipG').disabled = $('clipM').disabled = !c;
    if (c) {
      $('clipG').value = c.g;
      $('clipM').textContent = c.m ? 'Unmute clip' : 'Mute clip';
    }
  }
}

function onSongButton(id, { move, remove }) {
  if (move) {
    if (!moveSong(id, move * state.project.bpb)) return showStatus('That song already starts at the beginning.');
  } else if (remove !== undefined) {
    const { name } = state.project.sources.find((source) => source.id === id);
    removeSong(id);
    if (!state.project.tracks.length)
      state.project.tracks.push(createTrack('Melody', 'synth', 'piano', nextColor(), [], { role: 'melody' }));
    if (!state.project.tracks.some((t) => t.id === state.trackId)) state.trackId = state.project.tracks[0].id;
    state.selection.clear();
    showStatus(name + ' removed. Undo brings it back.');
  } else return;
  commit();
  renderPanels();
  restartIfPlaying();
}

function removeTrack(id) {
  const { tracks } = state.project;
  if (tracks.length < 2) return showStatus('Keep at least one track.');
  const at = tracks.findIndex((t) => t.id === id);
  const { name } = tracks[at];
  state.project.tracks = tracks.filter((t) => t.id !== id);
  dropUnusedSounds();
  if (state.trackId === id) {
    /* the one that moves into its place */
    state.trackId = (tracks[at + 1] ?? tracks[at - 1]).id;
    state.selection.clear();
    scrollToNotes();
  }
  commit();
  restartIfPlaying();
  renderPanels();
  requestDraw();
  showStatus(name + ' removed. Undo brings it back.');
}

function duplicateTrack(id) {
  const copy = copyTrack(id);
  state.trackId = copy.id;
  state.selection.clear();
  commit();
  restartIfPlaying();
  renderPanels();
  requestDraw();
  document.querySelector(`[data-t="${copy.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  showStatus(copy.name + ' is a copy with the same notes, sound and effects. Change anything you like.');
}

/* the tracks of one song stay under its name, so a track only moves between the ones it is listed with */
function reorderTrack(id, steps) {
  const songs = songSources().map((source) => source.id);
  const songOf = (track) => (songs.includes(track.source) ? track.source : null);
  const song = songOf(state.project.tracks.find((track) => track.id === id));
  if (!moveTrack(id, steps, (track) => songOf(track) === song)) return;
  commit();
  renderPanels();
  requestDraw();
}

function addEmptyTrack(type) {
  const isDrums = type === 'drums';
  const track = createTrack(isDrums ? 'Drums' : 'New track', type, isDrums ? 'punch' : 'piano', nextColor());
  state.project.tracks.push(track);
  state.trackId = track.id;
  state.selection.clear();
  commit();
  renderPanels();
  scrollToNotes();
}

/* "Add track": a menu right under its button */
function initAddMenu() {
  const menu = $('addMenu');
  for (const item of menu.children) item.insertAdjacentHTML('afterbegin', symbol(item.dataset.symbol));
  menu.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    const { left, bottom } = $('bAdd').getBoundingClientRect();
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = bottom + 6 + 'px';
  });
  menu.addEventListener('toggle', (e) => {
    const isOpen = e.newState === 'open';
    $('bAdd').setAttribute('aria-expanded', isOpen);
    if (isOpen) menu.firstElementChild.focus();
  });
  /* closes first, so that a window opened by the choice gets the keyboard */
  menu.addEventListener('click', (e) => e.target.closest('button') && menu.hidePopover(), true);
  menu.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the shortcuts of the editor have to wait
    if (e.key === 'Escape') {
      menu.hidePopover();
      $('bAdd').focus();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...menu.children];
    const at = items.indexOf(document.activeElement);
    items[(at + step + items.length) % items.length].focus();
  });
  listen('add', () => addEmptyTrack('synth'));
  listen('addD', () => addEmptyTrack('drums'));
  listen('addSound', () => emit('add-sound'));
  listen('recordMic', () => emit('record-voice'));
  listen('hum', () => emit('hum'));
  listen('addSong', () => emit('open-song', { add: true }));
}

export function initPanels() {
  initAddMenu();
  $('key').innerHTML =
    '<option value="">Any</option>' +
    NOTE_NAMES.flatMap((k, i) => [
      `<option value="${i}">${k} major</option>`,
      `<option value="${i}m">${k} minor</option>`,
    ]).join('');

  initTrackDrag(reorderTrack);
  $('list').addEventListener('click', (e) => {
    const song = e.target.closest('[data-song]');
    if (song) return onSongButton(+song.dataset.song, e.target.dataset);
    const r = e.target.closest('.tr');
    if (!r) return;
    if (e.target.closest('.del')) return removeTrack(+r.dataset.t);
    if (e.target.closest('.copy')) return duplicateTrack(+r.dataset.t);
    const t = state.project.tracks.find((x) => x.id === +r.dataset.t),
      b = e.target.closest('.m,.s');
    if (b) {
      const k = b.classList.contains('m') ? 'mute' : 'solo';
      t[k] = !t[k];
      commit();
      renderPanels();
    } else selectTrack(t.id);
  });

  $('fx').addEventListener('input', (e) => {
    const t = currentTrack(),
      k = e.target.dataset.k;
    if (k) {
      t[k] = +e.target.value;
      emit('knob-turned', { track: t, k });
      if (player.context) player.mixer.set(state.project);
      requestDraw();
    }
    if (e.target.id === 'nudge') {
      sourceOf(t).nudge = +e.target.value;
      $('nudgeSay').textContent = nudgeText(+e.target.value);
      requestDraw();
    }
    if (e.target.id === 'clipG') {
      selectedItems().forEach((c) => (c.g = +e.target.value));
      requestDraw();
    }
    if (e.target.id === 'tName') t.name = e.target.value;
  });

  $('fx').addEventListener('change', (e) => {
    if (e.target.id === 'inst') {
      currentTrack().inst = e.target.value;
      if (!player.playing) previewSound();
    }
    if (e.target.id === 'part') {
      currentTrack().part = e.target.value;
      commit();
      renderPanels();
      matchTempo();
      return;
    }
    if (e.target.id === 'speedy') sourceOf(currentTrack()).keepsSpeed = e.target.value === 'keep';
    commit();
    if (['clipG', 'nudge'].includes(e.target.id)) restartIfPlaying();
    if (e.target.id === 'speedy') matchTempo();
    if (['inst', 'tName'].includes(e.target.id)) {
      const id = e.target.id;
      renderPanels();
      $(id)?.focus();
    }
  });

  $('fx').addEventListener('click', (e) => {
    if (e.target.id === 'clipM') {
      const c = selectedItems(),
        m = !c[0]?.m;
      c.forEach((x) => (x.m = m));
      commit();
      restartIfPlaying();
      renderToolbar();
    }
    if (e.target.id === 'again') emit('open-song', { again: currentTrack().source });
  });
}
