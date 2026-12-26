/* "Hum or beatbox": records the microphone and turns it into a melody, a bass line or drums for the open song. */
import { readBeatbox } from '../analysis/beatbox.js';
import { MODEL_RATE } from '../analysis/constants.js';
import { findTempo, measurePulse } from '../analysis/tempo.js';
import { followPitch, readNotes } from '../analysis/voice.js';
import { toMono } from '../audio/buffers.js';
import { DRUM_NAMES } from '../audio/drum-kits.js';
import { canRecord, openMicrophone } from '../audio/microphone.js';
import { $, listen, showStatus } from '../dom.js';
import { renderPanels } from '../editor/panels.js';
import { scrollToNotes, view } from '../editor/view.js';
import { on } from '../events.js';
import { keyName } from '../music/theory.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { player } from '../playback/player-state.js';
import { matchTempo, pause, play, previewNotes, stopPreview } from '../playback/player.js';
import { microphoneProblem, showTake, startTake, whereToRecord } from '../playback/record-take.js';
import { commit } from '../project/history.js';
import { fitHummed, keyOfTune } from '../project/hummed.js';
import { addPlayed, songKey, soundForPlaying, trackForPlaying } from '../project/ideas.js';
import { state } from '../project/state.js';

const FULL_RATE = 44100;
const LONGEST = 60; // seconds
const LONGEST_FILE = 180;
const TOO_QUIET = 0.004;
const LEAD = 0.3; // seconds to hear from before the first note

const TIPS = {
  melody: 'Hum "da da da" so that each note has a clear start. It doesn\'t matter how high or low you sing.',
  bass: 'Hum "dum dum dum" at any height. It moves down to where a bass plays.',
  drums: 'Say "boom" for the kick, "ka" for the snare and "ts" for the hat. A long "tsss" is an open hat.',
};
const NAMES = { melody: 'melody', bass: 'bass line', drums: 'beat' };

let kind = 'melody';
let phase = 'ready'; // ready, asking, recording, working, done
let session = null; // while recording: what startTake() returned
let take = null; // { buffer, heard, bpm, isFree }: the last recording and what was found in it

const isBlank = () => !state.project.tracks.some((t) => t.notes.length || t.clips.length);
const hasTune = () => state.project.tracks.some((t) => t.type === 'synth' && t.notes.length);

/* ---- the window ---- */

function showError(message = '') {
  $('hErr').textContent = message;
  $('hErr').hidden = !message;
}

function show(next, message = '') {
  phase = next;
  const isBusy = phase !== 'ready' && phase !== 'done';
  $('hSetup').hidden = phase !== 'ready';
  $('hLive').hidden = phase === 'ready';
  $('hBeats').hidden = $('hLevel').hidden = phase !== 'recording';
  $('hResult').hidden = $('hAdd').hidden = phase !== 'done';
  $('hFileWrap').hidden = isBusy;
  $('hRec').hidden = phase === 'asking' || phase === 'working' || !canRecord();
  $('hRec').textContent = phase === 'recording' ? 'Stop' : phase === 'done' ? 'Record again' : 'Record';
  $('hRec').classList.toggle('main', phase !== 'done');
  $('hNo').textContent = phase === 'recording' ? 'Cancel' : 'Close';
  $('hSay').textContent = message;
  if (phase !== 'recording') $('humD').classList.remove('live');
}

function showSetup() {
  $('hTip').textContent = TIPS[kind];
  const { from, beats } = whereToRecord();
  const bar = from / state.project.bpb + 1;
  $('hWhere').textContent =
    beats < Infinity
      ? `It records over the loop, starting at bar ${bar}, and stops by itself at the end.`
      : `It goes in at bar ${bar}. You get four beats to get ready.`;
  $('hTiming').querySelector('[value=song]').disabled = isBlank();
  if (isBlank() && $('hTiming').value === 'song') $('hTiming').value = 'flash';
}

function open(wanted) {
  if (player.playing) pause();
  if (wanted) kind = wanted;
  document.querySelector(`[name=hKind][value=${kind}]`).checked = true;
  take = null;
  showError(
    canRecord() ? '' : "This browser can't record here. Record yourself with another app and open that instead.",
  );
  showSetup();
  show('ready');
  if (!$('humD').open) $('humD').showModal();
}

/* ---- recording ---- */

async function record() {
  stopPreview();
  showError();
  const timing = $('hTiming').value;
  show('asking', 'Allow the microphone if your browser asks.');
  const context = wakeAudio();
  let mic;
  try {
    await context.resume();
    const opened = await openMicrophone(context);
    if (!$('humD').open || phase !== 'asking') return opened.stop();
    mic = opened;
  } catch (error) {
    console.warn(error);
    show('ready');
    return showError(microphoneProblem(error));
  }
  take = null;
  session = Object.assign(startTake(context, mic, { timing, longest: LONGEST }), { isFree: timing === 'free' });
  show('recording');
  showBeat();
}

/* runs for every frame while recording */
function showBeat() {
  if (phase !== 'recording') return;
  if (session.time() > session.limit + 0.15) return finish();
  $('humD').classList.toggle('live', session.time() >= 0);
  const message = showTake(session, { beats: $('hBeats'), level: $('hLevel'), isFree: session.isFree });
  if ($('hSay').textContent !== message) $('hSay').textContent = message;
  requestAnimationFrame(showBeat);
}

async function finish() {
  const heard = session.finish();
  session = null;
  if (!heard) {
    show('ready');
    return showError('That was too short. Wait for the count of four, then start.');
  }
  await understand(heard.buffer, heard.zero);
}

async function openFile(file) {
  if (!file) return;
  showError();
  stopPreview();
  show('working', 'Reading the recording…');
  try {
    const buffer = await wakeAudio().decodeAudioData(await file.arrayBuffer());
    if (buffer.duration > LONGEST_FILE) {
      show('ready');
      return showError('That is over three minutes long. Use Open song or video for whole songs.');
    }
    await understand(buffer, null);
  } catch (error) {
    console.warn(error);
    show('ready');
    showError("Your browser couldn't get any sound out of this file. Try an MP3, WAV or MP4 version of it.");
  }
}

/* ---- from sound to notes ---- */

/* zero: when beat 1 is, in seconds from the start of the buffer, or null to follow the person's own speed */
async function understand(buffer, zero) {
  show('working', 'Listening…');
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the message appear
  const full = await toMono(buffer, FULL_RATE);
  const heard =
    kind === 'drums'
      ? await readBeatbox(full, FULL_RATE)
      : readNotes(await followPitch(await toMono(buffer, MODEL_RATE)));
  if (!$('humD').open) return;
  const isSilent = full.reduce((most, v) => Math.max(most, Math.abs(v)), 0) < TOO_QUIET;
  if (!heard.length) {
    show('ready');
    return showError(
      isSilent
        ? "I couldn't hear anything. Check that the right microphone is on, and get closer to it."
        : `I heard sound but no clear ${kind === 'drums' ? 'hits' : 'notes'}. Try again closer to the microphone, with less noise around you.`,
    );
  }
  let bpm = state.project.bpm;
  if (zero === null) {
    const starts = heard.map((n) => n.t);
    ({ bpm } = findTempo(
      await measurePulse(
        full,
        FULL_RATE,
        () => {},
        () => false,
      ),
      starts,
    ));
    /* half and double speed sound the same, so pick the usual one */
    while (bpm > 140) bpm /= 2;
    while (bpm < 70) bpm *= 2;
  }
  take = { buffer, heard, bpm: Math.round(bpm), zero: zero ?? heard[0].t, isFree: zero === null };
  const target = trackForPlaying(kind);
  const { from, to } = rangeOf(fit());
  const isTaken = target?.notes.some((n) => n.s >= from && n.s < to);
  $('hHowWrap').hidden = !isTaken;
  $('hHow').value = kind === 'drums' ? 'mix' : 'replace';
  $('hKeyWrap').hidden = kind === 'drums';
  $('hKey').checked = state.stayInKey;
  showResult();
}

/* a tune hummed into an empty song decides the key */
const keyToUse = () => (hasTune() ? songKey() : keyOfTune(take.heard.map((n) => ({ p: n.p, l: n.d }))));

function fit() {
  const beats = take.bpm / 60;
  const notes = take.heard.map((n) => ({ s: (n.t - take.zero) * beats, l: (n.d ?? 0) * beats, p: n.p, v: n.v }));
  const key = kind !== 'drums' && $('hKey').checked ? keyToUse() : null;
  const { beats: room } = whereToRecord();
  return fitHummed(notes, { kind, onBeat: $('hBeat').checked, key })
    .filter((n) => n.s < room - 0.01)
    .map((n) => ({ ...n, l: Math.min(n.l, room - n.s) }));
}

function rangeOf(notes) {
  const { bpb } = state.project;
  const { from, beats } = whereToRecord();
  const end = notes.reduce((most, n) => Math.max(most, n.s + n.l), 0);
  return { from, to: from + (beats < Infinity ? beats : Math.ceil(end / bpb - 0.01) * bpb) };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function describe(notes) {
  if (kind !== 'drums') return plural(notes.length, 'note');
  return DRUM_NAMES.map((name, p) => [notes.filter((n) => n.p === p).length, name.toLowerCase()])
    .filter(([count]) => count)
    .map(([count, name]) => plural(count, name))
    .join(', ');
}

function showResult() {
  const speed = take.isFree ? ` You were going at about ${take.bpm} BPM.` : '';
  show('done', `Heard ${describe(fit())}.${speed}`);
}

function hearNotes() {
  stopPreview();
  previewNotes(fit(), kind === 'drums' ? 'drums' : 'synth', soundForPlaying(kind));
}

function hearRecording() {
  stopPreview();
  const context = wakeAudio();
  const source = context.createBufferSource();
  source.buffer = take.buffer;
  source.connect(context.destination);
  source.start(0, Math.max(0, take.zero - LEAD));
  player.previews.push(source);
}

function addToSong() {
  const notes = fit();
  const { from, to } = rangeOf(notes);
  const wasEmpty = isBlank();
  const setsKey = kind !== 'drums' && !hasTune();
  const key = setsKey && keyToUse();
  const track = addPlayed(kind, notes, from, to, $('hHowWrap').hidden ? 'mix' : $('hHow').value);
  if (wasEmpty && take.isFree) state.project.bpm = take.bpm;
  if (setsKey) state.project.key = key;
  stopPreview();
  $('humD').close();
  state.trackId = track.id;
  state.selection.clear();
  commit();
  renderPanels();
  scrollToNotes();
  view.scrollX = Math.max(0, from - 0.5);
  matchTempo();
  play(from);
  const extra = setsKey ? ` Your song is now in ${keyName(key)}, so chords you add will fit.` : '';
  showStatus(`Your ${NAMES[kind]} is in, on the ${track.name} track.${extra} Undo takes it out.`);
}

/* ---- wiring ---- */

function close() {
  if (phase === 'recording') {
    session.cancel();
    session = null;
    showSetup();
    return show('ready');
  }
  $('humD').close();
}

export function initHumDialog() {
  on('hum', open);
  listen('list', (e) => e.target.id === 'hum' && open());
  listen(
    'hSetup',
    (e) => {
      if (e.target.name === 'hKind') kind = e.target.value;
      showSetup();
    },
    'change',
  );
  listen('hRec', () => {
    if (phase === 'recording') return finish();
    if (phase === 'done') {
      stopPreview();
      showSetup();
      return show('ready');
    }
    record();
  });
  listen('hNo', close);
  /* Escape and Close both let go of the microphone */
  listen(
    'humD',
    () => {
      session?.cancel();
      session = null;
      phase = 'ready';
      stopPreview();
    },
    'close',
  );
  listen(
    'hFile',
    (e) => {
      openFile(e.target.files[0]);
      e.target.value = '';
    },
    'change',
  );
  listen('hHear', hearNotes);
  listen('hMe', hearRecording);
  listen('hAdd', addToSong);
  for (const id of ['hBeat', 'hKey']) listen(id, showResult, 'change');
}
