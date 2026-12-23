/* Mouse, pen and touch on the piano roll. Pressing starts a drag, and each kind of drag has its own move handler. */
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { $, showStatus } from '../dom.js';
import { player } from '../playback/player-state.js';
import { play, previewNote, restartIfPlaying, seek } from '../playback/player.js';
import { commit } from '../project/history.js';
import {
  HIGHEST_PITCH,
  LOWEST_PITCH,
  createNote,
  currentItems,
  currentTrack,
  helpfulPitch,
  recordingBeats,
  selectedItems,
  songEnd,
  state,
} from '../project/state.js';
import { clamp } from '../util.js';
import { updateCleanPreview } from './clean-filter.js';
import { renderToolbar } from './panels.js';
import {
  KEYS_WIDTH,
  LONGEST_ZOOM,
  LOOP_HEIGHT,
  RULER_HEIGHT,
  SHORTEST_ZOOM,
  VELOCITY_HEIGHT,
  beatToX,
  gridHeight,
  overviewCanvas,
  requestDraw,
  rollCanvas,
  rowHeight,
  rowToY,
  snapBeat,
  snapStep,
  view,
  xToBeat,
  yToRow,
  zoomTime,
} from './view.js';

const HANDLE = 9; // pixels near an edge that grab it
const MOVED = 4; // pixels a press may wander and still count as a click
const SHORTEST = 0.05; // beats

const touches = new Map();
let pinch = null;

const gridBottom = () => RULER_HEIGHT + gridHeight();
const isAudio = () => currentTrack().type === 'audio';
const isDrums = () => currentTrack().type === 'drums';

function pointerPosition(e) {
  const box = rollCanvas.getBoundingClientRect();
  return [e.clientX - box.left, e.clientY - box.top];
}

/* ---- what is under the pointer ---- */

function drawnLength(n) {
  if (isDrums()) return Math.max(10, Math.min(rowHeight() * 0.8, 0.25 * view.zoomX)) / view.zoomX;
  return Math.max(n.l, 6 / view.zoomX);
}

/* the topmost note or clip, which is the last one drawn */
function itemAt(x, y) {
  const beat = xToBeat(x);
  if (isAudio()) return currentItems().findLast((clip) => beat >= clip.s && beat <= clip.s + clip.l);
  const row = yToRow(y);
  return currentItems().findLast((n) => n.p === row && beat >= n.s - 1 / view.zoomX && beat <= n.s + drawnLength(n));
}

/* which end of the item the pointer is on, if any. Only clips can be trimmed from the left */
function edgeAt(item, x) {
  if (isDrums()) return null;
  if (x > beatToX(item.s + item.l) - Math.min(HANDLE, (item.l * view.zoomX) / 3)) return 'right';
  return isAudio() && x < beatToX(item.s) + HANDLE ? 'left' : null;
}

function cursorAt(x, y) {
  if (y < RULER_HEIGHT || x < KEYS_WIDTH) return 'pointer';
  if (y > gridBottom()) return 'ns-resize';
  const item = y < gridBottom() && itemAt(x, y);
  if (!item) return state.tool === 'draw' && !isAudio() ? 'cell' : 'crosshair';
  if (state.tool === 'erase') return 'not-allowed';
  return edgeAt(item, x) ? 'ew-resize' : 'grab';
}

/* ---- changes ---- */

function removeItem(item) {
  const items = currentItems();
  const i = items.indexOf(item);
  if (i >= 0) items.splice(i, 1);
  state.selection.delete(item.i);
  requestDraw();
}

/* sets the loudness of the nearest note, and of any that start with it */
function setVelocityAt(x, y) {
  let nearest = [];
  let distance = 7;
  for (const n of state.selection.size > 1 ? selectedItems() : currentTrack().notes) {
    const d = Math.abs(beatToX(n.s) + 1.5 - x);
    if (d < distance - 0.01) {
      distance = d;
      nearest = [n];
    } else if (Math.abs(d - distance) < 0.01) nearest.push(n);
  }
  const velocity = clamp((view.height - 2 - y) / (VELOCITY_HEIGHT - 12), SHORTEST, 1);
  nearest.forEach((n) => (n.v = velocity));
  if (nearest.length) state.noteVelocity = velocity;
  requestDraw();
}

/* ---- dragging ----
   A drag remembers where it started. "before" holds a copy of every item as it was, so each move is worked out from the
   start and rounding never adds up. */

const rememberItems = (items) => items.map((item) => ({ item, ...item }));
const grabbed = (drag) => drag.before.find((b) => b.item === drag.item);

const onMove = {
  pan(drag, { x, y }) {
    view.scrollX = drag.scrollX - (x - drag.x) / view.zoomX;
    view.scrollY = drag.scrollY - (y - drag.y);
    view.follow = false;
  },

  seek(drag, { beat }) {
    player.position = Math.max(0, snapBeat(beat, true));
    if (!player.playing) return;
    player.startBeat = player.scheduledBeat = player.position;
    player.startTime = player.context.currentTime;
  },

  loop(drag, { x, beat }) {
    if (!drag.moved && Math.abs(x - drag.x) < MOVED) return;
    drag.moved = true;
    const { loop } = state.project;
    if (drag.length) {
      loop.a = Math.max(0, snapBeat(drag.a + beat - drag.beat, true));
      loop.b = loop.a + drag.length;
      return;
    }
    const end = Math.max(0, snapBeat(beat, true));
    loop.a = Math.min(end, drag.from);
    loop.b = Math.max(end, drag.from);
  },

  velocity(drag, { x, y }) {
    setVelocityAt(x, y);
  },

  keys(drag, { y }) {
    if (yToRow(y) === drag.row) return;
    drag.row = yToRow(y);
    previewNote(drag.row);
  },

  erase(drag, { x, y }) {
    const item = y > RULER_HEIGHT && y < gridBottom() && itemAt(x, y);
    if (item) removeItem(item);
  },

  select(drag, { beat, y }) {
    const box = {
      b0: Math.min(beat, drag.beat),
      b1: Math.max(beat, drag.beat),
      y0: Math.min(y, drag.y),
      y1: Math.max(y, drag.y),
    };
    const inside = (item) => {
      const end = item.s + (isDrums() ? 0.2 : item.l);
      if (item.s >= box.b1 || end <= box.b0) return false;
      return isAudio() || (rowToY(item.p) < box.y1 && rowToY(item.p) + rowHeight() > box.y0);
    };
    view.selectionBox = box;
    state.selection = new Set(drag.keep);
    for (const item of currentItems()) if (inside(item)) state.selection.add(item.i);
  },

  move(drag, { beat, y }) {
    const step = snapStep();
    let beats = beat - drag.beat;
    if (step) beats = Math.round(beats / step) * step;
    if (drag.isNew) beats = Math.max(0, snapBeat(beat)) - grabbed(drag).s;
    beats = Math.max(-Math.min(...drag.before.map((b) => b.s)), beats);
    for (const b of drag.before) b.item.s = b.s + beats;
    if (isAudio()) return;

    const pitches = drag.before.map((b) => b.p);
    const [lowest, highest] = isDrums() ? [0, DRUM_NAMES.length - 1] : [LOWEST_PITCH, HIGHEST_PITCH];
    const rows = clamp(yToRow(y) - drag.row, lowest - Math.min(...pitches), highest - Math.max(...pitches));
    for (const b of drag.before) b.item.p = b.p + rows;
    if (drag.before.length === 1 && rows && !isDrums()) drag.item.p = helpfulPitch(drag.item.p);
    if (drag.item.p !== drag.heard) {
      drag.heard = drag.item.p;
      if (!player.playing) previewNote(drag.item.p, drag.item.v);
    }
    if (y < RULER_HEIGHT + 12) view.scrollY -= 6;
    if (y > gridBottom() - 12) view.scrollY += 6;
  },

  right(drag, { beat }) {
    const step = snapStep();
    const start = grabbed(drag);
    const wanted = step ? Math.max(step, Math.round((beat - start.s) / step) * step) : beat - start.s;
    const change = Math.max(SHORTEST, wanted) - start.l;
    for (const b of drag.before) b.item.l = Math.max(SHORTEST, b.l + change);
    if (!isAudio()) state.noteLength = drag.item.l;
    else for (const b of drag.before) b.item.l = Math.min(b.item.l, (recordingBeats(currentTrack()) || Infinity) - b.o);
  },

  left(drag, { beat }) {
    const start = grabbed(drag);
    const wanted = clamp(snapBeat(beat, true) - start.s, -Math.min(start.o, start.s), start.l - 0.1);
    for (const b of drag.before) {
      const change = clamp(wanted, -Math.min(b.o, b.s), b.l - 0.1);
      b.item.s = b.s + change;
      b.item.o = b.o + change;
      b.item.l = b.l - change;
    }
  },
};

const changesClips = new Set(['move', 'left', 'right', 'erase']);

/* a drag sets the loop, a click on it removes it */
function finishLoop(drag) {
  const { loop, bpb } = state.project;
  if (drag.moved) {
    if (loop.b - loop.a < 0.05) loop.b = loop.a + bpb;
    loop.on = true;
    showStatus('This part now repeats. Click the yellow bar to remove the loop.');
  } else if (drag.length) {
    loop.on = false;
    showStatus('Loop removed. Drag along the top to make a new one.');
  } else showStatus('Drag along this strip to choose a part that repeats.');
  $('bLoop').setAttribute('aria-pressed', loop.on);
  restartIfPlaying();
}

/* the Clean filter leaves notes alone once the person has changed them by hand */
function markAsEdited({ before }) {
  if (!before || before.length > 8) return;
  for (const b of before) if (b.item.s !== b.s || b.item.p !== b.p || b.item.l !== b.l) b.item.u = 1;
}

function endDrag(e) {
  touches.delete(e.pointerId);
  if (pinch) {
    if (!touches.size) pinch = null;
    return;
  }
  const { drag } = view;
  if (!drag) return;
  view.drag = view.selectionBox = null;
  if (drag.kind === 'seek' && player.playing) play(player.position);
  if (drag.kind === 'loop') finishLoop(drag);
  if (isAudio() && changesClips.has(drag.kind)) restartIfPlaying();
  markAsEdited(drag);
  commit();
  renderToolbar();
  if (state.cleaning) updateCleanPreview();
  requestDraw();
}

/* ---- pressing ---- */

/* the ends of the loop resize it, the middle moves it, and anywhere else starts a new one */
function startLoopDrag(x) {
  const { on, a, b } = state.project.loop;
  const beat = xToBeat(x);
  const drag = { kind: 'loop', x, beat };
  if (on && Math.abs(beatToX(a) - x) < HANDLE / 2) return { ...drag, from: b };
  if (on && Math.abs(beatToX(b) - x) < HANDLE / 2) return { ...drag, from: a };
  if (on && beat > a && beat < b) return { ...drag, a, length: b - a };
  return { ...drag, from: Math.max(0, snapBeat(beat, true)) };
}

function startItemDrag(item, x, y) {
  if (!state.selection.has(item.i)) state.selection = new Set([item.i]);
  if (!isAudio()) {
    state.noteLength = item.l;
    state.noteVelocity = item.v;
    if (!player.playing) previewNote(item.p, item.v);
  }
  return {
    kind: edgeAt(item, x) || 'move',
    item,
    beat: xToBeat(x),
    row: yToRow(y),
    before: rememberItems(selectedItems()),
    heard: item.p,
  };
}

function startNewNote(x, y) {
  const beat = xToBeat(x);
  const length = isDrums() ? 0.25 : state.noteLength;
  const row = isDrums() ? yToRow(y) : helpfulPitch(yToRow(y));
  const item = createNote(Math.max(0, snapBeat(beat)), length, row, state.noteVelocity);
  currentTrack().notes.push(item);
  state.selection = new Set([item.i]);
  previewNote(item.p, item.v);
  return { kind: 'move', item, isNew: true, beat, row: item.p, before: rememberItems([item]), heard: item.p };
}

function startSelecting(x, y, adding) {
  const beat = xToBeat(x);
  const keep = adding ? new Set(state.selection) : new Set();
  view.selectionBox = { b0: beat, b1: beat, y0: y, y1: y };
  state.selection = new Set(keep);
  return { kind: 'select', beat, y, keep };
}

/* works out what a press means and returns the drag it starts, or null */
function press(e, x, y) {
  if (e.button === 1) {
    e.preventDefault();
    return { kind: 'pan', x, y, scrollX: view.scrollX, scrollY: view.scrollY };
  }
  if (y < RULER_HEIGHT) {
    if (x < KEYS_WIDTH) return null;
    if (y < LOOP_HEIGHT) return startLoopDrag(x);
    seek(snapBeat(xToBeat(x), true));
    return { kind: 'seek' };
  }
  if (!isAudio() && y > gridBottom()) {
    setVelocityAt(x, y);
    return { kind: 'velocity' };
  }
  if (x < KEYS_WIDTH) {
    if (isAudio()) return null;
    previewNote(yToRow(y));
    return { kind: 'keys', row: yToRow(y) };
  }

  const item = itemAt(x, y);
  const adding = e.ctrlKey || e.metaKey || e.shiftKey;
  if (e.button === 2 || state.tool === 'erase') {
    if (item) removeItem(item);
    return { kind: 'erase' };
  }
  if (item && adding) {
    if (!state.selection.delete(item.i)) state.selection.add(item.i);
    renderToolbar();
    return null;
  }
  if (item) return startItemDrag(item, x, y);
  if (state.tool === 'select' || adding || isAudio()) return startSelecting(x, y, adding);
  return startNewNote(x, y);
}

/* ---- two fingers: scroll and zoom ---- */

function measureTouches() {
  const [a, b] = [...touches.values()];
  return { distance: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
}

function startPinch() {
  if (view.drag?.isNew) removeItem(view.drag.item); // the first finger drew a note nobody wanted
  view.drag = view.selectionBox = null;
  pinch = { ...measureTouches(), zoomX: view.zoomX, scrollX: view.scrollX, scrollY: view.scrollY };
}

function movePinch() {
  if (touches.size < 2) return;
  const now = measureTouches();
  const beatBetween = pinch.scrollX + (pinch.x - KEYS_WIDTH) / pinch.zoomX;
  view.zoomX = clamp((pinch.zoomX * now.distance) / Math.max(20, pinch.distance), SHORTEST_ZOOM, LONGEST_ZOOM);
  view.scrollX = beatBetween - (now.x - KEYS_WIDTH) / view.zoomX;
  view.scrollY = pinch.scrollY - (now.y - pinch.y);
  view.follow = false;
  requestDraw();
}

/* ---- events ---- */

function onPointerDown(e) {
  rollCanvas.focus({ preventScroll: true });
  try {
    rollCanvas.setPointerCapture(e.pointerId);
  } catch {
    /* the pointer is already gone; the press still counts */
  }
  const [x, y] = pointerPosition(e);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [x, y]);
    if (touches.size === 2) return startPinch();
  }
  view.drag = press(e, x, y);
  renderToolbar();
  requestDraw();
}

function onPointerMove(e) {
  const [x, y] = pointerPosition(e);
  if (pinch && touches.has(e.pointerId)) {
    touches.set(e.pointerId, [x, y]);
    movePinch();
  } else if (view.drag) {
    onMove[view.drag.kind](view.drag, { x, y, beat: xToBeat(x) });
    requestDraw();
  } else rollCanvas.style.cursor = cursorAt(x, y);
}

function zoomRows(factor) {
  const middle = yToRow(RULER_HEIGHT + gridHeight() / 2);
  view.zoomY = clamp(view.zoomY * factor, 8, 34);
  view.scrollY = (HIGHEST_PITCH - middle) * view.zoomY - gridHeight() / 2;
}

function onWheel(e) {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomTime(Math.exp(-e.deltaY * 0.004), pointerPosition(e)[0]);
  else if (e.altKey) zoomRows(Math.exp(-e.deltaY * 0.003));
  else if (e.shiftKey || currentTrack().type !== 'synth') {
    view.scrollX += (e.deltaY || e.deltaX) / view.zoomX;
    view.follow = false;
  } else {
    view.scrollY += e.deltaY;
    view.scrollX += e.deltaX / view.zoomX;
    if (e.deltaX) view.follow = false;
  }
  requestDraw();
}

/* centers the view on the place that was pressed in the strip at the top */
function scrollFromOverview(e) {
  const share = (e.clientX - overviewCanvas.getBoundingClientRect().left) / view.width;
  view.scrollX = share * (songEnd() + state.project.bpb) - (view.width - KEYS_WIDTH) / view.zoomX / 2;
  view.follow = false;
  requestDraw();
}

export function initPointer() {
  rollCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  rollCanvas.addEventListener('pointerdown', onPointerDown);
  rollCanvas.addEventListener('pointermove', onPointerMove);
  rollCanvas.addEventListener('pointerup', endDrag);
  rollCanvas.addEventListener('pointercancel', endDrag);
  rollCanvas.addEventListener('wheel', onWheel, { passive: false });
  overviewCanvas.addEventListener('pointerdown', (e) => {
    overviewCanvas.setPointerCapture(e.pointerId);
    scrollFromOverview(e);
  });
  overviewCanvas.addEventListener('pointermove', (e) => e.buttons && scrollFromOverview(e));
}
