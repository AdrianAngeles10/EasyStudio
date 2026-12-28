import { Cancelled, analyseSound } from '../analysis/analyse-sound.js';
import { trimBuffer } from '../audio/buffers.js';
import { $, listen, showStatus } from '../dom.js';
import { renderPanels } from '../editor/panels.js';
import { scrollToNotes } from '../editor/view.js';
import { emit, on } from '../events.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { player } from '../playback/player-state.js';
import { matchTempo, pause } from '../playback/player.js';
import { measurePeaks } from '../playback/recording.js';
import { buildProject } from '../project/build-project.js';
import { addSong, replaceSong } from '../project/combine.js';
import { commit, history } from '../project/history.js';
import { createBlankSong } from '../project/ideas.js';
import { isSongFile } from '../project/song-file.js';
import { newSourceId } from '../project/sounds.js';
import { state } from '../project/state.js';
import { formatTime, parseTime } from '../util.js';
import { isSheet } from './sheet-dialog.js';
import { showProject } from './show-project.js';
import { placeSound, saveRecording } from './sound-file.js';

const LONGEST = 300; // seconds picked by default

let pending = null; // { buf, name, again }: the file waiting to be opened
let busy = false;
let stopRequested = false;

function showError(message) {
  $('err').hidden = !message;
  $('err').textContent = message || '';
}

function showProgress(message, share) {
  $('stage2').textContent = message;
  $('prog').firstChild.style.width = share * 100 + '%';
}

/**
 * @param options.again  the id of a song in the project to find notes in again, instead of asking for a file
 * @param options.add    suggest adding to the project rather than replacing it
 */
function openImport({ again, add } = {}) {
  const recording = state.recordings.get(again);
  if (again && !recording) return showStatus('The recording is no longer loaded. Open the file again.');
  if (again && state.project.rearranged)
    return showStatus(
      'This song has been rearranged. To find its notes again, go back to an older version in My songs.',
    );
  showError('');
  if (player.playing) pause();
  if ($('start').open) $('start').close();
  $('work').hidden = true;
  $('impGo').disabled = !again;
  $('drop').hidden = !!again;
  $('opts').hidden = !again;
  $('where').hidden = !!again;
  $('impT').textContent = again ? 'Find notes again' : add ? 'Add another song' : 'Open a song or video';
  $(add ? 'wAdd' : 'wNew').checked = true;
  if (again) {
    pending = { buf: recording.buf, name: recording.name, again };
    $('from').value = '0:00';
    $('to').value = formatTime(Math.ceil(recording.buf.duration));
  } else {
    pending = null;
    $('fName').textContent = 'Choose a file or drop it here';
    $('fInfo').textContent =
      'Use music you made or have permission to use. MP3, WAV, OGG, MP4, MOV or WebM, or a photo of sheet music, or a song file someone gave you. It stays on your computer.';
  }
  $('from').disabled = $('to').disabled = !!again;
  showOptions();
  if (!$('imp').open) $('imp').showModal();
}

const isTrackOnly = () => !pending?.again && $('wTrack').checked;
const isAdding = () => !pending?.again && $('wAdd').checked;

/* only the questions that matter for the chosen answers */
function showOptions() {
  const hum = $('kHum').checked;
  const asIs = isTrackOnly();
  $('noteOpts').hidden = asIs;
  $('adding').hidden = !isAdding();
  $('dWrap').hidden = hum || (isAdding() && !$('useDrums').checked);
  $('lWrap').hidden = hum;
  $('impGo').textContent = asIs ? 'Add as a track' : isAdding() ? 'Add this song' : 'Find the notes';
}

async function readFile(file) {
  if (!file || busy) return;
  if (isSongFile(file)) return emit('open-song-file', file);
  if (isSheet(file)) {
    const add = $('imp').open && isAdding();
    $('imp').close();
    return emit('open-sheet', { files: [file], add });
  }
  if (!$('imp').open) openImport();
  showError('');
  $('fName').textContent = file.name;
  $('fInfo').textContent = 'Reading the sound…';
  $('impGo').disabled = true;
  try {
    const buf = await wakeAudio().decodeAudioData(await file.arrayBuffer());
    if (buf.duration < 0.5) throw new Error('Too short');
    pending = { buf, name: file.name.replace(/\.[^.]+$/, '') };
    $('fInfo').textContent = formatTime(buf.duration) + ' long. Click to choose a different file.';
    $('from').value = '0:00';
    $('to').value = formatTime(Math.min(LONGEST, Math.ceil(buf.duration)));
    $('opts').hidden = false;
    $('impGo').disabled = false;
    $('sens').value = 50;
    showOptions();
    if (buf.duration > LONGEST)
      showError('This is long, so only the first 5 minutes are picked. Change the times if you want a different part.');
  } catch {
    pending = null;
    $('fInfo').textContent = 'Click to choose a different file.';
    showError("Your browser couldn't get any sound out of this file. Try an MP3, WAV or MP4 version of it.");
  }
}

/* the chosen part of the file in seconds, or null if the times make no sense */
function chosenRange() {
  if (pending.again) return [0, pending.buf.duration];
  const from = parseTime($('from').value);
  const to = Math.min(parseTime($('to').value), pending.buf.duration);
  return to - from >= 0.5 && from >= 0 ? [from, to] : null;
}

function reportResult(tracks, bpm) {
  const count = tracks.reduce((sum, track) => sum + track.notes.length, 0);
  if (!count) {
    showStatus('No clear notes found. Try "Find notes again" on the Original track with more notes picked up.');
    return;
  }
  const compare = 'Use the headphones on Original to compare with the recording.';
  showStatus(
    pending.again
      ? `Found ${count} notes. Undo brings your old ones back.`
      : isAdding()
        ? `Added ${count} notes at the tempo of your song. The arrows next to its name move it earlier or later.`
        : `Found ${count} notes at about ${bpm} BPM. ${compare} Clean removes anything that looks wrong.`,
  );
}

const PLACES = { playhead: () => Math.round(player.position / state.project.bpb) * state.project.bpb };

/* joins the new song to the open project and returns the tracks it brought */
function addToProject(song) {
  const parts = [...document.querySelectorAll('.bring:checked')].map((box) => box.value);
  if (parts.includes('melody')) parts.push('melody2');
  const place = $('place').value;
  const tracks = addSong(song, {
    place: PLACES[place]?.() ?? place,
    matchKey: $('matchKey').checked,
    parts: [...parts, 'recording'],
  });
  refresh(tracks[0].id);
  return tracks;
}

function refresh(trackId) {
  state.trackId = trackId;
  state.selection.clear();
  commit();
  renderPanels();
  scrollToNotes();
  matchTempo();
}

async function findNotes([from, to]) {
  const hum = $('kHum').checked;
  const { again, name } = pending;
  const known = state.recordings.get(again);
  const buf = again ? pending.buf : trimBuffer(pending.buf, from, to);
  /* listening is slow, so when only the options changed use what was heard last time */
  const analysis =
    known?.analysis?.hum === hum ? known.analysis : await analyseSound(buf, hum, showProgress, () => stopRequested);
  showProgress('Laying them out…', 0.97);
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the message appear
  const sourceId = again ?? newSourceId();
  const song = buildProject(analysis, {
    sourceId,
    name,
    duration: buf.duration,
    sensitivity: $('sens').value / 100,
    drums: hum ? 'no' : $('wantDrums').value,
    lineUp: $('lineUp').checked,
  });
  state.recordings.set(sourceId, { ...known, buf, peaks: measurePeaks(buf), analysis, name });
  let { tracks } = song;
  if (again) {
    replaceSong(again, song);
    refresh(tracks[0].id);
  } else if (isAdding()) tracks = addToProject(song);
  else showProject(song);
  if (!again) saveRecording(sourceId, { buf, name });
  reportResult(tracks, song.bpm);
  $('imp').close();
}

/* the whole file, without looking for notes */
function addAsTrack() {
  const { buf, name } = pending;
  $('imp').close();
  /* nobody opening their own file wants it mixed with the demo tune */
  if (state.project.demo && !history.past.length) showProject(createBlankSong());
  showStatus(`${name} added as a track. Drag the sound to move it, or drag an end to cut it.`);
  const { bpb } = state.project;
  return placeSound(buf, { name, kind: 'file', at: Math.floor(player.position / bpb + 1e-6) * bpb });
}

async function startImport() {
  if (!pending || busy) return;
  if (isTrackOnly()) return addAsTrack();
  const range = chosenRange();
  if (!range) return showError('Check the times: "to" has to be later than "from", written like 1:30.');
  busy = true;
  stopRequested = false;
  showError('');
  $('work').hidden = false;
  $('impGo').disabled = true;
  showProgress('Getting ready…', 0.02);
  try {
    await findNotes(range);
  } catch (error) {
    if (!(error instanceof Cancelled)) {
      console.error(error);
      showError('Something went wrong while finding the notes. Try a shorter part of the song.');
    }
    $('work').hidden = true;
    $('impGo').disabled = false;
  }
  busy = false;
}

function initFileDrop() {
  const mark = (over) => $('drop').classList.toggle('over', over);
  addEventListener('dragover', (e) => {
    e.preventDefault();
    mark(true);
  });
  addEventListener('dragleave', () => mark(false));
  addEventListener('drop', (e) => {
    e.preventDefault();
    mark(false);
    const files = [...e.dataTransfer.files];
    if ($('sheet').open || (files.length > 1 && files.every(isSheet))) return emit('open-sheet', { files });
    readFile(files[0]);
  });
}

export function initImportDialog() {
  listen('bOpen', () => openImport());
  on('open-song', openImport);
  listen('impGo', startImport);
  listen('impNo', () => {
    if (busy) stopRequested = true;
    else $('imp').close();
  });
  /* Escape stops the work first, and closes the dialog only when nothing is running */
  listen(
    'imp',
    (e) => {
      if (!busy) return;
      e.preventDefault();
      stopRequested = true;
    },
    'cancel',
  );
  listen(
    'file',
    (e) => {
      readFile(e.target.files[0]);
      e.target.value = '';
    },
    'change',
  );
  for (const id of ['kFull', 'kHum', 'wNew', 'wAdd', 'wTrack', 'useDrums']) listen(id, showOptions, 'change');
  initFileDrop();
}
