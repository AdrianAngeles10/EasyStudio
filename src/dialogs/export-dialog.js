import { createMixer } from '../audio/mixer.js';
import { encodeWav } from '../audio/wav.js';
import { zipFile } from '../audio/zip.js';
import { $, listen } from '../dom.js';
import { player } from '../playback/player-state.js';
import { pause, scheduleClips, scheduleNotes } from '../playback/player.js';
import { prepareRecordings } from '../playback/recording.js';
import { secondsPerBeat, songEnd, state } from '../project/state.js';
import { formatTime } from '../util.js';

let downloads = null,
  making = false;

/* on claude.ai files are saved through the page's host, which takes ZIP but not WAV; anywhere else it is a normal download */
const savesDirectly = !window.claude?.use;

async function renderSong(loop) {
  const sr = 44100,
    [a, b] = loop ? [state.project.loop.a, state.project.loop.b] : [0, songEnd()],
    len = (b - a) * secondsPerBeat(),
    n = Math.round(len * sr),
    passes = loop ? Math.max(2, Math.ceil(3 / len) + 1) : 1;
  await prepareRecordings();
  const ctx = new OfflineAudioContext(2, loop ? n * passes : n + 2 * sr, sr),
    mx = createMixer(ctx, state.project.bpm);
  mx.set(state.project.tracks);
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

/* the typed name without characters Windows refuses, and without an ending, which is added later */
const chosenName = () =>
  $('fname')
    .value.replace(/[\\/:*?"<>|]+/g, '-')
    .trim()
    .replace(/(\.(wav|zip))+$/i, '') || 'song';

export function initExportDialog() {
  if (!savesDirectly)
    window.claude.use('downloads').then((d) => {
      downloads = d;
    });

  listen('bExport', () => {
    if (player.playing) pause();
    const L = state.project.loop,
      ok = L.on && L.b - L.a >= 0.25;
    $('songLen').textContent = formatTime(songEnd() * secondsPerBeat() + 2) + ', with the last notes ringing out';
    $('loopLen').textContent = ok
      ? `Bars ${+(L.a / state.project.bpb + 1).toFixed(2)} to ${+(L.b / state.project.bpb).toFixed(2)}, repeats with no gap`
      : 'Add a loop first: drag along the top of the ruler';
    $('wLoop').disabled = !ok;
    $('wLoop').checked = ok;
    $('wSong').checked = !$('wLoop').checked;
    $('fname').value = state.project.name;
    $('expMsg').textContent = '';
    $('exp').showModal();
  });

  listen('expNo', () => $('exp').close());

  listen('expGo', async () => {
    if (making) return;
    making = true;
    const m = $('expMsg');
    m.textContent = 'Making the file…';
    $('expGo').disabled = true;
    try {
      const data = await renderSong($('wLoop').checked),
        name = chosenName();
      if (downloads) {
        await downloads.save({ filename: name + '.zip', data: await zipFile(name + '.wav', data) });
        m.textContent = `Saved ${name}.zip. Open it to get ${name}.wav.`;
      } else if (savesDirectly) {
        const l = document.createElement('a');
        l.href = URL.createObjectURL(data);
        l.download = name + '.wav';
        l.click();
        m.textContent = `Saved ${name}.wav.`;
      } else
        m.textContent =
          "This view can't save files. Open the page in a normal browser tab while signed in and try again.";
    } catch (e) {
      console.error(e);
      m.textContent =
        e?.code === 'declined'
          ? 'Not saved.'
          : e?.code === 'rate_limited'
            ? 'A save is already waiting. Answer that one, then try again.'
            : e?.code
              ? "The file couldn't be saved here (" + e.code + ').'
              : "The file couldn't be made. Try exporting a shorter section.";
    }
    making = false;
    $('expGo').disabled = false;
  });
}
