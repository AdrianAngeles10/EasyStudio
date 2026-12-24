/* Everything around the notes: rows, beat lines, keys, ruler and playhead. */
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { player } from '../playback/player-state.js';
import { inKey, isAudible, state } from '../project/state.js';
import { pitchName } from '../util.js';
import { clipTo } from './canvas-helpers.js';
import { LOOK } from './look.js';
import {
  KEYS_WIDTH,
  LOOP_HEIGHT,
  RULER_HEIGHT,
  beatToX,
  gridStep,
  isBlackKey,
  rollCtx as ctx,
  rowHeight,
  rowToY,
  view,
  xToBeat,
  yToRow,
} from './view.js';

export function drawRows(type, bottom) {
  if (type === 'drums')
    DRUM_NAMES.forEach((_, i) => {
      ctx.fillStyle = i % 2 ? LOOK.rowDark : LOOK.rowLight;
      ctx.fillRect(KEYS_WIDTH, rowToY(i), view.width, rowHeight());
    });
  if (type === 'synth')
    for (let pitch = yToRow(RULER_HEIGHT); pitch >= yToRow(bottom); pitch--) {
      ctx.fillStyle = inKey(pitch) ? LOOK.rowLight : LOOK.rowDark;
      ctx.fillRect(KEYS_WIDTH, rowToY(pitch), view.width, view.zoomY - 1);
    }
}

export function drawBeatLines(bottom) {
  const step = gridStep();
  const end = xToBeat(view.width);
  const height = bottom - RULER_HEIGHT;
  if (step * view.zoomX > 7) {
    ctx.fillStyle = LOOK.gridFaint;
    for (let beat = Math.floor(view.scrollX / step) * step; beat < end; beat += step)
      ctx.fillRect(beatToX(beat), RULER_HEIGHT, 1, height);
  }
  for (let beat = Math.floor(view.scrollX); beat < end; beat++) {
    const isBar = beat % state.project.bpb === 0;
    if (!isBar && view.zoomX < 9) continue;
    ctx.fillStyle = isBar ? LOOK.gridBar : LOOK.gridBeat;
    ctx.fillRect(beatToX(beat), RULER_HEIGHT, 1, height);
  }
}

/* the rows to light up: what the person is pressing or dragging, and what is sounding while the song plays */
function litRows(track, beat) {
  const rows = new Set();
  const { drag } = view;
  if (drag?.kind === 'keys') rows.add(drag.row);
  else if (drag?.item && track.type !== 'audio')
    for (const { item } of drag.before.length < 9 ? drag.before : [drag]) rows.add(item.p);
  if (player.playing && isAudible(track))
    for (const n of track.notes) {
      const length = track.type === 'drums' ? 0.2 : n.l;
      if (beat >= n.s && beat < n.s + length && !state.doubtful.has(n.i)) rows.add(n.p);
    }
  return rows;
}

function drawDrumNames(lit, color) {
  DRUM_NAMES.forEach((name, i) => {
    ctx.fillStyle = lit.has(i) ? color : LOOK.panel;
    ctx.fillRect(0, rowToY(i), KEYS_WIDTH, rowHeight());
    ctx.fillStyle = lit.has(i) ? LOOK.onColor : LOOK.ink;
    ctx.font = '500 12px system-ui,sans-serif';
    const words = name.split(' ');
    const middle = rowToY(i) + rowHeight() / 2 + 4;
    words.forEach((word, j) =>
      ctx.fillText(word[0].toUpperCase() + word.slice(1), 7, middle + (j - (words.length - 1) / 2) * 13),
    );
  });
}

function drawPianoKeys(bottom, lit, color) {
  for (let pitch = yToRow(RULER_HEIGHT); pitch >= yToRow(bottom); pitch--) {
    const y = rowToY(pitch);
    const isLit = lit.has(pitch);
    ctx.fillStyle = isLit ? color : isBlackKey(pitch) ? LOOK.keyBlack : LOOK.keyWhite;
    ctx.fillRect(0, y, KEYS_WIDTH, view.zoomY - 1);
    if (isLit || pitch % 12 === 0 || (view.zoomY >= 20 && !isBlackKey(pitch))) {
      ctx.fillStyle = isLit ? LOOK.onColor : LOOK.keyName;
      ctx.font = `${isLit ? 700 : 600} 12px system-ui,sans-serif`;
      ctx.fillText(pitchName(pitch), isLit ? 8 : KEYS_WIDTH - 26, y + view.zoomY / 2 + 4);
    }
  }
}

export function drawKeys(track, beat, bottom) {
  const lit = litRows(track, beat);
  clipTo(ctx, 0, RULER_HEIGHT, KEYS_WIDTH, bottom - RULER_HEIGHT, () => {
    if (track.type === 'drums') drawDrumNames(lit, track.color);
    else if (track.type === 'synth') drawPianoKeys(bottom, lit, track.color);
    else {
      ctx.fillStyle = LOOK.panel;
      ctx.fillRect(0, RULER_HEIGHT, KEYS_WIDTH, view.height);
    }
  });
  /* while a key is held, its whole row glows, to show where that note goes */
  if (view.drag?.kind !== 'keys') return;
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = track.color;
  ctx.fillRect(KEYS_WIDTH, rowToY(view.drag.row), view.width, rowHeight() - 1);
  ctx.globalAlpha = 1;
}

/* the strip along the top: drag to make a loop, click the loop to remove it */
function drawLoop(bottom) {
  const { on, a, b } = state.project.loop;
  const dragging = view.drag?.kind === 'loop' && view.drag.moved;
  ctx.font = '500 12px system-ui,sans-serif';
  if (!on && !dragging) {
    ctx.fillStyle = LOOK.panel;
    ctx.fillRect(KEYS_WIDTH, 0, view.width, LOOP_HEIGHT);
    ctx.fillStyle = LOOK.soft;
    ctx.fillText('Drag here to loop a part', KEYS_WIDTH + 8, LOOP_HEIGHT - 5);
    return;
  }
  const x = beatToX(a);
  const width = (b - a) * view.zoomX;
  ctx.fillStyle = LOOK.panel;
  ctx.fillRect(KEYS_WIDTH, 0, view.width, LOOP_HEIGHT);
  ctx.fillStyle = LOOK.loop;
  ctx.fillRect(x, 0, width, LOOP_HEIGHT);
  ctx.fillStyle = LOOK.loopWash;
  ctx.fillRect(x, RULER_HEIGHT, width, bottom - RULER_HEIGHT);
  ctx.fillStyle = LOOK.onColor;
  const label = width > 150 ? 'Loop   ✕ click to remove' : width > 24 ? '✕' : '';
  ctx.fillText(label, Math.max(x, KEYS_WIDTH) + 9, LOOP_HEIGHT - 5);
}

function drawBarNumbers() {
  const { bpb } = state.project;
  const every = [1, 2, 4, 8, 16, 32].find((n) => n * bpb * view.zoomX > 38) || 64;
  ctx.font = '500 12px system-ui,sans-serif';
  ctx.fillStyle = LOOK.soft;
  for (let bar = Math.floor(view.scrollX / bpb / every) * every; bar * bpb < xToBeat(view.width); bar += every)
    ctx.fillText(bar + 1, beatToX(bar * bpb) + 4, RULER_HEIGHT - 6);
}

export function drawRuler(bottom, beat) {
  const x = beatToX(beat);
  ctx.fillStyle = LOOK.well;
  ctx.fillRect(0, 0, view.width, RULER_HEIGHT);
  clipTo(ctx, KEYS_WIDTH, 0, view.width - KEYS_WIDTH, view.height, () => {
    drawLoop(bottom);
    drawBarNumbers();
    ctx.fillStyle = LOOK.ink;
    ctx.fillRect(x - 1, LOOP_HEIGHT, 2, view.height);
  });
  if (x > KEYS_WIDTH - 7) drawPlayhead(x);
}

/* the handle on top of the playhead */
function drawPlayhead(x) {
  ctx.fillStyle = LOOK.ink;
  ctx.beginPath();
  ctx.moveTo(x - 7, LOOP_HEIGHT + 1);
  ctx.lineTo(x + 7, LOOP_HEIGHT + 1);
  ctx.lineTo(x + 7, LOOP_HEIGHT + 8);
  ctx.lineTo(x, LOOP_HEIGHT + 16);
  ctx.lineTo(x - 7, LOOP_HEIGHT + 8);
  ctx.fill();
}
