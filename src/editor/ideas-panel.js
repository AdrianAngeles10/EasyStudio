/* The "Add ideas" panel: chords, beats, bass lines and melodies that always fit the song. */
import { $, listen, showStatus } from '../dom.js';
import { INSTRUMENTS } from '../audio/instruments.js';
import { emit, on } from '../events.js';
import { placeChords, progressionChords, writeBeat, writeChords } from '../music/compose.js';
import { chordBefore } from '../music/find-chords.js';
import { GENRES, GENRE_GROUPS, genreChords } from '../music/genres.js';
import {
  BASS_STYLES,
  BEATS,
  CHORD_STYLES,
  MELODY_STYLES,
  MOODS,
  PROGRESSIONS,
  RICH_CHORDS,
  SURPRISE_CHORDS,
} from '../music/library.js';
import {
  QUALITIES,
  chordName,
  chordTones,
  chordsInKey,
  fitsKey,
  keyName,
  nextChords,
  readNumeral,
} from '../music/theory.js';
import { player } from '../playback/player-state.js';
import {
  matchTempo,
  pause,
  play,
  playheadBeat,
  previewNotes,
  restartIfPlaying,
  stopPreview,
} from '../playback/player.js';
import { commit } from '../project/history.js';
import { addBass, addBeat, addChords, addMelody, placesForIdea, rangeForIdeas, songKey } from '../project/ideas.js';
import { applyMood } from '../project/moods.js';
import { state } from '../project/state.js';
import { NOTE_NAMES, escapeHtml } from '../util.js';
import { renderPanels } from './panels.js';
import { symbol } from './symbols.js';
import { setSpeed } from './toolbar.js';
import { requestDraw, scrollToNotes, view } from './view.js';

const TABS = { chords: 'Chords', beat: 'Beat', bass: 'Bass', melody: 'Melody', mood: 'Mood' };
const CHORD_PAGES = { fit: 'Fits', genres: 'Genres', color: 'Colorful', all: 'Any', rows: 'In a row' };
const TURNS = [
  ['auto', 'Let the app choose'],
  ['0', 'The main note'],
  ['1', 'The 2nd note'],
  ['2', 'The 3rd note'],
  ['3', 'The 4th note'],
];
/* in bars, because a bar isn't four beats in every song */
const LENGTHS = [
  [0.5, 'Half a bar'],
  [1, '1 bar'],
  [2, '2 bars'],
];

let tab = 'chords';
let chordStyle = 'held';
let chordLength = 1; // in bars
let chordPage = 'fit';
let anyRoot = null; // the note chosen under Any chord. null means the key's own
let showRare = false;
let genre = null; // the one that is open under Genres
let genreList = 'rows'; // 'rows' for chords in a row, 'single' for one at a time
let genreSound = true; // does the Chords track change to the sound of the genre?
let bottomNote = 'auto';
let justListen = false;
let keepSounds = false;
let lastMelody = null; // { style, track id }: what "Try a different one" does over
let wantsNew = null; // true or false once the person has said where an idea goes, until they select another track

/* ---- drawing the panel ---- */

const PLAY = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 3l10 6-10 6z" /></svg>';

const row = (name, feel, i, canHear, button = 'Add') =>
  `<div class="idea-row${canHear ? '' : ' plain'}">
    ${canHear ? `<button class="hear" data-hear="${i}" aria-label="Hear ${name}">${PLAY}</button>` : ''}
    <span><b>${name}</b><small>${feel}</small></span>
    <button data-add="${i}" aria-label="Add ${name}">${button}</button>
  </div>`;

const options = (list, chosen) =>
  list
    .map(([value, name]) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${name}</option>`)
    .join('');

/* the new page comes in from the side of its tab */
function slide(steps) {
  if (!steps || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('ideaBody').animate([{ opacity: 0, transform: `translateX(${steps > 0 ? 40 : -40}px)` }, {}], {
    duration: 600,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  });
}

function describeRange() {
  const { loop, bpb } = state.project;
  if (!loop.on) return 'It fills the whole song.';
  return `It fills the loop, bars ${Math.floor(loop.a / bpb) + 1} to ${Math.ceil(loop.b / bpb)}.`;
}

const chordButton = (chord, feel, more = '') =>
  `<button data-chord="${chord.root}:${chord.quality}:${chord.turn ?? ''}"${more}><span${chordName(chord).length > 7 ? ' class="long"' : ''}>${chordName(chord)}</span><small>${feel}</small></button>`;

const mode = (key) => (key.minor ? 'minor' : 'major');

/* one button for each common, or each rare, kind of chord on a note */
const kinds = (root, key, rare) =>
  Object.entries(QUALITIES)
    .filter(([, kind]) => !!kind.rare === rare)
    .map(([quality, { feel }]) => {
      const chord = withBottom({ root, quality });
      return chordButton(chord, feel, fitsKey(chord, key) ? ' class="fits" title="Fits your key"' : '');
    })
    .join('');

/* puts the chosen note at the bottom, if the chord has that many different notes */
function withBottom(chord) {
  if (bottomNote === 'auto') return chord;
  return +bottomNote < chordTones(chord).length ? { ...chord, turn: +bottomNote } : { ...chord, turn: 0 };
}

/* simple genres use few chords, so theirs are filled up with others in the same style */
function moreFor({ progressions }, key) {
  const fitting = chordsInKey(key);
  const usesPower = progressions.filter((p) => p.chords.some((c) => c.endsWith('5'))).length > progressions.length / 3;
  return [
    ...(usesPower ? fitting.map(({ root }) => ({ root, quality: 'power' })) : []),
    ...fitting,
    ...RICH_CHORDS[mode(key)].map((numeral) => readNumeral(numeral, key)),
  ];
}

/* asks about the speed only when the song is far from what is usual */
function genreSpeed({ bpm: [low, high] }) {
  const { bpm } = state.project;
  const usual = Math.round((low + high) / 2 / 5) * 5;
  return `<p>Usually ${low} to ${high} BPM. Your song is at ${Math.round(bpm)}.
    ${bpm < low || bpm > high ? `<button id="genreSpeed" data-bpm="${usual}">Change to ${usual}</button>` : ''}</p>`;
}

function genrePage(key) {
  const rows = genre.progressions.map((p, i) =>
    row(p.name, progressionChords(p, key).map(chordName).join('  '), i, true),
  );
  const single = genreChords(genre, (p) => progressionChords(p, key), moreFor(genre, key));
  const choice = (id, name) => `<button data-list="${id}" aria-pressed="${id === genreList}">${name}</button>`;
  return `<div class="genreTop"><button id="allGenres">◀ All genres</button><h3>${genre.name}</h3></div>
    ${genreSpeed(genre)}
    <label class="check"><input type="checkbox" id="genreSound"${genreSound ? ' checked' : ''} />Use its usual sound: ${INSTRUMENTS[genre.inst].name}</label>
    <div class="where">${choice('rows', 'Chords in a row')}${choice('single', 'One at a time')}</div>
    ${
      genreList === 'rows'
        ? rows.join('')
        : `<p>Tap them in any order.</p><div class="chords">${single
            .map((c) => chordButton(c, QUALITIES[c.quality].feel))
            .join('')}</div>`
    }`;
}

/* the parts of the Chords tab */
const chordPages = {
  fit(key) {
    const before = chordBefore(state.project.tracks, key, insertBeat());
    return `<h3>${before ? `Goes well after ${chordName(before)}` : 'Good chords to start with'}</h3>
      <div class="chords four">${nextChords(before, key)
        .map((c) => chordButton(c, c.feel))
        .join('')}</div>
      <h3>All go together</h3>
      <p>These are the chords of ${keyName(key)}. Any order works.</p>
      <div class="chords four">${chordsInKey(key)
        .map((c) => chordButton(c, c.feel))
        .join('')}</div>`;
  },
  genres: (key) =>
    genre
      ? genrePage(key)
      : `<p>Pick a genre to see the chords it uses.</p>
    ${GENRE_GROUPS.map(
      (group) =>
        `<h3>${group.name}</h3><div class="genres" data-group="${group.name}">${group.genres
          .map(({ id, name }) => `<button data-genre="${id}">${name}</button>`)
          .join('')}</div>`,
    ).join('')}`,
  color: (key) => `<h3>Richer chords</h3>
    <p>The same chords with an extra note or a twist. They fit anywhere in your song.</p>
    <div class="chords">${RICH_CHORDS[mode(key)]
      .map((numeral) => readNumeral(numeral, key))
      .map((c) => chordButton(c, QUALITIES[c.quality].feel))
      .join('')}</div>
    <h3>Surprise chords</h3>
    <p>They step outside ${keyName(key)} on purpose. Follow each one with the chord it names.</p>
    <div class="chords">${SURPRISE_CHORDS[mode(key)]
      .map(({ chord, feel, then }) =>
        chordButton(readNumeral(chord, key), `${feel}<br>then ${chordName(readNumeral(then, key))}`),
      )
      .join('')}</div>`,
  all(key) {
    const root = anyRoot ?? key.root;
    return `<h3>Pick a note</h3>
      <div class="roots">${NOTE_NAMES.map(
        (name, i) => `<button data-root="${i}" aria-pressed="${i === root}">${name}</button>`,
      ).join('')}</div>
      <label class="line">Note at the bottom<select id="iTurn">${options(TURNS, bottomNote)}</select></label>
      <h3>Pick a kind of chord</h3>
      <p>The ones with a green dot fit your key, ${keyName(key)}.</p>
      <div class="chords">${kinds(root, key, false)}</div>
      <button id="moreChords" aria-expanded="${showRare}">${showRare ? 'Fewer chords' : 'More chords'}</button>
      ${
        showRare
          ? `<p>Rarer chords, mostly from jazz. Many sound odd alone and good between two simple chords.</p>
             <div class="chords">${kinds(root, key, true)}</div>`
          : ''
      }`;
  },
  rows: (key) => `<h3>Ready-made progressions</h3>
    <p>Chords that sound good in a row.</p>
    ${PROGRESSIONS.map((p, i) =>
      row(p.name, `${p.feel}<br>${progressionChords(p, key).map(chordName).join('  ')}`, i, true),
    ).join('')}`,
};

const pages = {
  chords() {
    const parts = Object.entries(CHORD_PAGES)
      .map(([id, name]) => `<button data-page="${id}" aria-pressed="${id === chordPage}">${name}</button>`)
      .join('');
    const inRow = chordPage === 'rows' || (chordPage === 'genres' && genre && genreList === 'rows');
    if (chordPage === 'genres' && !genre) return `<div class="pages">${parts}</div>${chordPages.genres()}`;
    const usual = chordPage === 'genres' ? genre.style : null;
    const what = inRow ? 'They start at' : justListen ? 'You are only listening. It would go in at' : 'It goes in at';
    return `<div class="pages">${parts}</div>
      <div class="fixed">
        <p>${what} <b id="nextBar">bar ${Math.floor(insertBeat() / state.project.bpb) + 1}</b>.</p>
        ${
          inRow
            ? ''
            : `<label class="check"><input type="checkbox" id="justListen"${justListen ? ' checked' : ''} />Just listen, don't add</label>`
        }
        <div class="two">
          <label>How to play them<select id="iStyle">${options(
            CHORD_STYLES.map((s) => [s.id, s.name + (s.id === usual ? ` (usual for ${genre.name})` : '')]),
            chordStyle,
          )}</select></label>
          <label>Each chord lasts<select id="iLength">${options(LENGTHS, chordLength)}</select></label>
        </div>
      </div>
      ${chordPages[chordPage](songKey())}`;
  },
  beat: () => `<button class="humOwn" data-hum="drums">Beatbox your own beat</button>
    <h3>Pick a beat</h3>
    <p>${describeRange()}</p>
    ${whereChoice('drums')}
    ${BEATS.map((b, i) => row(b.name, b.feel, i, true)).join('')}`,
  bass: () => `<button class="humOwn" data-hum="bass">Hum your own bass line</button>
    <h3>Pick a bass line</h3>
    <p>It follows the chords in your song. ${describeRange()}</p>
    ${whereChoice('bass')}
    ${BASS_STYLES.map((b, i) => row(b.name, b.feel, i, false)).join('')}`,
  melody: () => `<button class="humOwn" data-hum="melody">Hum your own melody</button>
    <h3>Pick a kind of melody</h3>
    <p>It makes up a new tune that fits your chords. ${describeRange()} Press again for a different one.</p>
    ${whereChoice('melody')}
    ${MELODY_STYLES.map((m, i) => row(m.name, m.feel, i, false, 'Make one')).join('')}
    ${lastMelody ? '<button class="idea" id="again2">Try a different one</button>' : ''}`,
  mood: () => `<h3>Make it sound more…</h3>
    <p>Changes the chords, speed, drums and sounds of the whole song at once. Press again for more, or Undo to go back.</p>
    <div class="feels">${MOODS.map((m) => `<button data-mood="${m.id}">${m.name}<small>${m.feel}</small></button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="keepSounds"${keepSounds ? ' checked' : ''} />Keep my sounds</label>`,
};

/* asks where the next beat, bass line or melody goes, once there is one that it could replace */
function whereChoice(kind) {
  const { to, replace } = placesForIdea(kind);
  if (!replace || (to && to !== replace)) return ''; // there is an empty track waiting for it
  const isNew = wantsNew ?? !to;
  return `<div class="where" role="group" aria-label="Where it goes">
    <button data-where="new" aria-pressed="${isNew}">New track</button>
    <button data-where="replace" aria-pressed="${!isNew}">Replace ${escapeHtml(replace.name)}</button>
  </div>`;
}

/* the track the next idea goes to, or null for a new one */
function chosenTrack(kind) {
  const { to, replace } = placesForIdea(kind);
  if (wantsNew === null || (to && to !== replace)) return to;
  return wantsNew ? null : replace;
}

function render() {
  if ($('ideas').hidden) return;
  $('tabs').innerHTML = Object.entries(TABS)
    .map(
      ([id, name]) =>
        `<button class="cap" role="tab" data-tab="${id}" aria-selected="${id === tab}">${symbol(id)}<span>${name}</span></button>`,
    )
    .join('');
  const { scrollTop } = $('ideaBody');
  $('ideaBody').innerHTML = pages[tab]();
  $('ideaBody').scrollTop = scrollTop;
}

export function setIdeasOpen(open) {
  $('ideas').hidden = !open;
  $('bIdeas').setAttribute('aria-expanded', open);
  $('bIdeas').setAttribute('aria-pressed', open);
  if (!open) stopPreview();
  render();
}

/* ---- adding ---- */

const chordBeats = () => chordLength * state.project.bpb;

/* chords start on the bar the playhead is in */
const insertBeat = () => Math.floor(playheadBeat() / state.project.bpb + 1e-6) * state.project.bpb;

function show(track, message) {
  state.trackId = track.id;
  state.selection.clear();
  commit();
  renderPanels();
  scrollToNotes();
  showStatus(message);
  render();
}

function insertChords(chords, message) {
  const track = addChords(chords, chordStyle);
  if (chordPage === 'genres' && genre && genreSound) track.inst = genre.inst;
  const last = chords[chords.length - 1];
  const wasPlaying = player.playing;
  /* move on to the next free bar, so that tapping one chord after another builds a song */
  if (!wasPlaying) player.position = last.s + last.l;
  show(track, message);
  if (wasPlaying) return restartIfPlaying();
  const end = (player.position - view.scrollX) * view.zoomX;
  if (end > view.width - 160) view.scrollX = player.position - (view.width * 0.5) / view.zoomX;
  requestDraw();
}

function hearChords(chords) {
  previewNotes(
    writeChords(placeChords(chords, 0, Math.min(chordBeats(), state.project.bpb)), chordStyle),
    'synth',
    chordInstrument(),
  );
}

function chordInstrument() {
  if (chordPage === 'genres' && genre && genreSound) return genre.inst;
  return state.project.tracks.find((t) => t.role === 'chords' && t.type === 'synth' && t.idea)?.inst ?? 'piano';
}

/* the ready-made rows on the page that is open */
const shownRows = () => (chordPage === 'genres' ? genre.progressions : PROGRESSIONS);

const drumKit = () => state.project.tracks.find((t) => t.role === 'drums' && t.type === 'drums')?.inst ?? 'punch';

const hear = {
  chords: (i) => hearChords(progressionChords(shownRows()[i], songKey())),
  beat: (i) => previewNotes(writeBeat(BEATS[i], 0, 2), 'drums', drumKit()),
};

/* plays what was just added, unless the song is already playing */
function playResult() {
  if (player.playing) return restartIfPlaying();
  play(rangeForIdeas()[0]);
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

const add = {
  chords(i) {
    const start = insertBeat();
    const progression = shownRows()[i];
    const chords = placeChords(progressionChords(progression, songKey()), start, chordBeats());
    insertChords(chords, `${progression.name} added. Add it again to repeat it, or press play to listen.`);
    if (!player.playing) play(start);
  },
  beat(i) {
    const track = addBeat(BEATS[i], chosenTrack('drums'));
    show(track, `${BEATS[i].name} beat added to ${track.name}. Try another one, or change the kit under Sound.`);
    playResult();
  },
  bass(i) {
    const track = addBass(BASS_STYLES[i].id, chosenTrack('bass'));
    show(track, `${BASS_STYLES[i].name} bass added to ${track.name}. It follows your chords.`);
    playResult();
  },
  melody(i) {
    makeMelody(MELODY_STYLES[i].id, chosenTrack('melody'));
  },
};

function makeMelody(style, target) {
  const track = addMelody(style, newSeed(), target);
  lastMelody = { style, track: track.id };
  show(track, `New melody on ${track.name}. Press again for a different one, or drag its notes.`);
  playResult();
}

/* does the last melody over, even if another track has been selected since */
function tryAnother() {
  const target = state.project.tracks.find((t) => t.id === lastMelody.track);
  makeMelody(lastMelody.style, target ?? chosenTrack('melody'));
}

async function changeMood(id) {
  const { name } = MOODS.find((mood) => mood.id === id);
  const did = applyMood(id, keepSounds);
  if (!did.length)
    return showStatus(
      id === 'fuller' ? 'It is already as full as it gets.' : 'Add some music first, then change its mood.',
    );
  const was = player.playing;
  if (was) pause();
  state.selection.clear();
  commit();
  renderPanels();
  showStatus(`${name}: ${did.join(', ')}. Undo takes it back.`);
  await matchTempo();
  play(was ? player.position : 0);
}

function onClick(e) {
  const button = e.target.closest('button');
  if (!button) return;
  const {
    chord,
    page,
    root: noteRoot,
    hear: heard,
    add: added,
    mood,
    hum,
    where,
    genre: genreId,
    list,
  } = button.dataset;
  if (hum) emit('hum', hum);
  else if (where) {
    wantsNew = where === 'new';
    render();
  } else if (mood) changeMood(mood);
  else if (page) {
    chordPage = page;
    stopPreview();
    render();
    $('ideaBody').scrollTop = 0;
  } else if (genreId || button.id === 'allGenres') {
    genre = GENRES.find(({ id }) => id === genreId) ?? null;
    stopPreview();
    render();
    $('ideaBody').scrollTop = 0;
  } else if (list) {
    genreList = list;
    render();
  } else if (button.id === 'genreSpeed') {
    setSpeed(+button.dataset.bpm);
    showStatus(`The song is now at ${button.dataset.bpm} BPM. Undo changes it back.`);
  } else if (button.id === 'moreChords') {
    showRare = !showRare;
    render();
  } else if (noteRoot !== undefined) {
    anyRoot = +noteRoot;
    render();
  } else if (chord !== undefined) {
    const [root, quality, turn] = chord.split(':');
    const chosen = { root: +root, quality, ...(turn && { turn: +turn }) };
    if (!player.playing || justListen) hearChords([chosen]);
    if (justListen) return showStatus(`${chordName(chosen)}. Nothing was added.`);
    const placed = placeChords([chosen], insertBeat(), chordBeats());
    insertChords(placed, `${chordName(chosen)} added. Tap the next chord, or press play from the start to listen.`);
  } else if (heard !== undefined) hear[tab](+heard);
  else if (added !== undefined) {
    stopPreview();
    add[tab](+added);
  } else if (button.id === 'again2') tryAnother();
}

export function initIdeas() {
  listen('bIdeas', () => setIdeasOpen($('ideas').hidden));
  listen('iNo', () => setIdeasOpen(false));
  listen('tabs', (e) => {
    const chosen = e.target.closest('[data-tab]');
    if (!chosen) return;
    const order = Object.keys(TABS);
    slide(order.indexOf(chosen.dataset.tab) - order.indexOf(tab));
    tab = chosen.dataset.tab;
    stopPreview();
    render();
    $('ideaBody').scrollTop = 0;
  });
  listen('ideaBody', onClick);
  listen(
    'ideaBody',
    (e) => {
      if (e.target.id === 'iStyle') chordStyle = e.target.value;
      if (e.target.id === 'justListen') {
        justListen = e.target.checked;
        render();
      }
      if (e.target.id === 'iTurn') {
        bottomNote = e.target.value;
        render();
      }
      if (e.target.id === 'genreSound') genreSound = e.target.checked;
      if (e.target.id === 'keepSounds') keepSounds = e.target.checked;
      if (e.target.id === 'iLength') chordLength = +e.target.value;
    },
    'change',
  );
  on('project-changed', render);
  on('track-selected', () => {
    wantsNew = null;
    render();
  });
  /* what goes well next depends on where the playhead is */
  let shownBar = null;
  on('transport-changed', () => {
    const bar = insertBeat();
    if (tab !== 'chords' || bar === shownBar) return;
    shownBar = bar;
    if (!player.playing && chordPage === 'fit') return render();
    if ($('nextBar')) $('nextBar').textContent = 'bar ' + (Math.floor(bar / state.project.bpb) + 1);
  });
}
