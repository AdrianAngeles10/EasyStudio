/* The notes, beats and recording clips themselves, and the loudness lane under them. */
import { isAudible, sourceOf, state } from '../project/state.js';
import { pitchName } from '../util.js';
import { clipTo, roundedRect, tint } from './canvas-helpers.js';
import {
  KEYS_WIDTH,
  RULER_HEIGHT,
  VELOCITY_HEIGHT,
  beatToX,
  rollCtx as ctx,
  rowHeight,
  rowToY,
  view,
  xToBeat,
} from './view.js';

const PEAKS_PER_SECOND = 200;

/* the other tracks' notes, faintly, so parts can be lined up with each other */
export function drawOtherTracks(current) {
  for (const track of state.project.tracks) {
    if (track === current || track.type !== 'synth' || !isAudible(track)) continue;
    ctx.fillStyle = track.color + '38';
    for (const n of track.notes) {
      const x = beatToX(n.s);
      const w = n.l * view.zoomX;
      if (x + w > KEYS_WIDTH && x < view.width) ctx.fillRect(x, rowToY(n.p) + 1, Math.max(2, w - 1), view.zoomY - 3);
    }
  }
}

function drawCross(x, y, size) {
  ctx.strokeStyle = '#f3f6ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - size, y - size);
  ctx.lineTo(x + size, y + size);
  ctx.moveTo(x + size, y - size);
  ctx.lineTo(x - size, y + size);
  ctx.stroke();
}

function drawNote(track, n, beat, playing) {
  const isDrum = track.type === 'drums';
  const x = beatToX(n.s);
  const y = rowToY(n.p);
  const h = rowHeight();
  const w = isDrum ? Math.max(8, Math.min(h * 0.8, 0.25 * view.zoomX - 2)) : Math.max(3, n.l * view.zoomX - 1);
  if (x + w < KEYS_WIDTH || x > view.width) return;

  const outline = () => {
    const size = Math.min(w, h - 10);
    if (isDrum) roundedRect(ctx, x + 1, y + (h - size) / 2, w, size, 6);
    else roundedRect(ctx, x, y + 0.5, w, h - 2, 5);
  };
  const sounding = playing && beat >= n.s && beat < n.s + n.l;
  ctx.fillStyle = tint(track.color, sounding ? 0.55 : (n.v - 1) * 0.45);
  outline();

  if (state.doubtful.has(n.i)) {
    ctx.globalAlpha = 0.28;
    ctx.fill();
    ctx.globalAlpha = 1;
    drawCross(x + Math.min(w / 2, 9), y + h / 2, Math.min(5, h / 2 - 2));
    return;
  }
  ctx.fill();
  if (!isDrum && h > 9) {
    ctx.fillStyle = '#ffffff55';
    roundedRect(ctx, x + 3, y + 2.5, Math.max(1, w - 6), 2, 1);
    ctx.fill();
  }
  if (state.selection.has(n.i)) {
    outline();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  if (!isDrum && view.zoomY >= 14 && w > 30) {
    ctx.fillStyle = '#0d1530';
    ctx.font = '600 11px system-ui,sans-serif';
    ctx.fillText(pitchName(n.p), x + 6, y + h / 2 + 4);
  }
}

export function drawNotes(track, beat, playing) {
  for (const n of track.notes) drawNote(track, n, beat, playing);
}

function drawWaveform(track, clip, middle, height) {
  const { peaks } = state.recordings.get(track.source);
  const peaksPerBeat = (PEAKS_PER_SECOND * 60) / sourceOf(track).bpm;
  const from = Math.max(KEYS_WIDTH, beatToX(clip.s));
  const to = Math.min(view.width, beatToX(clip.s + clip.l));
  if (to <= from) return;
  ctx.globalAlpha = clip.m ? 0.25 : 1;
  ctx.beginPath();
  for (let x = from; x < to; x++) {
    const start = (clip.o + xToBeat(x) - clip.s) * peaksPerBeat;
    const first = Math.floor(start);
    const last = Math.max(first + 1, Math.floor(start + peaksPerBeat / view.zoomX));
    let loudest = 0;
    for (let i = first; i < last; i++) loudest = Math.max(loudest, peaks[i] || 0);
    const size = Math.min(1, loudest * clip.g) * height + 0.5;
    ctx.rect(x, middle - size, 1, size * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawClips(track, bottom) {
  const middle = (RULER_HEIGHT + bottom) / 2;
  const height = (bottom - RULER_HEIGHT) / 2 - 22;
  for (const clip of track.clips) {
    const selected = state.selection.has(clip.i);
    roundedRect(ctx, beatToX(clip.s) + 0.5, RULER_HEIGHT + 10, clip.l * view.zoomX - 1, bottom - RULER_HEIGHT - 20, 10);
    ctx.fillStyle = selected ? '#465379' : '#313c58';
    ctx.fill();
    if (!selected) continue;
    ctx.strokeStyle = '#f3f6ff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (state.recordings.has(track.source)) {
    ctx.fillStyle = track.color;
    for (const clip of track.clips) drawWaveform(track, clip, middle, height);
  }
  ctx.fillStyle = '#f3f6ff';
  ctx.font = '600 13px system-ui,sans-serif';
  for (const clip of track.clips) if (clip.m) ctx.fillText('Muted', beatToX(clip.s) + 10, RULER_HEIGHT + 30);
}

export function drawVelocities(track, bottom) {
  ctx.fillStyle = '#141a29';
  ctx.fillRect(0, bottom, view.width, VELOCITY_HEIGHT);
  clipTo(ctx, KEYS_WIDTH, bottom, view.width - KEYS_WIDTH, VELOCITY_HEIGHT, () => {
    for (const n of track.notes) {
      const x = beatToX(n.s);
      const h = n.v * (VELOCITY_HEIGHT - 12);
      if (x < KEYS_WIDTH - 8 || x > view.width) continue;
      ctx.fillStyle = state.selection.has(n.i) ? '#fff' : track.color;
      ctx.fillRect(x, view.height - 2 - h, 3, h);
      ctx.beginPath();
      ctx.arc(x + 1.5, view.height - 2 - h, 4, 0, 7);
      ctx.fill();
    }
  });
  ctx.fillStyle = '#b4bedb';
  ctx.font = '500 12px system-ui,sans-serif';
  ctx.fillText('Loud', 10, bottom + 18);
  ctx.fillText('Quiet', 10, view.height - 8);
}
