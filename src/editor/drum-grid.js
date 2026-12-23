/* The tap grid for drum tracks: one bar at a time, with a big square for each of its sixteen steps. It covers the piano
   roll, which is still there underneath for fine work. */
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { player } from '../playback/player-state.js';
import { play, previewNote, seek } from '../playback/player.js';
import {
  allBars,
  barsBetween,
  clearBars,
  copyBar,
  hasLongLoop,
  hitsInBar,
  setStep,
  stepsPerBar,
} from '../project/drum-steps.js';
import { commit } from '../project/history.js';
import { sectionAt } from '../project/sections.js';
import { currentTrack, songEnd, state } from '../project/state.js';
import { requestDraw, view } from './view.js';

let isOpen = true; // whether drum tracks show the grid or the piano roll
let bar = 0; // the bar on screen, from 0
let playheadBar = 0;
let stays = false; // while playing: keep this bar on screen instead of following the song
let scope = 'bar'; // which bars a tap changes: 'bar', 'section' or 'all'
let loudness = 0.8;
let chosenDrum = 0; // the one shown on a phone
let paint = null; // while pressing: { isOn, done } so that sliding over squares does the same to each
let drawn = ''; // what the squares show now, to leave the page alone when nothing changed
let litStep = -1;

const cells = () => $('padCells').querySelectorAll('.pad');
const cellAt = (drum, step) => $('padCells').children[drum].children[step];
const isShown = () => isOpen && currentTrack().type === 'drums';

function barsInScope() {
  if (scope === 'all') return allBars(currentTrack());
  const section = scope === 'section' && sectionAt(bar * state.project.bpb);
  return section ? barsBetween(section.start, section.start + section.l) : [bar];
}

/* ---- drawing ---- */

function build() {
  $('padNames').innerHTML = DRUM_NAMES.map(
    (name, i) => `<button data-drum="${i}" title="Hear it">${name}</button>`,
  ).join('');
  const steps = stepsPerBar();
  $('padCells').innerHTML = DRUM_NAMES.map(
    (name, drum) =>
      `<div class="padRow" role="group" aria-label="${name}">${Array.from({ length: steps }, (_, step) => {
        const beat = Math.floor(step / 4);
        return `<button class="pad${beat % 2 ? ' odd' : ''}" data-drum="${drum}" data-step="${step}"
          aria-label="${name}, beat ${beat + 1}, part ${(step % 4) + 1}" tabindex="${drum || step ? -1 : 0}"></button>`;
      }).join('')}</div>`,
  ).join('');
}

function renderControls() {
  const { bpb, sections } = state.project;
  if (scope === 'section' && !sections) scope = 'bar';
  const last = Math.ceil(songEnd() / bpb);
  $('padBar').textContent = `Bar ${bar + 1} of ${Math.max(last, bar + 1)}`;
  $('padBack').disabled = bar === 0;
  $('padNext').disabled = bar >= last; // one empty bar past the end, to make the song longer
  const all = hasLongLoop() ? 'Every bar in loop' : 'Every bar';
  $('padScope').innerHTML = [['bar', 'Just this bar'], ...(sections ? [['section', 'This section']] : []), ['all', all]]
    .map(([id, name]) => `<option value="${id}"${id === scope ? ' selected' : ''}>${name}</option>`)
    .join('');
  $('padCopy').textContent =
    scope === 'section' ? 'Copy to this section' : hasLongLoop() ? 'Copy to the loop' : 'Copy to every bar';
  $('padLoop').setAttribute('aria-pressed', loopsThisBar());
}

const loopsThisBar = () => {
  const { loop, bpb } = state.project;
  return loop.on && loop.a === bar * bpb && loop.b === (bar + 1) * bpb;
};

function renderCells() {
  const track = currentTrack();
  const hits = hitsInBar(track, bar);
  const describe = (notes) => {
    if (!notes) return '';
    const isDoubtful = notes.every((n) => state.doubtful.has(n.i));
    const isSelected = notes.some((n) => state.selection.has(n.i));
    return Math.max(...notes.map((n) => n.v)).toFixed(2) + (isDoubtful ? 'd' : '') + (isSelected ? 's' : '');
  };
  const looks = [...cells()].map((cell) => describe(hits.get(`${cell.dataset.drum}:${cell.dataset.step}`)));
  const now = track.color + looks.join();
  if (now === drawn) return;
  drawn = now;
  $('padCells').style.setProperty('--hit', track.color);
  cells().forEach((cell, i) => {
    cell.setAttribute('aria-pressed', !!looks[i]);
    cell.style.setProperty('--loud', looks[i] ? 0.35 + 0.65 * Math.min(1, parseFloat(looks[i]) / 0.8) : 0);
    cell.classList.toggle('doubt', looks[i].includes('d'));
    cell.classList.toggle('picked', looks[i].includes('s'));
  });
}

function lightStep(step) {
  if (step === litStep) return;
  litStep = step;
  for (const cell of cells()) cell.toggleAttribute('data-now', +cell.dataset.step === step);
}

function render() {
  renderControls();
  renderCells();
  for (const list of [$('padNames').children, $('padCells').children])
    [...list].forEach((item, i) => item.classList.toggle('chosen', i === chosenDrum));
}

/* called for every drawn frame */
export function showDrumGrid(beat) {
  const isDrums = currentTrack().type === 'drums';
  const wasHidden = $('pads').hidden;
  $('pads').hidden = !isShown();
  $('padsOpen').hidden = !isDrums || isOpen;
  if (!isShown()) return;
  const beatBar = Math.floor(beat / state.project.bpb + 1e-6);
  /* go where the playhead goes, but only when it moves: pausing shouldn't turn the page */
  if (wasHidden || (beatBar !== playheadBar && !paint && !(player.playing && stays))) {
    bar = beatBar;
    render();
  }
  playheadBar = beatBar;
  renderCells();
  const step = Math.floor((beat - bar * state.project.bpb) * 4 + 1e-6);
  lightStep(player.playing && beatBar === bar ? step : -1);
}

/* ---- changing ---- */

function change(cell) {
  const drum = +cell.dataset.drum;
  const step = +cell.dataset.step;
  const key = `${drum}:${step}`;
  if (paint.done.has(key)) return;
  paint.done.add(key);
  setStep(currentTrack(), drum, step, paint.isOn, loudness, paint.bars);
  if (paint.isOn && !player.playing) previewNote(drum, loudness);
  renderCells();
}

function start(cell) {
  stays = true;
  state.selection.clear();
  paint = { isOn: cell.getAttribute('aria-pressed') !== 'true', done: new Set(), bars: barsInScope() };
  change(cell);
}

function finish() {
  if (!paint) return;
  paint = null;
  commit();
  renderControls();
  requestDraw();
}

function onDown(e) {
  const cell = e.target.closest('.pad');
  if (!cell || e.button !== 0) return;
  e.preventDefault(); // no text selection while sliding
  cell.focus({ preventScroll: true });
  if (cell.hasPointerCapture(e.pointerId)) cell.releasePointerCapture(e.pointerId);
  start(cell);
}

function onMove(e) {
  if (!paint) return;
  const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('#padCells .pad');
  if (cell) change(cell);
}

/* arrows move between the squares, and Enter taps one */
function onKey(e) {
  const cell = e.target.closest('.pad');
  const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (!cell || (!move && e.key !== 'Enter')) return;
  e.preventDefault();
  e.stopPropagation();
  if (!move) {
    start(cell);
    return finish();
  }
  const next = $('padCells').children[+cell.dataset.drum + move[0]]?.children[+cell.dataset.step + move[1]];
  if (!next) return;
  cell.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
}

function goToBar(to) {
  bar = to;
  stays = true;
  if (!player.playing) seek(bar * state.project.bpb);
  render();
  requestDraw();
}

function loopBar() {
  const { loop, bpb } = state.project;
  const isOn = !loopsThisBar();
  Object.assign(loop, isOn ? { on: true, a: bar * bpb, b: (bar + 1) * bpb } : { on: false });
  $('bLoop').setAttribute('aria-pressed', isOn);
  commit();
  render();
  if (isOn) play(bar * bpb);
  showStatus(isOn ? 'This bar repeats while you tap. Press Loop bar again to stop repeating.' : 'Loop removed.');
  requestDraw();
}

const plural = (n) => `${n} bar${n === 1 ? '' : 's'}`;

function copy() {
  if (!hitsInBar(currentTrack(), bar).size) return showStatus('This bar is empty. Tap a beat first, then copy it.');
  const bars = scope === 'section' ? barsInScope() : allBars(currentTrack());
  copyBar(currentTrack(), bar, bars);
  commit();
  render();
  showStatus(
    `This bar now plays in ${plural(bars.length)}. ${loopsThisBar() ? 'Press Loop bar to stop repeating and hear them all.' : 'Undo brings the old drums back.'}`,
  );
}

function clear() {
  const bars = barsInScope();
  clearBars(currentTrack(), bars);
  commit();
  render();
  showStatus(`Drums cleared in ${plural(bars.length)}. Undo brings them back.`);
}

function setOpen(open) {
  isOpen = open;
  state.selection.clear();
  if (!open) view.scrollX = bar * state.project.bpb;
  requestDraw();
}

export function initDrumGrid() {
  build();
  listen('padCells', onDown, 'pointerdown');
  listen('padCells', onKey, 'keydown');
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', finish);
  addEventListener('pointercancel', finish);
  listen('padNames', (e) => {
    const { drum } = e.target.dataset;
    if (drum === undefined) return;
    chosenDrum = +drum;
    previewNote(chosenDrum, loudness);
    render();
  });
  listen('padBack', () => goToBar(bar - 1));
  listen('padNext', () => goToBar(bar + 1));
  listen('padCopy', copy);
  listen('padClear', clear);
  listen('padLoop', loopBar);
  listen('padRoll', () => setOpen(false));
  listen('padsOpen', () => setOpen(true));
  listen(
    'padScope',
    (e) => {
      scope = e.target.value;
      renderControls();
    },
    'change',
  );
  listen('padLoud', (e) => (loudness = +e.target.value), 'change');
  on('project-changed', () => isShown() && !paint && render());
  on('transport-changed', () => player.playing || (stays = false));
}
