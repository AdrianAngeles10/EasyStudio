/* Round knobs. Drag up or down to turn, double-click to put one back. A knob behaves like a slider: it has a value, and
   sends "input" while it turns and "change" when it is let go. */
import { clamp, escapeHtml } from '../util.js';

const FULL_TURN = 170; // pixels of dragging from one end to the other
const ARC = 'M9.400 30.600a15 15 0 1 1 21.200 0'; // three quarters of a circle, open at the bottom
const kinds = new Map(); // what each knob on the page can do, by its key

/* where a value is on the way from low to high, 0-1, and back */
const toShare = ({ low, high, curve }, value) =>
  curve === 'log' ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low);
const toValue = ({ low, high, curve, step }, share) => {
  const value = curve === 'log' ? low * (high / low) ** share : low + (high - low) * share;
  return step ? Math.round(value / step) * step : value;
};

function look(knob, value) {
  const share = clamp(toShare(knob, value), 0, 1);
  /* the colored part begins at zero: at the top for a knob that goes both ways */
  const zero = knob.low < 0 ? toShare(knob, 0) : 0;
  const [from, to] = share < zero ? [share, zero] : [zero, share];
  return { turn: -135 + 270 * share, dash: `${(to - from) * 100} 200`, offset: -from * 100 };
}

/**
 * @param key   unique on the page
 * @param knob  { name, low, high, start, say(value), curve?, step? }
 * @param data  extra attributes, such as { k: 'vol' } for data-k
 */
export function knobHtml(key, knob, value, { data = {}, tip = '' } = {}) {
  kinds.set(key, knob);
  const { turn, dash, offset } = look(knob, value);
  const extra = Object.entries(data).map(([name, text]) => ` data-${name}="${escapeHtml(String(text))}"`);
  return `<div class="knob" data-knob="${key}"${extra.join('')} title="${escapeHtml((tip ? tip + '. ' : '') + 'Drag up or down. Double-click to reset')}">
    <div class="dial" role="slider" tabindex="0" data-focus="${key}" aria-label="${escapeHtml(knob.name)}" aria-valuemin="${knob.low}" aria-valuemax="${knob.high}" aria-valuenow="${value}" aria-valuetext="${escapeHtml(knob.say(value))}">
      <svg viewBox="0 0 40 40" aria-hidden="true"><path class="rail" d="${ARC}" pathLength="100" /><path class="amount" d="${ARC}" pathLength="100" stroke-dasharray="${dash}" stroke-dashoffset="${offset}" /><g style="transform:rotate(${turn}deg)"><circle cx="20" cy="20" r="11.500" /><path d="M20 10.500v6" /></g></svg>
    </div>
    <span class="knobName">${escapeHtml(knob.name)}</span><output>${escapeHtml(knob.say(value))}</output>
  </div>`;
}

/* shows another value without telling anyone */
export function setKnob(element, value) {
  const knob = element && kinds.get(element.dataset.knob);
  if (!knob) return;
  const { turn, dash, offset } = look(knob, value);
  const amount = element.querySelector('.amount');
  const dial = element.querySelector('.dial');
  element.value = value;
  amount.setAttribute('stroke-dasharray', dash);
  amount.setAttribute('stroke-dashoffset', offset);
  element.querySelector('g').style.transform = `rotate(${turn}deg)`;
  element.querySelector('output').textContent = knob.say(value);
  dial.setAttribute('aria-valuenow', value);
  dial.setAttribute('aria-valuetext', knob.say(value));
}

const valueOf = (element) => +element.querySelector('.dial').getAttribute('aria-valuenow');
const tell = (element, name) => element.dispatchEvent(new Event(name, { bubbles: true }));

function turnTo(element, value) {
  if (value === valueOf(element)) return;
  setKnob(element, value);
  tell(element, 'input');
}

function onKey(e) {
  const element = e.target.closest?.('.knob');
  if (!element) return;
  const knob = kinds.get(element.dataset.knob);
  const share = toShare(knob, valueOf(element));
  const one = knob.step ? knob.step / (knob.high - knob.low) : e.shiftKey ? 0.1 : 0.02;
  const to = {
    ArrowUp: share + one,
    ArrowRight: share + one,
    ArrowDown: share - one,
    ArrowLeft: share - one,
    Home: 0,
    End: 1,
  }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  e.stopPropagation(); // the arrows would move notes
  turnTo(element, toValue(knob, clamp(to, 0, 1)));
  tell(element, 'change');
}

/* one set of listeners for every knob, also the ones that are made later */
export function initKnobs() {
  let held = null; // { element, knob, y, share }
  document.addEventListener('pointerdown', (e) => {
    const dial = e.target.closest?.('.dial');
    if (!dial || e.button) return;
    const element = dial.closest('.knob');
    const knob = kinds.get(element.dataset.knob);
    dial.setPointerCapture(e.pointerId);
    held = { element, knob, y: e.clientY, share: toShare(knob, valueOf(element)), start: valueOf(element) };
    element.classList.add('held');
  });
  document.addEventListener('pointermove', (e) => {
    if (!held) return;
    /* shift turns it more slowly, for exact settings */
    held.share = clamp(held.share + (held.y - e.clientY) / (FULL_TURN * (e.shiftKey ? 5 : 1)), 0, 1);
    held.y = e.clientY;
    turnTo(held.element, toValue(held.knob, held.share));
  });
  const drop = () => {
    if (!held) return;
    const { element, start } = held;
    held = null;
    element.classList.remove('held');
    if (valueOf(element) !== start) tell(element, 'change');
  };
  document.addEventListener('pointerup', drop);
  document.addEventListener('pointercancel', drop);
  document.addEventListener('dblclick', (e) => {
    const element = e.target.closest?.('.dial')?.closest('.knob');
    if (!element) return;
    turnTo(element, kinds.get(element.dataset.knob).start);
    tell(element, 'change');
  });
  document.addEventListener('keydown', onKey, true);
}

/* ---- the knobs every track has ---- */

const percent = (v) => Math.round(v * 100) + '%';
const sideName = (v) =>
  Math.abs(v) < 0.01 ? 'Middle' : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? 'left' : 'right'}`;

export const TRACK_KNOBS = {
  vol: { name: 'Volume', low: 0, high: 1, start: 0.7, say: percent, tip: 'How loud this track is' },
  pan: { name: 'Left/right', low: -1, high: 1, start: 0, say: sideName, tip: 'Which side it comes from' },
  tone: { name: 'Brightness', low: 0, high: 1, start: 1, say: percent, tip: 'Lower is more muffled' },
  echo: { name: 'Echo', low: 0, high: 1, start: 0, say: percent, tip: 'Repeats in time with the song' },
  space: { name: 'Room', low: 0, high: 1, start: 0.1, say: percent, tip: 'Like playing in a big hall' },
};

export const trackKnob = (track, k, where) =>
  knobHtml(`${where}-${track.id}-${k}`, TRACK_KNOBS[k], track[k] ?? 0, {
    data: { k },
    tip: TRACK_KNOBS[k].tip,
  });
