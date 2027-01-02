/* "Record mic": records singing, rapping or an instrument and keeps the sound itself on a track. */
import { canRecord, openMicrophone } from '../audio/microphone.js';
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { player } from '../playback/player-state.js';
import { pause, play, stopPreview } from '../playback/player.js';
import { microphoneProblem, showTake, startTake, whereToRecord } from '../playback/record-take.js';
import { state } from '../project/state.js';
import { formatTime } from '../util.js';
import { placeSound } from './sound-file.js';
import { openWindow } from './open-window.js';

const LONGEST = 600; // seconds
const TOO_QUIET = 0.004;
const FULL = 0.9; // the loudest moment after evening out
const MOST_BOOST = 12;

let phase = 'ready'; // ready, asking, recording, done
let take = null; // while recording
let result = null; // { buffer, zero, from }

const isBlank = () => !state.project.tracks.some((t) => t.notes.length || t.clips.length);

function showError(message = '') {
  $('vErr').textContent = message;
  $('vErr').hidden = !message;
}

function show(next, message = '') {
  phase = next;
  $('vSetup').hidden = phase !== 'ready';
  $('vLive').hidden = phase === 'ready';
  $('vBeats').hidden = $('vLevel').hidden = phase !== 'recording';
  $('vHear').hidden = $('vAdd').hidden = phase !== 'done';
  $('vRec').hidden = phase === 'asking' || !canRecord();
  $('vRec').textContent = phase === 'recording' ? 'Stop' : phase === 'done' ? 'Record again' : 'Record';
  $('vRec').classList.toggle('main', phase !== 'done');
  $('vNo').textContent = phase === 'recording' ? 'Cancel' : 'Close';
  $('vSay').textContent = message;
  if (phase !== 'recording') $('voice').classList.remove('live');
}

function showSetup() {
  const { from, beats } = whereToRecord();
  const bar = from / state.project.bpb + 1;
  $('vWhere').textContent =
    beats < Infinity
      ? `It records over the loop, starting at bar ${bar}, and stops by itself at the end.`
      : `It starts at bar ${bar}, where the playhead is. You get four beats to get ready.`;
  $('vTiming').querySelector('[value=song]').disabled = isBlank();
  if (isBlank() && $('vTiming').value === 'song') $('vTiming').value = 'clicks';
  show('ready');
}

function open() {
  if (player.playing) pause();
  if ($('start').open) $('start').close();
  result = null;
  if (!isBlank()) $('vTiming').value = 'song';
  showError(canRecord() ? '' : "This browser can't record here. Record yourself with another app and add that file.");
  showSetup();
  openWindow($('voice'));
}

async function record() {
  stopPreview();
  showError();
  show('asking', 'Allow the microphone if your browser asks.');
  const context = wakeAudio();
  let mic;
  try {
    await context.resume();
    mic = await openMicrophone(context);
  } catch (error) {
    console.warn(error);
    show('ready');
    return showError(microphoneProblem(error));
  }
  if (!$('voice').open || phase !== 'asking') return mic.stop();
  const { from } = whereToRecord();
  const timing = $('vTiming').value;
  take = startTake(context, mic, { timing, longest: LONGEST });
  Object.assign(take, { from, isFree: timing === 'free' });
  show('recording');
  everyFrame();
}

function everyFrame() {
  if (phase !== 'recording') return;
  if (take.time() > take.limit + 0.15) return finish();
  $('voice').classList.toggle('live', take.time() >= 0);
  const message = showTake(take, { beats: $('vBeats'), level: $('vLevel'), isFree: take.isFree });
  if ($('vSay').textContent !== message) $('vSay').textContent = message;
  requestAnimationFrame(everyFrame);
}

/* microphones are often very quiet. Makes the loudest moment as loud as in any other sound. Returns how loud it was */
function evenOut(buffer) {
  const samples = buffer.getChannelData(0);
  let loudest = 0;
  for (const v of samples) loudest = Math.max(loudest, Math.abs(v));
  if (loudest < TOO_QUIET) return loudest;
  const boost = Math.min(MOST_BOOST, FULL / loudest);
  for (let i = 0; i < samples.length; i++) samples[i] *= boost;
  return loudest;
}

function finish() {
  const { from } = take;
  const heard = take.finish();
  take = null;
  if (!heard) {
    showSetup();
    return showError('That was too short. Wait for the count of four, then start.');
  }
  if (evenOut(heard.buffer) < TOO_QUIET) {
    showSetup();
    return showError("I couldn't hear anything. Check that the right microphone is on, and get closer to it.");
  }
  result = { ...heard, from };
  show('done', `Recorded ${formatTime(heard.buffer.duration - (heard.zero ?? 0))}.`);
}

function hear() {
  stopPreview();
  const context = wakeAudio();
  const source = context.createBufferSource();
  source.buffer = result.buffer;
  source.connect(context.destination);
  source.start();
  player.previews.push(source);
}

async function add() {
  const { buffer, zero, from } = result;
  stopPreview();
  $('voice').close();
  const adding = placeSound(buffer, { name: 'Voice', kind: 'voice', at: from, lead: zero ?? 0 });
  play(from);
  showStatus('Your recording is in. If it sounds early or late, move the Timing slider at the bottom.');
  await adding;
}

function close() {
  if (phase !== 'recording') return $('voice').close();
  take.cancel();
  take = null;
  showSetup();
}

export function initVoiceDialog() {
  on('record-voice', open);
  listen('vRec', () => {
    if (phase === 'recording') return finish();
    if (phase !== 'done') return record();
    stopPreview();
    showSetup();
  });
  listen('vHear', hear);
  listen('vAdd', add);
  listen('vNo', close);
  /* Escape and Close both let go of the microphone */
  listen(
    'voice',
    () => {
      take?.cancel();
      take = null;
      phase = 'ready';
      stopPreview();
    },
    'close',
  );
}
