/* The mixer: a strip for every track next to each other, one for the whole song, and the rack with the effects of the
   strip that is picked. */
import { EFFECTS, EFFECT_KINDS, MOST_EFFECTS, createEffect } from '../audio/effects.js';
import { START_MAIN, mainOf } from '../audio/mixer.js';
import { READY_RACKS, generalRacks, racksFor, readyRack } from '../audio/ready-racks.js';
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { player } from '../playback/player-state.js';
import { commit } from '../project/history.js';
import { currentTrack, sourceOf, state } from '../project/state.js';
import { clamp, escapeHtml } from '../util.js';
import { knobHtml, setKnob, trackKnob } from './knob.js';
import { icon, renderPanels, selectTrack } from './panels.js';
import { symbol, symbolFor } from './symbols.js';
import { requestDraw } from './view.js';

const QUIETEST = -48; // decibels at the bottom of a meter
const FALL = 0.7; // how much of its height a meter loses in a second

let onMain = false; // is the rack showing the effects of the whole song?
let isChoosing = false; // is the list of effects to add open?
const heights = new Map(); // what the meters show now

const isOpen = () => !$('mixer').hidden;
const picked = () => (onMain ? mainOf(state.project) : currentTrack());
const rackOf = () => picked().fx ?? [];

/* the main strip gets its own settings the first time something is changed */
function changeable() {
  if (!onMain) return currentTrack();
  return (state.project.main ??= { ...START_MAIN, fx: [] });
}

const soundChanged = () => {
  if (player.context) player.mixer.set(state.project);
};

/* ---- drawing ---- */

const volumeText = (vol) => Math.round(vol * 100) + '%';

const fader = (key, name, vol) => `<div class="fader">
    <input type="range" min="0" max="1" step="0.01" value="${vol}" data-k="vol" data-focus="${key}-vol" aria-label="Volume of ${name}" title="Volume. Double-click to reset" />
    <div class="meter" data-meter="${key}"><i></i></div>
  </div><output class="volSay">${volumeText(vol)}</output>`;

const effectNames = (fx = []) =>
  fx.length
    ? fx.map(({ type, off }) => `<span${off ? ' class="off"' : ''}>${EFFECTS[type].name}</span>`).join('')
    : '<span class="none">No effects</span>';

function strip(track) {
  const name = escapeHtml(track.name);
  const isPicked = !onMain && track.id === state.trackId;
  return `<div class="strip" data-strip="${track.id}" style="--c:${track.color}" aria-current="${isPicked}">
    <button class="stripName" data-focus="${track.id}-pick" title="Show the effects of ${name}">${symbol(symbolFor(track, sourceOf(track)))}<b>${name}</b></button>
    <div class="stripKnobs">${['tone', 'pan', 'echo', 'space'].map((k) => trackKnob(track, k, 'mix')).join('')}</div>
    <button class="stripFx" data-focus="${track.id}-fx" title="Show the effects of ${name}">${effectNames(track.fx)}</button>
    ${fader(track.id, name, track.vol)}
    <div class="stripKeys">
      <button class="cap m" data-do="mute" data-focus="${track.id}-mute" aria-pressed="${track.mute}" title="${track.mute ? 'Turn on' : 'Turn off'}" aria-label="Mute ${name}">${icon(track.mute ? 'muted' : 'sound')}<span>${track.mute ? 'Muted' : 'Mute'}</span></button>
      <button class="cap s" data-do="solo" data-focus="${track.id}-solo" aria-pressed="${track.solo}" title="Hear only this" aria-label="Hear only ${name}">${icon('alone')}<span>Solo</span></button>
    </div>
  </div>`;
}

function mainStrip() {
  const { vol, fx } = mainOf(state.project);
  return `<div class="strip" data-strip="main" aria-current="${onMain}">
    <button class="stripName" data-focus="main-pick" title="Show the effects of the whole song">${symbol('sound')}<b>Main</b></button>
    <button class="stripFx" data-focus="main-fx" title="Show the effects of the whole song">${effectNames(fx)}</button>
    ${fader('main', 'the whole song', vol)}
  </div>`;
}

function effectCard(fx, at, all) {
  const { name, does, knobs } = EFFECTS[fx.type];
  const button = (what, label, text, more = '') =>
    `<button data-fx="${what}" data-focus="fx-${at}-${what}" title="${label}" aria-label="${label}: ${name}"${more}>${text}</button>`;
  return `<li class="effect${fx.off ? ' off' : ''}" data-at="${at}">
    <header>
      ${button('power', fx.off ? 'Turn on' : 'Turn off', '<svg class="line" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2.500v6M5.500 4.700a5.800 5.800 0 1 0 7 0" /></svg>', ` aria-pressed="${!fx.off}"`)}
      <b title="${does}">${name}</b>
      ${button('up', 'Move earlier', '▲', at ? '' : ' disabled')}
      ${button('down', 'Move later', '▼', at < all.length - 1 ? '' : ' disabled')}
      ${button('remove', 'Remove', '✕')}
    </header>
    <div class="effectKnobs">${knobs.map((knob) => knobHtml(`fx-${at}-${knob.k}`, knob, fx[knob.k], { data: { knobof: at, param: knob.k } })).join('')}</div>
  </li>`;
}

function rack() {
  const list = rackOf();
  const name = onMain ? 'the whole song' : escapeHtml(currentTrack().name);
  const choices = Object.entries(EFFECT_KINDS)
    .map(
      ([kind, types]) =>
        `<h4>${kind}</h4>${types.map((type) => `<button data-add="${type}" data-focus="add-${type}">${EFFECTS[type].name}<small>${EFFECTS[type].does}</small></button>`).join('')}`,
    )
    .join('');
  const ready = generalRacks()
    .map(({ id, name }) => `<option value="${id}">${name}</option>`)
    .join('');
  const { suits, racks } = onMain ? racksFor() : racksFor(currentTrack(), sourceOf(currentTrack()));
  const quick = racks
    .map(({ id, name }) => `<button data-ready="${id}" data-focus="ready-${id}">${name}</button>`)
    .join('');
  const isFull = list.length >= MOST_EFFECTS;
  return `<div class="rackTop"><h3>Effects on ${name}</h3>
      <button class="adds" id="fxAdd" data-focus="fxAdd" aria-expanded="${isChoosing}"${isFull ? ' disabled' : ''}>${isChoosing ? 'Never mind' : 'Add effect'}</button>
      <select id="fxReady" data-focus="fxReady" aria-label="Ready-made effects"><option value="">Ready-made…</option>${ready}<option value="none">No effects</option></select></div>
    ${isChoosing ? '' : `<div class="quick"><span>Good for ${suits}, in one press:</span>${quick}</div>`}
    ${isChoosing ? `<div class="fxChoices">${choices}</div>` : ''}
    ${
      list.length
        ? `<ol class="effects">${list.map(effectCard).join('')}</ol><p>The sound goes through them in this order. Use the arrows to change it.</p>`
        : isChoosing
          ? ''
          : '<p>No effects yet. Press one of the sounds above, or add effects one by one.</p>'
    }`;
}

/* puts the new page in place, and the keyboard and scrolling back where they were */
function replace(element, html) {
  const { focus } = document.activeElement?.dataset ?? {};
  const hadFocus = element.contains(document.activeElement);
  element.innerHTML = html;
  if (hadFocus && focus) element.querySelector(`[data-focus="${focus}"]`)?.focus();
}

export function renderMixer() {
  if (!isOpen()) return;
  replace($('strips'), state.project.tracks.map(strip).join(''));
  replace($('mainStrip'), mainStrip());
  replace($('rack'), rack());
}

/* ---- the meters ---- */

let lastFrame = 0;

function moveMeters(now) {
  if (!isOpen()) return;
  const passed = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  for (const meter of document.querySelectorAll('[data-meter]')) {
    const id = meter.dataset.meter;
    const peak = player.mixer?.level(id === 'main' ? undefined : +id) ?? 0;
    const target = clamp(1 - (20 * Math.log10(peak + 1e-6)) / QUIETEST, 0, 1);
    const height = Math.max(target, (heights.get(id) ?? 0) - FALL * passed);
    heights.set(id, height);
    meter.firstElementChild.style.clipPath = `inset(${((1 - height) * 100).toFixed(1)}% 0 0 0)`;
  }
  requestAnimationFrame(moveMeters);
}

/* ---- changing things ---- */

function setOpen(open) {
  if (open === isOpen()) return;
  $('mixer').hidden = !open;
  $('bMixer')?.setAttribute('aria-expanded', open);
  if (!open) return $('bMixer')?.focus();
  onMain = isChoosing = false;
  renderMixer();
  document.querySelector('.strip[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('mixer').focus();
  requestAnimationFrame(moveMeters);
}

export const toggleMixer = () => setOpen(!isOpen());

function pick(id) {
  const isMain = id === 'main';
  if (isMain === onMain && (isMain || +id === state.trackId)) return;
  onMain = isMain;
  isChoosing = false;
  if (!isMain && +id !== state.trackId) selectTrack(+id);
  else renderMixer();
}

/* after a change that adds, removes or moves something */
function changed() {
  soundChanged();
  commit();
  renderMixer();
}

function onStripInput(e) {
  const { k } = e.target.dataset;
  if (!k) return;
  const id = e.target.closest('.strip').dataset.strip;
  const value = +(e.target.value ?? 0);
  if (id === 'main') {
    state.project.main ??= { ...START_MAIN, fx: [] };
    state.project.main.vol = value;
  } else {
    const track = state.project.tracks.find((t) => t.id === +id);
    track[k] = value;
    if (track.id === state.trackId) setKnob(document.querySelector(`#fx [data-k="${k}"]`), value);
    if (k === 'vol') requestDraw();
  }
  if (k === 'vol') e.target.closest('.strip').querySelector('.volSay').textContent = volumeText(value);
  soundChanged();
}

function onStripClick(e) {
  const at = e.target.closest('.strip');
  if (!at) return;
  const key = e.target.closest('[data-do]');
  if (!key) return pick(at.dataset.strip);
  const track = state.project.tracks.find((t) => t.id === +at.dataset.strip);
  track[key.dataset.do] = !track[key.dataset.do];
  commit();
  renderPanels();
}

function onRackClick(e) {
  const button = e.target.closest('button');
  if (!button) return;
  const list = [...rackOf()];
  if (button.id === 'fxAdd') {
    isChoosing = !isChoosing;
    return renderMixer();
  }
  if (button.dataset.ready) return useReady(button.dataset.ready);
  if (button.dataset.add) {
    list.push(createEffect(button.dataset.add));
    isChoosing = false;
    changeable().fx = list;
    changed();
    return document.querySelector('.effect:last-child .dial')?.focus();
  }
  const what = button.dataset.fx;
  if (!what) return;
  const at = +button.closest('.effect').dataset.at;
  if (what === 'remove') list.splice(at, 1);
  else if (what === 'power') {
    const { off, ...fx } = list[at];
    list[at] = off ? fx : { ...fx, off: true };
  } else {
    const to = at + (what === 'up' ? -1 : 1);
    [list[at], list[to]] = [list[to], list[at]];
  }
  changeable().fx = list;
  changed();
}

function onRackInput(e) {
  const { knobof, param } = e.target.dataset;
  if (!param) return;
  rackOf()[+knobof][param] = e.target.value;
  soundChanged();
}

function useReady(id) {
  const had = rackOf().length;
  changeable().fx = id === 'none' ? [] : readyRack(id);
  isChoosing = false;
  changed();
  showStatus((id === 'none' ? 'Effects removed.' : READY_RACKS[id].name + ' is on.') + (had ? ' Undo brings the old ones back.' : '')); // prettier-ignore
}

/* opens the mixer at the effects of the track that is picked, or closes it again */
function toggleEffects() {
  if (isOpen() && !onMain) return setOpen(false);
  setOpen(true);
  onMain = false;
  renderMixer();
  $('rack').scrollIntoView({ block: 'nearest' });
  $('rack').querySelector('button')?.focus({ preventScroll: true });
}

export function initMixer() {
  listen('mixerNo', () => setOpen(false));
  $('fx').addEventListener('click', (e) => {
    if (e.target.closest('#bMixer')) toggleMixer();
    if (e.target.closest('#bEffects')) toggleEffects();
  });
  $('mixer').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (isChoosing) {
      isChoosing = false;
      renderMixer();
      $('fxAdd').focus();
    } else setOpen(false);
  });
  for (const id of ['strips', 'mainStrip']) {
    listen(id, onStripInput, 'input');
    listen(id, commit, 'change');
    listen(id, onStripClick);
    listen(
      id,
      (e) => {
        if (e.target.type !== 'range') return;
        e.target.value = START_MAIN.vol;
        e.target.dispatchEvent(new Event('input', { bubbles: true }));
        commit();
      },
      'dblclick',
    );
  }
  listen('rack', onRackClick);
  listen('rack', onRackInput, 'input');
  listen(
    'rack',
    (e) =>
      e.target.dataset.param ? commit() : e.target.id === 'fxReady' && e.target.value && useReady(e.target.value),
    'change',
  );
  /* the same knob exists in the bar below the notes */
  on('knob-turned', ({ track, k }) => {
    const strip = isOpen() && document.querySelector(`[data-strip="${track.id}"]`);
    if (!strip) return;
    if (k !== 'vol') return setKnob(strip.querySelector(`.knob[data-k="${k}"]`), track[k]);
    strip.querySelector('input').value = track.vol;
    strip.querySelector('.volSay').textContent = volumeText(track.vol);
  });
  on('panels-shown', () => {
    $('bMixer').setAttribute('aria-expanded', isOpen());
    renderMixer();
  });
}
