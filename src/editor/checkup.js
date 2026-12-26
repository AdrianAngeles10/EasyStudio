/* The "What sounds off?" panel: lists the problems findProblems() sees, each with a button that fixes it. */
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { measureLevels } from '../playback/measure-levels.js';
import { player } from '../playback/player-state.js';
import { restartIfPlaying, seek } from '../playback/player.js';
import { findProblems } from '../project/check-song.js';
import { commit } from '../project/history.js';
import { state } from '../project/state.js';
import { escapeHtml } from '../util.js';
import { setIdeasOpen } from './ideas-panel.js';
import { renderPanels, renderToolbar } from './panels.js';
import { KEYS_WIDTH, beatToX, requestDraw, scrollToPitches, view } from './view.js';

const CHECK_DELAY = 700;
const MOST_ROUNDS = 25; // fixing one thing can uncover another

let problems = [];
let run = 0;
let timer = null;

function render() {
  const cards = problems.map(
    (p, i) => `<div class="problem">
      <b>${escapeHtml(p.title)}</b><p>${escapeHtml(p.why)}</p>
      <button class="main" data-fix="${i}">${escapeHtml(p.button)}</button>
      <button data-show="${i}">Show me</button>
    </div>`,
  );
  const hasNotes = state.project.tracks.some((t) => t.notes.length);
  $('checkBody').innerHTML = problems.length
    ? `<p>These are suggestions. If you like how it sounds, leave it.</p>${cards.join('')}
       ${problems.length > 1 ? '<button class="helps" id="fixAll">Fix all of them</button>' : ''}`
    : hasNotes
      ? `<h3>Nothing sounds off</h3><p>I checked for wrong notes, clashes, tracks that are too loud or too quiet, bad timing,
         muddy low notes and tunes that are too busy.</p>`
      : '<h3>Nothing to check yet</h3><p>Add some music first.</p>';
}

async function check() {
  const mine = ++run;
  if (!problems.length) $('checkBody').innerHTML = '<p>Listening to your song…</p>';
  const levels = await measureLevels();
  if (mine !== run || $('check').hidden) return;
  problems = findProblems(levels);
  render();
}

function apply(message) {
  state.selection.clear();
  commit();
  renderPanels();
  restartIfPlaying();
  showStatus(message + ' Undo brings the old version back.');
}

function showProblem({ track, notes }) {
  state.trackId = track.id;
  state.selection = new Set(notes.map((n) => n.i));
  if (notes.length) {
    const first = Math.min(...notes.map((n) => n.s));
    const x = beatToX(first);
    if (x < KEYS_WIDTH || x > view.width - 80) view.scrollX = Math.max(0, first - 2);
    if (track.type === 'drums' && !player.playing) seek(first); // the drum grid shows the bar with the playhead
    if (track.type === 'synth') scrollToPitches(notes.filter((n) => n.s < first + 8).map((n) => n.p));
  }
  renderPanels();
  renderToolbar();
  requestDraw();
  showStatus(
    notes.length
      ? `The notes it means are selected in ${track.name}.`
      : `${track.name} is selected. Its Volume slider is at the bottom.`,
  );
}

async function fixAll() {
  let count = 0;
  let levels = await measureLevels();
  for (let round = 0; round < MOST_ROUNDS; round++) {
    const [next] = findProblems(levels);
    if (!next) break;
    next.fix();
    count++;
    if (!next.notes.length) levels = await measureLevels();
  }
  apply(count === 1 ? '1 thing fixed.' : `${count} things fixed.`);
}

export function setCheckOpen(open) {
  if (open) setIdeasOpen(false);
  $('check').hidden = !open;
  $('bCheck').setAttribute('aria-expanded', open);
  $('bCheck').setAttribute('aria-pressed', open);
  problems = [];
  if (open) check();
}

export function initCheckup() {
  listen('bCheck', () => setCheckOpen($('check').hidden));
  listen('kNo', () => setCheckOpen(false));
  listen('bIdeas', () => $('ideas').hidden || setCheckOpen(false));
  listen('checkBody', (e) => {
    const { fix, show } = e.target.dataset;
    if (show) showProblem(problems[show]);
    if (e.target.id === 'fixAll') fixAll();
    if (!fix) return;
    const problem = problems[fix];
    problem.fix();
    apply(problem.title + ': fixed.');
  });
  on('project-changed', () => {
    if ($('check').hidden) return;
    run++; // whatever is being listened to now is out of date
    for (const button of $('checkBody').querySelectorAll('button')) button.disabled = true;
    clearTimeout(timer);
    timer = setTimeout(check, CHECK_DELAY);
  });
}
