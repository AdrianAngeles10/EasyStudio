/* Draws the editor. Nothing is redrawn unless something changed or the song is playing. */
import { $ } from '../dom.js';
import { player } from '../playback/player-state.js';
import { playheadBeat } from '../playback/player.js';
import { currentItems, currentTrack, songEnd, state } from '../project/state.js';
import { clipTo } from './canvas-helpers.js';
import { drawBeatLines, drawKeys, drawRows, drawRuler } from './draw-grid.js';
import { drawClips, drawNotes, drawOtherTracks, drawVelocities } from './draw-items.js';
import { drawOverview } from './draw-overview.js';
import { showDrumGrid } from './drum-grid.js';
import { LOOK } from './look.js';
import { showPlayingSection } from './sections-bar.js';
import {
  KEYS_WIDTH,
  OVERVIEW_HEIGHT,
  RULER_HEIGHT,
  beatToX,
  clampScroll,
  gridHeight,
  overviewCanvas,
  overviewCtx,
  requestDraw,
  rollCanvas,
  rollCtx as ctx,
  scrollToNotes,
  view,
} from './view.js';

function followPlayhead(beat) {
  if (!player.playing || !view.follow || view.drag) return;
  const x = beatToX(beat);
  if (x > view.width - 60 || x < KEYS_WIDTH) view.scrollX = beat - 30 / view.zoomX;
}

function drawEmptyMessage(type, bottom) {
  ctx.fillStyle = LOOK.soft;
  ctx.font = '500 15px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    type === 'audio' ? 'No recording here. Undo to bring it back.' : 'Nothing here yet. Click to add a note.',
    (KEYS_WIDTH + view.width) / 2,
    (RULER_HEIGHT + bottom) / 2,
  );
  ctx.textAlign = 'left';
}

function drawSelectionBox({ b0, b1, y0, y1 }) {
  const x = beatToX(b0);
  ctx.fillStyle = LOOK.boxWash;
  ctx.strokeStyle = LOOK.ink;
  ctx.lineWidth = 1.5;
  ctx.fillRect(x, y0, beatToX(b1) - x, y1 - y0);
  ctx.strokeRect(x, y0, beatToX(b1) - x, y1 - y0);
}

function draw() {
  const track = currentTrack();
  const { type } = track;
  const beat = playheadBeat();
  const bottom = RULER_HEIGHT + gridHeight();
  followPlayhead(beat);
  clampScroll();

  ctx.fillStyle = LOOK.ground;
  ctx.fillRect(0, 0, view.width, view.height);
  clipTo(ctx, KEYS_WIDTH, RULER_HEIGHT, view.width - KEYS_WIDTH, bottom - RULER_HEIGHT, () => {
    drawRows(type, bottom);
    drawBeatLines(bottom);
    if (type === 'synth') drawOtherTracks(track);
    if (type === 'audio') drawClips(track, bottom);
    else drawNotes(track, beat, player.playing);
    if (!currentItems().length) drawEmptyMessage(type, bottom);
    if (view.selectionBox) drawSelectionBox(view.selectionBox);
  });
  if (type !== 'audio') drawVelocities(track, bottom);
  drawKeys(track, beat, bottom);
  drawRuler(bottom, beat);
  drawOverview(beat);

  const { bpb } = state.project;
  /* the thin line under the top bar shows how far the song is */
  $('played').style.transform = `scaleX(${Math.min(1, beat / (songEnd() || 1)).toFixed(4)})`;
  showPlayingSection(beat);
  showDrumGrid(beat);
  const place = Math.floor(beat / bpb) + 1 + '.' + (Math.floor(beat % bpb) + 1);
  if ($('pos').textContent !== place) $('pos').textContent = place;
}

function everyFrame() {
  if ((view.needsDraw || player.playing) && view.width > 0) {
    view.needsDraw = false;
    draw();
  }
  requestAnimationFrame(everyFrame);
}

function fitCanvases() {
  const { width, height } = $('rollBox').getBoundingClientRect();
  const ratio = devicePixelRatio || 1;
  const isFirst = !view.width;
  Object.assign(view, { width, height });
  rollCanvas.width = width * ratio;
  rollCanvas.height = height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  overviewCanvas.width = width * ratio;
  overviewCanvas.height = OVERVIEW_HEIGHT * ratio;
  overviewCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (isFirst) scrollToNotes();
  requestDraw();
}

export function startDrawing() {
  const resizing = new ResizeObserver(fitCanvases);
  resizing.observe($('rollBox'));
  everyFrame();
}
