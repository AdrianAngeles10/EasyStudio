/* Ways to begin: open a song, start from a mood, or start empty. They fill the whole window as the start page, and the
   Import button shows the same ones in a small window. */
import { $, listen, showStatus } from '../dom.js';
import { setIdeasOpen } from '../editor/ideas-panel.js';
import { symbol } from '../editor/symbols.js';
import { emit } from '../events.js';
import { STARTERS } from '../music/library.js';
import { createBlankSong, createStarter } from '../project/ideas.js';
import { showProject } from './show-project.js';
import { openWindow } from './open-window.js';

function show(isPage) {
  const dialog = $('start');
  if (dialog.open) return;
  dialog.classList.toggle('page', isPage);
  $('startT').textContent = isPage ? 'Make some music' : 'Import';
  /* what people came for is first, and has the light button */
  if (isPage) $('openWays').before($('newWays'));
  else $('openWays').after($('newWays'));
  $('sLucky').classList.toggle('main', isPage);
  $('sOpen').classList.toggle('main', !isPage);
  openWindow(dialog);
}

export const openStart = () => show(true);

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
  listen('bImport', () => show(false));
  listen('bHome', openStart);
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
