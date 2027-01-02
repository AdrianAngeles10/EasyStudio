/* The first screen: open a song, start from a mood, or start empty. */
import { $, listen, showStatus } from '../dom.js';
import { setIdeasOpen } from '../editor/ideas-panel.js';
import { symbol } from '../editor/symbols.js';
import { emit } from '../events.js';
import { STARTERS } from '../music/library.js';
import { createBlankSong, createStarter } from '../project/ideas.js';
import { showProject } from './show-project.js';
import { openWindow } from './open-window.js';

export function openStart() {
  openWindow($('start'));
}

function startMood(starter) {
  showProject(createStarter(starter, Math.floor(Math.random() * 2 ** 31)), { fresh: true });
  $('start').close();
  showStatus(`Here is a ${starter.name.toLowerCase()} song. Press play, then change anything you like.`);
}

export function initStartDialog() {
  $('moods').innerHTML = STARTERS.map(
    (s, i) =>
      `<button data-mood="${i}" data-symbol="${s.symbol}" title="${s.bpm} BPM, ${s.beat.toLowerCase()} beat">${s.name}</button>`,
  ).join('');
  for (const tile of $('start').querySelectorAll('[data-symbol]'))
    tile.insertAdjacentHTML('afterbegin', symbol(tile.dataset.symbol));
  listen('bImport', openStart);
  listen('sNo', () => $('start').close());
  listen('sOpen', () => {
    $('start').close();
    emit('open-song', {});
  });
  listen('sSheet', () => {
    $('start').close();
    emit('open-sheet');
  });
  listen('sHum', () => {
    showProject(createBlankSong());
    $('start').close();
    emit('hum', 'melody');
  });
  listen('sLucky', () => startMood(STARTERS[Math.floor(Math.random() * STARTERS.length)]));
  listen('moods', (e) => {
    const button = e.target.closest('[data-mood]');
    if (button) startMood(STARTERS[button.dataset.mood]);
  });
  listen('sBlank', () => {
    showProject(createBlankSong());
    $('start').close();
    setIdeasOpen(true);
    showStatus('Tap some chords on the right to begin, or click in the grid to add notes yourself.');
  });
}
