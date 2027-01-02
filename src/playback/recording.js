import { separateInBackground } from '../analysis/in-background.js';
import { changeSpeedAndPitch } from '../analysis/speed.js';
import { $, showStatus } from '../dom.js';
import { sourceOf, state } from '../project/state.js';
import { readRecord, recordingKey } from '../project/storage.js';
import { wakeAudio } from './audio-engine.js';
import { player } from './player-state.js';

/* A recording track plays its whole recording ("buf"), only its drums or only its music, fitted to the project's tempo
   and key. Making a fitted copy takes a while, so the copies are kept in player.fitted until they no longer fit. */

const isClose = (a, b) => Math.abs(a - b) < 0.0005;

const partOf = (track) => track.part || 'buf';

const fitFor = (track) => {
  const source = sourceOf(track);
  return { speed: state.project.bpm / source.bpm, keys: source.shift };
};

const audioTracks = () =>
  state.project.tracks.filter((track) => track.type === 'audio' && state.recordings.has(track.source));

/* the sound to play for a track, or null while it is still being made */
export function recordingBuffer(track) {
  const recording = state.recordings.get(track.source);
  if (!recording) return null;
  const { speed, keys } = fitFor(track);
  if (isClose(speed, 1) && !keys) return recording[partOf(track)] ?? null;
  const copy = player.fitted.get(track.source + partOf(track));
  return copy && isClose(copy.speed, speed) && copy.keys === keys ? copy.buffer : null;
}

/* splits a recording into drums and everything else, the first time either is needed */
const splitting = new Map();

function splitRecording(recording) {
  if (recording.drums) return Promise.resolve();
  if (!splitting.has(recording))
    splitting.set(
      recording,
      (async () => {
        const { numberOfChannels, length, sampleRate } = recording.buf;
        const make = () => new AudioBuffer({ numberOfChannels, length, sampleRate });
        const drums = make(),
          music = make();
        for (let c = 0; c < numberOfChannels; c++) {
          const tell = (p) =>
            showStatus(`Pulling the drums and music apart… ${Math.round(((c + p) / numberOfChannels) * 100)}%`);
          const sound = recording.buf.getChannelData(c);
          const { hits, tune } = await separateInBackground(sound, sampleRate, [2048, 512, 8, 12, 2], tell);
          drums.copyToChannel(hits, c);
          music.copyToChannel(tune, c);
        }
        Object.assign(recording, { drums, music });
        showStatus('Split into drums and music.');
      })().finally(() => splitting.delete(recording)),
    );
  return splitting.get(recording);
}

/* makes every fitted copy the project needs. stale() says whether to give up because something changed again */
export async function prepareRecordings(stale = () => false) {
  for (const track of audioTracks()) {
    const recording = state.recordings.get(track.source);
    if (partOf(track) !== 'buf') await splitRecording(recording);
    if (stale()) return;
    if (recordingBuffer(track)) continue;
    const { speed, keys } = fitFor(track);
    const before = $('say').textContent;
    const waiting = 'Fitting the recording to the song…';
    showStatus(waiting);
    const buffer = await changeSpeedAndPitch(wakeAudio(), recording[partOf(track)], speed, keys);
    if (stale()) return;
    player.fitted.set(track.source + partOf(track), { speed, keys, buffer });
    if ($('say').textContent === waiting) showStatus(before);
  }
}

const PEAKS_PER_SECOND = 200;

/* the loudest point in every 5 ms, scaled so the loudest of all is 1, for drawing the waveform */
export function measurePeaks(buffer) {
  const left = buffer.getChannelData(0),
    right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left,
    step = buffer.sampleRate / PEAKS_PER_SECOND,
    peaks = new Float32Array(Math.ceil(buffer.duration * PEAKS_PER_SECOND));
  let loudest = 0.01;
  for (let i = 0; i < peaks.length; i++) {
    for (let j = Math.floor(i * step); j < (i + 1) * step && j < left.length; j += 2)
      peaks[i] = Math.max(peaks[i], Math.abs(left[j] + right[j]) / 2);
    loudest = Math.max(loudest, peaks[i]);
  }
  return peaks.map((p) => p / loudest);
}

/* reads the saved recordings of a project that was just opened */
export async function loadRecordings(project) {
  const context = new OfflineAudioContext(2, 1, 44100);
  for (const { id } of project.sources) {
    if (state.recordings.has(id)) continue;
    const saved = await readRecord(recordingKey(id));
    if (!saved) continue;
    const buf = await context.decodeAudioData(await saved.wav.arrayBuffer());
    state.recordings.set(id, { buf, peaks: measurePeaks(buf), name: saved.name });
  }
}
