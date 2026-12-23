import { DRUM_NAMES } from '../audio/drum-kits.js';
import { $ } from '../dom.js';
import { currentTrack, songEnd, state } from '../project/state.js';
import { clamp } from '../util.js';

/* what part of the song is on screen, and what the pointer is doing to it */
export const view = {
  width: 0,
  height: 0,
  scrollX: 0, // in beats
  scrollY: 0, // in pixels
  zoomX: 46, // pixels per beat
  zoomY: 15, // pixels per note row
  needsDraw: true,
  follow: true, // keep the playhead in sight while playing
  selectionBox: null,
  drag: null,
};

export const rollCanvas = $('roll'),
  overviewCanvas = $('over'),
  rollCtx = rollCanvas.getContext('2d'),
  overviewCtx = overviewCanvas.getContext('2d');

export const OVERVIEW_HEIGHT = 44,
  KEYS_WIDTH = 54,
  LOOP_HEIGHT = 18, // the strip at the top of the ruler
  RULER_HEIGHT = 42,
  VELOCITY_HEIGHT = 58,
  PITCH_BAR_HEIGHT = 64;

/* pixels per beat */
export const SHORTEST_ZOOM = 4,
  LONGEST_ZOOM = 260;

export const requestDraw = () => (view.needsDraw = true);

export const isBlackKey = (p) => [1, 3, 6, 8, 10].includes(p % 12);

export const gridHeight = () => view.height - RULER_HEIGHT - (currentTrack().type === 'audio' ? 0 : VELOCITY_HEIGHT);

export const rowHeight = () =>
  currentTrack().type === 'drums' ? Math.min(54, gridHeight() / DRUM_NAMES.length) : view.zoomY;

export const beatToX = (b) => KEYS_WIDTH + (b - view.scrollX) * view.zoomX,
  xToBeat = (x) => view.scrollX + (x - KEYS_WIDTH) / view.zoomX;

export const rowToY = (p) =>
  currentTrack().type === 'drums'
    ? RULER_HEIGHT + p * rowHeight()
    : RULER_HEIGHT + (108 - p) * view.zoomY - view.scrollY;

export const yToRow = (y) =>
  currentTrack().type === 'drums'
    ? clamp(Math.floor((y - RULER_HEIGHT) / rowHeight()), 0, DRUM_NAMES.length - 1)
    : clamp(108 - Math.floor((y - RULER_HEIGHT + view.scrollY) / view.zoomY), 21, 108);

export function clampScroll() {
  view.scrollX = clamp(
    view.scrollX,
    0,
    Math.max(0, songEnd() + state.project.bpb * 4 - ((view.width - KEYS_WIDTH) / view.zoomX) * 0.5),
  );
  view.scrollY = clamp(view.scrollY, 0, Math.max(0, 88 * view.zoomY - gridHeight()));
}

export function scrollToNotes() {
  const t = currentTrack();
  if (t.type !== 'synth') return;
  const ps = t.notes.map((n) => n.p).sort((a, b) => a - b),
    m = ps.length ? ps[ps.length >> 1] : 66;
  view.scrollY = (108 - m) * view.zoomY - gridHeight() / 2;
  clampScroll();
}

/* scrolls just far enough to show these notes, clear of the buttons that float over the bottom of the grid */
export function scrollToPitches(pitches) {
  const top = (108 - Math.max(...pitches)) * view.zoomY;
  const bottom = (109 - Math.min(...pitches)) * view.zoomY + PITCH_BAR_HEIGHT;
  if (bottom > view.scrollY + gridHeight()) view.scrollY = bottom - gridHeight();
  if (top < view.scrollY) view.scrollY = top;
  clampScroll();
  requestDraw();
}

/* the snap setting in beats, or 0 when it is off */
export const snapStep = () => +$('snap').value;

export const gridStep = () => snapStep() || 0.25;

/* snaps to the start of the grid cell, or to the nearest line */
export const snapBeat = (beat, nearest) => {
  const step = snapStep();
  if (!step) return beat;
  return (nearest ? Math.round(beat / step) : Math.floor(beat / step + 1e-6)) * step;
};

export function zoomTime(k, x = view.width / 2) {
  const b = xToBeat(x);
  view.zoomX = clamp(view.zoomX * k, SHORTEST_ZOOM, LONGEST_ZOOM);
  view.scrollX = b - (x - KEYS_WIDTH) / view.zoomX;
  requestDraw();
}
