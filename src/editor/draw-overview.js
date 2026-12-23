/* The strip at the top that shows the whole song. */
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { isAudible, songEnd, state } from '../project/state.js';
import { roundedRect } from './canvas-helpers.js';
import { KEYS_WIDTH, OVERVIEW_HEIGHT, overviewCtx as ctx, view } from './view.js';

function drawTrack(track, y, height, scale) {
  if (track.type === 'audio') {
    for (const c of track.clips) ctx.fillRect(c.s * scale, y + 1, Math.max(1, c.l * scale - 1), height - 2);
    return;
  }
  const pitches = track.notes.map((n) => n.p);
  const low = pitches.reduce((a, b) => Math.min(a, b), 127);
  const high = pitches.reduce((a, b) => Math.max(a, b), 0);
  for (const n of track.notes) {
    const depth = track.type === 'drums' ? n.p / DRUM_NAMES.length : (high - n.p) / (high - low + 1);
    ctx.fillRect(n.s * scale, y + depth * (height - 2), Math.max(1.5, n.l * scale), 2);
  }
}

export function drawOverview(beat) {
  const { tracks, bpb } = state.project;
  const scale = view.width / (songEnd() + bpb);
  const trackHeight = (OVERVIEW_HEIGHT - 6) / tracks.length;
  ctx.fillStyle = '#141a29';
  ctx.fillRect(0, 0, view.width, OVERVIEW_HEIGHT);
  tracks.forEach((track, i) => {
    ctx.globalAlpha = isAudible(track) ? 1 : 0.3;
    ctx.fillStyle = track.color;
    drawTrack(track, 3 + i * trackHeight, trackHeight, scale);
  });
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#f3f6ff';
  ctx.lineWidth = 2;
  const visible = ((view.width - KEYS_WIDTH) / view.zoomX) * scale;
  roundedRect(ctx, view.scrollX * scale + 1, 1, Math.max(8, visible) - 2, OVERVIEW_HEIGHT - 2, 6);
  ctx.stroke();
  ctx.fillStyle = '#f3f6ff';
  ctx.fillRect(beat * scale, 0, 2, OVERVIEW_HEIGHT);
}
