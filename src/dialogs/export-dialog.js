import { effectsTail } from '../audio/effects.js';
import { createMixer, mainOf } from '../audio/mixer.js';
import { encodeWav } from '../audio/wav.js';
import { $, listen } from '../dom.js';
import { on } from '../events.js';
import { player } from '../playback/player-state.js';
import { pause, scheduleClips, scheduleNotes } from '../playback/player.js';
import { prepareRecordings } from '../playback/recording.js';
import { SongFileError } from '../project/song-file.js';
import { secondsPerBeat, songEnd, state } from '../project/state.js';
import { formatTime } from '../util.js';
import { cleanName, saveFile, savingProblem } from './save-file.js';
import { makeSongFile, showSongFile } from './song-file-dialog.js';
import { openWindow } from './open-window.js';

let making = false;

/* the last notes ring out, and longer with a big reverb or many repeats */
function ringOut() {
  const { tracks, bpm } = state.project;
  const longest = Math.max(...tracks.map((track) => effectsTail(track.fx, bpm)));
  return 2 + Math.ceil(longest + effectsTail(mainOf(state.project).fx, bpm));
}

async function renderSong(loop) {
  const sr = 44100,
    [a, b] = loop ? [state.project.loop.a, state.project.loop.b] : [0, songEnd()],
    len = (b - a) * secondsPerBeat(),
    n = Math.round(len * sr),
    passes = loop ? Math.max(2, Math.ceil(3 / len) + 1) : 1;
  await prepareRecordings();
  const ctx = new OfflineAudioContext(2, loop ? n * passes : n + ringOut() * sr, sr),
    mx = createMixer(ctx, state.project.bpm);
  mx.set(state.project);
  const none = () => {};
  for (let p = 0; p < passes; p++) {
    scheduleClips(ctx, mx, a, b, (p * n) / sr, none);
    scheduleNotes(ctx, mx, a, b, (p * n) / sr, none);
  }
  const r = await ctx.startRendering();
  let ch = [r.getChannelData(0), r.getChannelData(1)];
  if (loop) ch = ch.map((c) => c.slice(n * (passes - 1), n * passes));
  return encodeWav(ch, sr);
}

/* the list of what is inside only matters for a song file */
function showChoice() {
  const isFile = $('wFile').checked;
  $('share').hidden = !isFile;
  $('expMsg').textContent = '';
  if (isFile) showSongFile();
}

function openExport({ share = false } = {}) {
  if (player.playing) pause();
  const L = state.project.loop,
    ok = L.on && L.b - L.a >= 0.25;
  $('songLen').textContent = formatTime(songEnd() * secondsPerBeat() + ringOut()) + ', with the last notes ringing out';
  $('loopLen').textContent = ok
    ? `Bars ${+(L.a / state.project.bpb + 1).toFixed(2)} to ${+(L.b / state.project.bpb).toFixed(2)}, repeats with no gap`
    : 'Add a loop first: drag along the top of the ruler';
  $('wLoop').disabled = !ok;
  $('wLoop').checked = ok;
  $('wSong').checked = !ok;
  $('fname').value = state.project.name;
  $('wFile').checked = share;
  $('shareSounds').checked = false;
  showChoice();
  openWindow($('exp'));
}

export function initExportDialog() {
  listen('bExport', () => openExport());
  on('share-song', () => openExport({ share: true }));
  for (const id of ['wSong', 'wLoop', 'wFile']) listen(id, showChoice, 'change');

  listen('expNo', () => $('exp').close());

  listen('expGo', async () => {
    if (making) return;
    making = true;
    const m = $('expMsg');
    m.textContent = 'Making the file…';
    $('expGo').disabled = true;
    try {
      const isFile = $('wFile').checked;
      const data = isFile ? await makeSongFile() : await renderSong($('wLoop').checked);
      m.textContent = await saveFile(data, cleanName($('fname').value), isFile ? 'txt' : 'wav');
    } catch (e) {
      console.error(e);
      m.textContent = savingProblem(
        e,
        e instanceof SongFileError ? e.message : "The file couldn't be made. Try exporting a shorter section.",
      );
    }
    making = false;
    $('expGo').disabled = false;
  });
}
