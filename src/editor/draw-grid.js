/* Everything around the notes: rows, beat lines, keys, ruler and playhead. */
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { player } from '../playback/player-state.js';
import { inKey, isAudible, state } from '../project/state.js';
import { pitchName } from '../util.js';
import { clipTo, roundedRect } from './canvas-helpers.js';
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
      ctx.fillStyle = i % 2 ? '#222b42' : '#28324c';
      ctx.fillRect(KEYS_WIDTH, rowToY(i), view.width, rowHeight());
    });
  if (type === 'synth')
    for (let pitch = yToRow(RULER_HEIGHT); pitch >= yToRow(bottom); pitch--) {
      ctx.fillStyle = inKey(pitch) ? '#28324c' : '#1e2639';
      ctx.fillRect(KEYS_WIDTH, rowToY(pitch), view.width, view.zoomY - 1);
    }
}

export function drawBeatLines(bottom) {
  const step = gridStep();
  const end = xToBeat(view.width);
  const height = bottom - RULER_HEIGHT;
  if (step * view.zoomX > 7) {
    ctx.fillStyle = '#ffffff0c';
    for (let beat = Math.floor(view.scrollX / step) * step; beat < end; beat += step)
      ctx.fillRect(beatToX(beat), RULER_HEIGHT, 1, height);
  }
  for (let beat = Math.floor(view.scrollX); beat < end; beat++) {
    const isBar = beat % state.project.bpb === 0;
    if (!isBar && view.zoomX < 9) continue;
    ctx.fillStyle = isBar ? '#5a6b9c' : '#ffffff17';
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
    ctx.fillStyle = lit.has(i) ? color : i % 2 ? '#283148' : '#313c58';
    ctx.fillRect(0, rowToY(i), KEYS_WIDTH, rowHeight());
    ctx.fillStyle = lit.has(i) ? '#0d1530' : '#f3f6ff';
    ctx.font = '600 12px system-ui,sans-serif';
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
    ctx.fillStyle = isLit ? color : isBlackKey(pitch) ? '#1b2336' : '#f3f6ff';
    ctx.fillRect(0, y, KEYS_WIDTH, view.zoomY - 1);
    if (isLit || pitch % 12 === 0 || (view.zoomY >= 20 && !isBlackKey(pitch))) {
      ctx.fillStyle = isLit ? '#0d1530' : '#33406a';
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
      ctx.fillStyle = '#283148';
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
  ctx.font = '600 12px system-ui,sans-serif';
  if (!on && !dragging) {
    ctx.fillStyle = '#212a40';
    ctx.fillRect(KEYS_WIDTH, 0, view.width, LOOP_HEIGHT);
    ctx.fillStyle = '#8f9bbd';
    ctx.fillText('Drag here to loop a part', KEYS_WIDTH + 8, LOOP_HEIGHT - 5);
    return;
  }
  const x = beatToX(a);
  const width = (b - a) * view.zoomX;
  ctx.fillStyle = '#212a40';
  ctx.fillRect(KEYS_WIDTH, 0, view.width, LOOP_HEIGHT);
  ctx.fillStyle = '#ffd447';
  roundedRect(ctx, x, 1, width, LOOP_HEIGHT - 2, 5);
  ctx.fill();
  ctx.fillStyle = '#ffd4470e';
  ctx.fillRect(x, RULER_HEIGHT, width, bottom - RULER_HEIGHT);
  ctx.fillStyle = '#0d1530';
  const label = width > 150 ? 'Loop   ✕ click to remove' : width > 24 ? '✕' : '';
  ctx.fillText(label, Math.max(x, KEYS_WIDTH) + 9, LOOP_HEIGHT - 5);
}

function drawBarNumbers() {
  const { bpb } = state.project;
  const every = [1, 2, 4, 8, 16, 32].find((n) => n * bpb * view.zoomX > 38) || 64;
  ctx.font = '600 13px system-ui,sans-serif';
  ctx.fillStyle = '#b4bedb';
  for (let bar = Math.floor(view.scrollX / bpb / every) * every; bar * bpb < xToBeat(view.width); bar += every)
    ctx.fillText(bar + 1, beatToX(bar * bpb) + 4, RULER_HEIGHT - 6);
}

export function drawRuler(bottom, beat) {
  const x = beatToX(beat);
  ctx.fillStyle = '#141a29';
  ctx.fillRect(0, 0, view.width, RULER_HEIGHT);
  clipTo(ctx, KEYS_WIDTH, 0, view.width - KEYS_WIDTH, view.height, () => {
    drawLoop(bottom);
    drawBarNumbers();
    ctx.fillStyle = '#f3f6ff';
    ctx.fillRect(x - 1, LOOP_HEIGHT, 2, view.height);
  });
  if (x > KEYS_WIDTH - 7) drawPlayhead(x);
}

/* the handle on top of the playhead */
function drawPlayhead(x) {
  ctx.fillStyle = '#f3f6ff';
  ctx.beginPath();
  ctx.moveTo(x - 7, LOOP_HEIGHT + 1);
  ctx.lineTo(x + 7, LOOP_HEIGHT + 1);
  ctx.lineTo(x + 7, LOOP_HEIGHT + 8);
  ctx.lineTo(x, LOOP_HEIGHT + 16);
  ctx.lineTo(x - 7, LOOP_HEIGHT + 8);
  ctx.fill();
}
