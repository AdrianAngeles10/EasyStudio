/* "Sheet music": the open song written on staves, to look at, print or save as a picture. */
import { $, listen, showStatus } from '../dom.js';
import { player } from '../playback/player-state.js';
import { pause } from '../playback/player.js';
import { state } from '../project/state.js';
import { drawPicture, drawScoreRows } from '../sheet/draw-score.js';
import { writeScore } from '../sheet/write-score.js';
import { escapeHtml } from '../util.js';
import { cleanName, saveFile, savingProblem } from './save-file.js';
import { openWindow } from './open-window.js';

const PAPER = 105; // staff spaces across a printed page
const NARROWEST = 46;
const PIXELS_PER_SPACE = 9; // on the screen
const PICTURE_SCALE = 16;
const MOST_PIXELS = 14000; // browsers refuse pictures that are taller than this

const hidden = new Set(); // ids of the tracks that were unticked

const writable = () => state.project.tracks.filter((track) => track.type !== 'audio' && track.notes.length);
const chosen = () => writable().filter((track) => !hidden.has(track.id));
const score = () => writeScore(state.project, chosen());

function render() {
  const tracks = writable();
  $('scTracks').innerHTML = tracks
    .map(
      (track) =>
        `<label class="check"><input type="checkbox" value="${track.id}"${hidden.has(track.id) ? '' : ' checked'} />${escapeHtml(track.name)}</label>`,
    )
    .join('');
  const isEmpty = !chosen().length;
  $('scPrint').disabled = $('scSave').disabled = isEmpty;
  if (isEmpty) {
    $('scPaper').innerHTML = `<p>${tracks.length ? 'Tick a track to see its notes.' : 'Add some notes first.'}</p>`;
    return;
  }
  const width = Math.max(NARROWEST, Math.min(PAPER + 15, $('scPaper').clientWidth / PIXELS_PER_SPACE));
  $('scPaper').innerHTML = drawScoreRows(score(), width);
}

function open() {
  if (player.playing) pause();
  if (!writable().length) return showStatus('There are no notes to write down yet. Add some first.');
  $('scSay').textContent = '';
  openWindow($('score'));
  render();
  $('scPaper').scrollTop = 0;
}

/* the printed copy is laid out for paper, whatever size the window is */
function print() {
  $('printout').innerHTML = drawScoreRows(score(), PAPER);
  window.print();
}

async function savePicture() {
  $('scSay').textContent = 'Making the picture…';
  $('scSave').disabled = true;
  try {
    const { width, height, svg } = drawPicture(score(), PAPER);
    const scale = Math.min(PICTURE_SCALE, MOST_PIXELS / height);
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([svg(scale)], { type: 'image/svg+xml' }));
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0);
    URL.revokeObjectURL(image.src);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    $('scSay').textContent = await saveFile(png, cleanName(state.project.name) + ' sheet music', 'png');
  } catch (error) {
    console.error(error);
    $('scSay').textContent = savingProblem(error, "The picture couldn't be made. Untick some tracks and try again.");
  }
  $('scSave').disabled = false;
}

export function initScoreDialog() {
  /* pages on claude.ai aren't allowed to print */
  $('scPrint').hidden = !!window.claude?.use;
  listen('bScore', open);
  listen('scNo', () => $('score').close());
  listen('scPrint', print);
  listen('scSave', savePicture);
  listen(
    'scTracks',
    (e) => {
      if (e.target.checked) hidden.delete(+e.target.value);
      else hidden.add(+e.target.value);
      render();
    },
    'change',
  );
  addEventListener('afterprint', () => $('printout').replaceChildren());
  let waiting = 0;
  addEventListener('resize', () => {
    if (!$('score').open) return;
    clearTimeout(waiting);
    waiting = setTimeout(render, 150);
  });
}
