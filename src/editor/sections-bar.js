/* The row of sections above the piano roll: Intro, Verse, Chorus and so on. */
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { player } from '../playback/player-state.js';
import { play, playheadBeat, restartIfPlaying, seek } from '../playback/player.js';
import { commit } from '../project/history.js';
import {
  SECTION_NAMES,
  addSection,
  clearSections,
  copySection,
  isLong,
  makeFullSong,
  moveSection,
  removeSection,
  renameSection,
  sectionList,
  splitIntoSections,
} from '../project/sections.js';
import { songEnd, state } from '../project/state.js';
import { KEYS_WIDTH, requestDraw, scrollToNotes, view } from './view.js';

const DRAG_START = 6; // pixels before a press on a section turns into a drag

let chosen = null; // the id of the section whose buttons are showing
let playing = null; // the id of the section under the playhead
let drag = null; // { id, x, moved, to }

const bars = (beats) => {
  const n = Math.round((beats / state.project.bpb) * 10) / 10;
  return `${n} bar${n === 1 ? '' : 's'}`;
};

const isEmpty = () => !state.project.tracks.some((t) => t.notes.length || t.clips.length);

const chosenSection = () => sectionList().find((s) => s.id === chosen);

/* ---- drawing ---- */

function emptyRow() {
  const { loop } = state.project;
  const fromLoop = loop.on && loop.b > loop.a;
  const full = `<button class="helps" data-do="full">${fromLoop ? 'Make a full song from the loop' : 'Make this a full song'}</button>`;
  if (isLong() && !fromLoop)
    return `<button data-do="split">Split into sections</button><span>Then drag them around. To build a new song from one part, loop it first.</span>`;
  return `${full}<span>Adds an intro, verses, choruses and an ending.</span>`;
}

function render() {
  const list = sectionList();
  if (!list.some((s) => s.id === chosen)) chosen = null;
  $('sections').hidden = isEmpty() && !list.length;
  $('sections').innerHTML = list.length
    ? list
        .map(
          (s) =>
            `<button class="part" data-id="${s.id}" data-name="${s.name}" style="flex-grow:${s.l}" aria-pressed="${s.id === chosen}"
              title="Click for options, drag to move">${s.name}<small>${bars(s.l)}</small></button>`,
        )
        .join('') +
      '<button data-do="add" title="Add an empty section at the end" aria-label="Add a section">+</button>'
    : emptyRow();
  playing = null;
  renderButtons(list);
  showPlayingSection(playheadBeat());
}

function renderButtons(list) {
  const at = list.findIndex((s) => s.id === chosen);
  $('partTools').hidden = at < 0;
  if (at < 0) return;
  const names = SECTION_NAMES.map((n) => `<option${n === list[at].name ? ' selected' : ''}>${n}</option>`).join('');
  $('partTools').innerHTML = `<select id="partName" aria-label="Kind of section">${names}</select>
    <button data-do="play">Play</button>
    <button data-do="loop">Loop it</button>
    <button data-do="copy">Copy</button>
    <button data-do="earlier"${at ? '' : ' disabled'}>◀ Earlier</button>
    <button data-do="later"${at < list.length - 1 ? '' : ' disabled'}>Later ▶</button>
    <button data-do="remove"${list.length > 1 ? '' : ' disabled'}>Remove</button>
    <button data-do="clear" title="Takes the section names away. The music stays">Hide sections</button>`;
}

/* called for every drawn frame, so it only touches the page when the section changes */
export function showPlayingSection(beat) {
  const now = sectionList().find((s) => beat >= s.start - 1e-6 && beat < s.start + s.l)?.id ?? null;
  if (now === playing) return;
  playing = now;
  for (const part of $('sections').querySelectorAll('.part'))
    part.toggleAttribute('data-now', +part.dataset.id === playing);
}

/* ---- changing ---- */

function finish(message) {
  state.selection.clear();
  commit();
  render();
  restartIfPlaying();
  requestDraw();
  showStatus(message);
}

function goTo(section) {
  seek(section.start);
  view.scrollX = Math.max(0, section.start - 0.5);
  requestDraw();
}

function moveTo(id, index) {
  const { name } = sectionList().find((s) => s.id === id);
  if (!moveSection(id, index)) return render();
  chosen = id;
  finish(`${name} moved, with all of its music.`);
}

const ACTIONS = {
  full() {
    const length = makeFullSong();
    view.scrollX = 0;
    seek(0);
    /* show the whole thing */
    view.zoomX = Math.max(8, Math.min(46, (view.width - KEYS_WIDTH) / (songEnd() + 4)));
    finish(
      `Your idea is now a ${length}-bar song. Press play, then drag the sections around. Undo brings the idea back.`,
    );
    scrollToNotes();
  },
  split() {
    splitIntoSections();
    finish('Split every 8 bars. The names are guesses, so click a section to change its name.');
  },
  add() {
    chosen = addSection();
    commit();
    render();
    const section = chosenSection();
    state.project.loop = { on: true, a: section.start, b: section.start + section.l };
    goTo(section);
    finish('Empty section added and looped, so any chords, beat or melody you add now goes in it.');
    $('bLoop').setAttribute('aria-pressed', true);
  },
  play() {
    const { start, l } = chosenSection();
    const { loop } = state.project;
    /* a loop somewhere else would pull the playhead away */
    if (loop.on && (loop.a > start + 0.01 || loop.b < start + l - 0.01)) {
      loop.on = false;
      $('bLoop').setAttribute('aria-pressed', false);
      commit();
    }
    view.follow = true;
    play(start);
  },
  loop() {
    const { start, l } = chosenSection();
    state.project.loop = { on: true, a: start, b: start + l };
    $('bLoop').setAttribute('aria-pressed', true);
    finish('This section now repeats. Click the yellow bar to stop that. Export can save just the loop.');
    if (!player.playing) play(start);
  },
  copy() {
    const { name } = chosenSection();
    chosen = copySection(chosen);
    finish(`${name} copied. Change the copy as you like, the original stays the same.`);
  },
  earlier: () => moveTo(chosen, sectionList().findIndex((s) => s.id === chosen) - 1),
  later: () => moveTo(chosen, sectionList().findIndex((s) => s.id === chosen) + 1),
  remove() {
    const { name } = chosenSection();
    removeSection(chosen);
    chosen = null;
    finish(`${name} removed, with its music. Undo brings it back.`);
  },
  clear() {
    clearSections();
    finish('Section names removed. The music is the same.');
  },
};

function onClick(e) {
  const action = e.target.closest('[data-do]');
  if (action) return ACTIONS[action.dataset.do]();
  /* a real click has been handled by the pointer already; this is Enter or Space on a section */
  const part = e.target.closest('.part');
  if (part && e.detail === 0) choose(+part.dataset.id);
}

function choose(id) {
  chosen = chosen === id ? null : id;
  render();
  if (chosen) goTo(chosenSection());
}

/* ---- dragging a section along the row ---- */

const parts = () => [...$('sections').querySelectorAll('.part')];

function onDown(e) {
  const part = e.target.closest('.part');
  if (part && e.button === 0)
    drag = { id: +part.dataset.id, x: e.clientX, moved: false, to: null, touch: e.pointerType === 'touch' };
}

function onMove(e) {
  if (!drag || drag.touch || (!drag.moved && Math.abs(e.clientX - drag.x) < DRAG_START)) return;
  drag.moved = true;
  const others = parts().filter((part) => +part.dataset.id !== drag.id);
  const middle = (part) => part.getBoundingClientRect().left + part.offsetWidth / 2;
  drag.to = others.filter((part) => middle(part) < e.clientX).length;
  for (const part of parts()) {
    const isDragged = +part.dataset.id === drag.id;
    part.classList.toggle('dragged', isDragged);
    if (isDragged) part.style.transform = `translateX(${e.clientX - drag.x}px)`;
    part.classList.toggle('before', others[drag.to] === part);
    part.classList.toggle('after', drag.to === others.length && others[others.length - 1] === part);
  }
}

function onUp(e) {
  if (!drag) return;
  const { id, moved, to } = drag;
  drag = null;
  if (e.type === 'pointercancel') return render();
  if (moved) moveTo(id, to);
  else if (e.target.closest?.('.part')) choose(id);
}

export function initSections() {
  listen('sections', onClick);
  listen('partTools', onClick);
  listen('sections', onDown, 'pointerdown');
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  listen(
    'partTools',
    (e) => {
      if (e.target.id !== 'partName') return;
      renameSection(chosen, e.target.value);
      finish('Section renamed.');
    },
    'change',
  );
  on('project-changed', render);
  render();
}
