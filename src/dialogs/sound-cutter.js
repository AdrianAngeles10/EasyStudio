/* Picking the part of a sound to use: a picture of it with two ends to drag. Moving an end plays the sound right at that
   spot, so the person hears where the cut will be. */
import { $, listen } from '../dom.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { measurePeaks } from '../playback/recording.js';
import { clamp, formatCut, parseTime } from '../util.js';

export const SHORTEST_CUT = 0.5; // seconds
const NUDGE = 0.1;
const TASTE = 1.5; // seconds to hear after letting go of an end
const CRUMB = 0.14; // seconds to hear at a time while dragging
const CRUMB_EVERY = 100; // milliseconds
const FADE = 0.004;

let sound = null; // { buf, peaks }
let cut = [0, 0]; // the chosen part, in seconds
let touched = false; // has the person moved an end?
let playing = null; // { source, gain, from, to, began, whole }
let lastCrumb = 0;

export const cutRange = () => [...cut];
export const isCutTouched = () => touched;

/* ---- listening ---- */

export function stopCutter() {
  if (!playing) return;
  const { source, gain } = playing;
  const now = source.context.currentTime;
  playing = null;
  source.onended = null;
  gain.gain.setTargetAtTime(0, now, FADE / 2);
  source.stop(now + FADE * 4);
  showPlaying();
}

/* whole: started with the button, so the button turns into Stop */
function play(from, to, { whole = false } = {}) {
  stopCutter();
  from = clamp(from, 0, sound.buf.duration);
  to = clamp(to, from, sound.buf.duration);
  if (to - from < 0.01) return;
  const context = wakeAudio();
  const source = context.createBufferSource();
  const gain = context.createGain();
  const began = context.currentTime + 0.01;
  source.buffer = sound.buf;
  gain.gain.setValueAtTime(0, began);
  gain.gain.linearRampToValueAtTime(0.9, began + FADE);
  gain.gain.setValueAtTime(0.9, began + to - from - FADE);
  gain.gain.linearRampToValueAtTime(0, began + to - from);
  source.connect(gain).connect(context.destination);
  source.start(began, from, to - from);
  const mine = { source, gain, from, to, began, whole };
  source.onended = () => {
    gain.disconnect();
    if (playing !== mine) return;
    playing = null;
    showPlaying();
  };
  playing = mine;
  showPlaying();
}

/* the first moments of the part, or its last ones */
const taste = (end, seconds) =>
  end ? play(Math.max(cut[0], cut[1] - seconds), cut[1]) : play(cut[0], Math.min(cut[1], cut[0] + seconds));

function crumb(end) {
  if (performance.now() - lastCrumb < CRUMB_EVERY) return;
  lastCrumb = performance.now();
  taste(end, CRUMB);
}

/* ---- showing it ---- */

const share = (seconds) => (seconds / sound.buf.duration) * 100 + '%';

function followSound() {
  $('cutNow').hidden = !playing;
  if (!playing) return;
  const { source, from, to, began } = playing;
  $('cutNow').style.left = share(clamp(from + source.context.currentTime - began, from, to));
  requestAnimationFrame(followSound);
}

function showPlaying() {
  const isOn = !!playing?.whole;
  $('cutPlay').textContent = isOn ? 'Stop' : 'Play this part';
  $('cutPlay').classList.toggle('plays', !isOn);
  followSound();
}

function drawWave() {
  const canvas = $('cutWave');
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!sound || !width) return;
  const scale = devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = getComputedStyle(canvas).color;
  const { peaks } = sound;
  for (let x = 0; x < width; x += 3) {
    const from = Math.floor((x / width) * peaks.length);
    const to = Math.max(from + 1, Math.floor(((x + 3) / width) * peaks.length));
    let peak = 0;
    for (let i = from; i < to; i++) peak = Math.max(peak, peaks[i] || 0);
    const tall = Math.max(1, peak * (height - 10));
    g.fillRect(x, (height - tall) / 2, 2, tall);
  }
}

function showCut() {
  const [from, to] = cut;
  $('from').value = formatCut(from);
  $('to').value = formatCut(to);
  $('cutBefore').style.width = share(from);
  $('cutAfter').style.left = share(to);
  [$('cutFrom'), $('cutTo')].forEach((handle, end) => {
    handle.style.left = share(cut[end]);
    handle.setAttribute('aria-valuemin', end ? (from + SHORTEST_CUT).toFixed(2) : 0);
    handle.setAttribute('aria-valuemax', (end ? sound.buf.duration : to - SHORTEST_CUT).toFixed(2));
    handle.setAttribute('aria-valuenow', cut[end].toFixed(2));
    handle.setAttribute('aria-valuetext', formatCut(cut[end]));
  });
  $('cutLen').textContent = `${formatCut(to - from)} of ${formatCut(sound.buf.duration)}`;
}

/* ---- changing it ---- */

/* end: 0 for the start of the part, 1 for its end. They can't pass each other */
function moveEnd(end, seconds) {
  const { duration } = sound.buf;
  const rounded = Math.round(seconds * 100) / 100;
  cut[end] = end ? clamp(rounded, cut[0] + SHORTEST_CUT, duration) : clamp(rounded, 0, cut[1] - SHORTEST_CUT);
  touched = true;
  showCut();
}

function nudge(end, by) {
  moveEnd(end, cut[end] + by);
  taste(end, TASTE);
}

export function setCut(from, to) {
  cut = [from, Math.min(to, sound.buf.duration)];
  showCut();
}

/* buf: the sound to cut, or null to hide the cutter */
export function showCutter(buf) {
  stopCutter();
  sound = buf && { buf, peaks: measurePeaks(buf) };
  touched = false;
  $('cutter').hidden = !buf;
  if (!buf) return;
  setCut(0, buf.duration);
  drawWave();
}

const secondsAt = (x) => {
  const box = $('cutWave').getBoundingClientRect();
  return clamp((x - box.left) / box.width, 0, 1) * sound.buf.duration;
};

function initHandle(handle, end) {
  let grab = null; // how far from the middle of the handle it was picked up
  handle.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    handle.setPointerCapture(e.pointerId);
    const box = handle.getBoundingClientRect();
    grab = e.clientX - (box.left + box.width / 2);
    crumb(end);
  });
  handle.addEventListener('pointermove', (e) => {
    if (grab === null) return;
    const before = cut[end];
    moveEnd(end, secondsAt(e.clientX - grab));
    if (cut[end] !== before) crumb(end);
  });
  const drop = () => {
    if (grab === null) return;
    grab = null;
    taste(end, TASTE);
  };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
  handle.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -NUDGE, ArrowDown: -NUDGE, ArrowRight: NUDGE, ArrowUp: NUDGE }[e.key];
    if (!step) return;
    e.preventDefault();
    nudge(end, e.shiftKey ? step * 10 : step);
  });
}

export function initCutter() {
  initHandle($('cutFrom'), 0);
  initHandle($('cutTo'), 1);
  listen('cutPlay', () => (playing?.whole ? stopCutter() : play(...cut, { whole: true })));
  /* listening from any spot: up to the end of the part, or to the end of the file from beyond it */
  listen(
    'cutWave',
    (e) => {
      const at = secondsAt(e.clientX);
      play(at, at < cut[1] ? cut[1] : sound.buf.duration, { whole: true });
    },
    'pointerdown',
  );
  for (const button of document.querySelectorAll('[data-nudge]')) {
    const [end, by] = button.dataset.nudge.split(' ').map(Number);
    button.addEventListener('click', () => nudge(end, by * NUDGE));
  }
  ['from', 'to'].forEach((id, end) =>
    listen(
      id,
      (e) => {
        const seconds = parseTime(e.target.value);
        if (!(seconds >= 0)) return showCut();
        moveEnd(end, seconds);
        taste(end, TASTE);
      },
      'change',
    ),
  );
  listen('imp', stopCutter, 'close');
  new ResizeObserver(drawWave).observe($('cutWave'));
}
