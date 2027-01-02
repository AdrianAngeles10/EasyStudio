/* "Open sheet music": reads photos and screenshots of sheet music and shows what was found before adding it. */
import { $, listen, showStatus } from '../dom.js';
import { renderPanels } from '../editor/panels.js';
import { scrollToNotes } from '../editor/view.js';
import { on } from '../events.js';
import { player } from '../playback/player-state.js';
import { matchTempo, pause, previewNotes, stopPreview } from '../playback/player.js';
import { addSong } from '../project/combine.js';
import { commit } from '../project/history.js';
import { buildSheetProject } from '../project/sheet-project.js';
import { state } from '../project/state.js';
import { readScore } from '../sheet/read-score.js';
import { readSheet } from '../sheet/read-sheet.js';
import { clamp, withoutEnding } from '../util.js';
import { showProject } from './show-project.js';
import { openWindow } from './open-window.js';

const LARGEST = 4000; // pixels along the longer side
const PREVIEW_WIDTH = 1100;
const SLOWEST = 30;
const FASTEST = 300;

let pages = []; // { image, staves }: every picture that was read, in order
let result = null; // the notes in all of them together
let songName = '';
let busy = false;
let stopRequested = false;

const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
export const isSheet = (file) => file.type.startsWith('image/') || isPdf(file);

function showError(message) {
  $('shErr').hidden = !message;
  $('shErr').textContent = message || '';
}

function showProgress(message, share) {
  $('shStage').textContent = message;
  $('shProg').firstChild.style.width = share * 100 + '%';
}

/* shows only what belongs to this moment: choosing, reading or looking at the result */
function showPhase() {
  const isDone = !!result && !busy;
  $('shDrop').hidden = busy || isDone;
  $('shWork').hidden = !busy;
  $('shResult').hidden = !isDone;
  $('shMore').hidden = $('shAgain').hidden = $('shGo').hidden = !isDone;
  $('shGo').textContent = $('shAdd').checked ? 'Add to this song' : 'Open as a new song';
  $('shSpeedRow').hidden = $('shAdd').checked;
}

function startOver() {
  pages = [];
  result = null;
  showError('');
  showPhase();
}

function openSheet({ files, add } = {}) {
  if (busy) return;
  if (player.playing) pause();
  if ($('start').open) $('start').close();
  startOver();
  $(add ? 'shAdd' : 'shNew').checked = true;
  $('shSpeed').value = 100;
  $('sheetT').textContent = 'Open sheet music';
  openWindow($('sheet'));
  if (files) readFiles(files);
}

/* ---- reading ---- */

async function loadImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LARGEST / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; // behind pictures with a see-through background
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

async function readFiles(list) {
  const files = [...list];
  if (!files.length || busy) return;
  showError('');
  if (files.some(isPdf))
    return showError(
      "PDFs can't be opened directly. Open the PDF, take a screenshot of the page, and choose that instead. On Windows, press Windows + Shift + S.",
    );
  busy = true;
  stopRequested = false;
  showPhase();
  const problems = [];
  try {
    for (const [i, file] of files.entries()) {
      const tell = (message, share) =>
        showProgress(
          files.length > 1 ? `Page ${i + 1} of ${files.length}: ${message}` : message,
          (i + share) / files.length,
        );
      tell('Opening the picture…', 0.02);
      let image;
      try {
        image = await loadImage(file);
      } catch {
        problems.push(`${file.name} couldn't be opened. Try a JPG or PNG.`);
        continue;
      }
      const pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height);
      const staves = await readSheet(pixels, tell, () => stopRequested);
      if (!staves) break;
      if (!staves.length)
        problems.push(
          `No staff lines found in ${file.name}. Use a sharp, straight picture where the five lines are easy to see.`,
        );
      else {
        if (!pages.length) {
          songName = withoutEnding(file.name);
          $('shName').value = $('shName').placeholder = songName;
        }
        pages.push({ image, staves });
      }
    }
    if (pages.length && !stopRequested) {
      result = readScore(pages.map((page) => page.staves));
      if (!result.parts.some((notes) => notes.length)) {
        problems.push('No notes found. Get closer, so that the notes fill the picture.');
        pages = [];
        result = null;
      }
    }
  } catch (error) {
    console.error(error);
    problems.push('Something went wrong while reading. Try one page at a time.');
  }
  busy = false;
  if (stopRequested) return $('sheet').close();
  if (result) showResult();
  showPhase();
  showError(problems.join(' '));
}

/* ---- the result ---- */

function showResult() {
  const { parts, bars } = result;
  const count = parts.flat().length;
  const doubtful = bars.filter((bar) => !bar.fits).length;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  $('shSay').textContent =
    `Found ${plural(count, 'note')} in ${plural(bars.length, 'bar')}. ` +
    (doubtful
      ? `${plural(doubtful, 'bar')} didn't add up, marked yellow. Check ${doubtful === 1 ? 'it' : 'those'} first.`
      : 'Every bar adds up.');
  $('shRepeatRow').hidden = !bars.some((bar) => bar.ends);
  $('shPages').replaceChildren(...pages.map(drawPage));
}

/* the picture with a dot on every note that was found */
function drawPage({ image, staves }) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, PREVIEW_WIDTH / image.width);
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const spot = (staff, x, y) => {
    const [u, v] = staff.toPage(x, y);
    return [u * canvas.width, v * canvas.height];
  };
  const { parts, bars } = result;
  const colors = ['#1769d1', '#c2410c', '#15803d', '#a21caf', '#0f766e', '#854d0e'];

  ctx.fillStyle = 'rgba(255, 196, 0, 0.35)';
  for (const { place, fits } of bars) {
    if (fits || !staves.includes(place.staves[0])) continue;
    const top = place.staves[0];
    const bottom = place.staves[place.staves.length - 1];
    const left = Math.max(20, place.from);
    const right = isFinite(place.to) ? place.to : left + 100;
    const corners = [spot(top, left, 48), spot(top, right, 48), spot(bottom, right, 96), spot(bottom, left, 96)];
    ctx.beginPath();
    corners.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.fill();
  }
  parts.forEach((notes, i) => {
    ctx.fillStyle = colors[i % colors.length];
    for (const note of notes.flatMap((n) => [n, ...(n.also ?? [])])) {
      if (!staves.includes(note.staff)) continue;
      const [x, y] = spot(note.staff, note.x, note.y);
      const [, lower] = spot(note.staff, note.x, note.y + 8);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.5, (lower - y) * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Your sheet music with a dot on every note that was found');
  return canvas;
}

const chosenSpeed = () => clamp(Math.round(+$('shSpeed').value) || 100, SLOWEST, FASTEST);

const build = () =>
  buildSheetProject(result, {
    name: $('shName').value.trim() || songName,
    bpm: chosenSpeed(),
    repeats: $('shRepeat').checked,
  });

function hear() {
  const speed = chosenSpeed() / ($('shAdd').checked ? chosenSpeed() : state.project.bpm);
  const notes = build().tracks.flatMap((track) => track.notes);
  previewNotes(notes.map((n) => ({ ...n, s: n.s / speed, l: n.l / speed, v: n.v * 0.8 })), 'synth', 'piano'); // prettier-ignore
}

function finish() {
  stopPreview();
  const song = build();
  const count = song.tracks.reduce((sum, track) => sum + track.notes.length, 0);
  if ($('shAdd').checked) {
    /* sheet music has no speed of its own, so it takes the song's */
    song.bpm = song.sources[0].bpm = state.project.bpm;
    const roles = [...new Set(song.tracks.map((track) => track.role))];
    const place = { start: 'start', end: 'end' }[$('shPlace').value];
    const tracks = addSong(song, { place, matchKey: false, parts: roles });
    state.trackId = tracks[0].id;
    state.selection.clear();
    commit();
    renderPanels();
    scrollToNotes();
    matchTempo();
  } else showProject(song);
  $('sheet').close();
  showStatus(
    `${count} notes added from your sheet music. Press play and compare. Change the speed with BPM at the top.`,
  );
}

function initDrop() {
  const box = $('shDrop');
  const mark = (over) => box.classList.toggle('over', over);
  box.addEventListener('dragenter', () => mark(true));
  box.addEventListener('dragleave', () => mark(false));
  box.addEventListener('drop', () => mark(false));
}

export function initSheetDialog() {
  on('open-sheet', openSheet);
  for (const id of ['shFile', 'shFile2'])
    listen(
      id,
      (e) => {
        readFiles(e.target.files);
        e.target.value = '';
      },
      'change',
    );
  listen('shAgain', () => {
    stopPreview();
    startOver();
  });
  listen('shHear', hear);
  listen('shGo', finish);
  listen('shName', (e) => e.key === 'Enter' && finish(), 'keydown');
  for (const id of ['shNew', 'shAdd']) listen(id, showPhase, 'change');
  listen('shNo', () => {
    if (busy) stopRequested = true;
    else $('sheet').close();
  });
  listen(
    'sheet',
    (e) => {
      if (!busy) return;
      e.preventDefault();
      stopRequested = true;
    },
    'cancel',
  );
  listen('sheet', stopPreview, 'close');
  initDrop();
}
