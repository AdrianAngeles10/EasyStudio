/* Saving a song as a file someone else can open and change, and opening one. */
import { encodeWav } from '../audio/wav.js';
import { $, listen, showStatus } from '../dom.js';
import { on } from '../events.js';
import { measurePeaks } from '../playback/recording.js';
import {
  SongFileError,
  cleanSong,
  describeSong,
  readSongFile,
  trimSound,
  writeSongFile,
} from '../project/song-file.js';
import { newSourceId } from '../project/sounds.js';
import { state } from '../project/state.js';
import { escapeHtml } from '../util.js';
import { showSaved } from './show-project.js';
import { saveRecording } from './sound-file.js';
import { openWindow } from './open-window.js';

const BIGGEST = 400e6;

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const fromBase64 = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;

const recordedTracks = () => state.project.tracks.filter((track) => track.type === 'audio');

/* sounds only go in when the person has ticked the box */
const chosenSong = () => cleanSong(state.project, (id) => $('shareSounds').checked && state.recordings.has(id));

/* shows exactly what someone who gets the file can see */
export function showSongFile() {
  const recorded = recordedTracks();
  $('shareSoundsRow').hidden = !recorded.length;
  $('shareNames').textContent = recorded.map((track) => track.name).join(', ');
  try {
    const { song } = chosenSong();
    $('shareList').innerHTML = describeSong(song)
      .map((line) => `<li>${escapeHtml(line)}</li>`)
      .join('');
    const left = recorded.length - song.tracks.filter((track) => track.type === 'audio').length;
    $('shareLeft').textContent = left ? 'Recorded sounds are left out.' : '';
  } catch (error) {
    $('shareList').innerHTML = `<li>${escapeHtml(error.message)}</li>`;
    $('shareLeft').textContent = '';
  }
}

/* the open song as a text file */
export async function makeSongFile() {
  const { song, sourceIds } = chosenSong();
  const sounds = {};
  for (const [i, source] of song.sources.entries()) {
    if (!song.tracks.some((track) => track.type === 'audio' && track.source === source.id)) continue;
    const { buf } = state.recordings.get(sourceIds[i]);
    const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c));
    sounds[source.id] = await toBase64(
      await encodeWav(trimSound(song, source, channels, buf.sampleRate), buf.sampleRate),
    );
  }
  return new Blob([writeSongFile(song, sounds)], { type: 'text/plain' });
}

async function openSongFile(file) {
  showStatus(`Opening ${file.name}…`);
  try {
    if (file.size > BIGGEST) throw new SongFileError('This file is too big to open.');
    const { song, sounds } = readSongFile(await file.text());
    const context = new OfflineAudioContext(2, 1, 44100);
    let hasRoom = true;
    for (const source of song.sources) {
      const old = source.id;
      source.id = newSourceId();
      for (const track of song.tracks) if (track.source === old) track.source = source.id;
      if (!sounds[old]) continue;
      const buf = await context.decodeAudioData(fromBase64(sounds[old])).catch(() => {
        throw new SongFileError("A sound in this song file couldn't be read. Ask for the file again.");
      });
      state.recordings.set(source.id, { buf, peaks: measurePeaks(buf), name: source.name });
      hasRoom = (await saveRecording(source.id, { buf, name: source.name })) && hasRoom;
    }
    for (const id of ['start', 'songs', 'imp']) if ($(id).open) $(id).close();
    await showSaved(song);
    showStatus(
      hasRoom
        ? `${song.name} is open. Your changes are saved in your own copy. You can rename it in Saved songs.`
        : `${song.name} is open, but the browser is out of space to keep its sounds. Delete songs you don't need in My saved songs.`,
    );
  } catch (error) {
    if (!(error instanceof SongFileError)) console.error(error);
    const problem = error instanceof SongFileError ? error.message : "This song file couldn't be opened.";
    showStatus(problem);
    $('songFileSay').textContent = problem;
    openWindow($('songFileProblem'));
  }
}

export function initSongFile() {
  const choose = () => $('songFile').click();
  on('open-song-file', (file) => (file ? openSongFile(file) : choose()));
  listen('sShared', choose);
  listen('gOpenFile', choose);
  listen('shareSounds', showSongFile, 'change');
  listen('songFileOk', () => $('songFileProblem').close());
  listen(
    'songFile',
    (e) => {
      const [file] = e.target.files;
      e.target.value = '';
      if (file) openSongFile(file);
    },
    'change',
  );
}
