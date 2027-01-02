/* "Add MP3 or sound": puts a sound file on a track of its own, just as it is. */
import { encodeWav } from '../audio/wav.js';
import { listen, showStatus } from '../dom.js';
import { renderPanels } from '../editor/panels.js';
import { scrollToNotes, view } from '../editor/view.js';
import { emit, on } from '../events.js';
import { wakeAudio } from '../playback/audio-engine.js';
import { player } from '../playback/player-state.js';
import { matchTempo } from '../playback/player.js';
import { measurePeaks } from '../playback/recording.js';
import { commit } from '../project/history.js';
import { addSound, newSourceId } from '../project/sounds.js';
import { state } from '../project/state.js';
import { recordingKey, writeRecord } from '../project/storage.js';
import { withoutEnding } from '../util.js';
import { isSheet } from './sheet-dialog.js';

const SHORTEST = 0.05; // seconds, because a single drum hit is fine

/* keeps a recording in the browser. Returns whether there was room for it */
export async function saveRecording(id, { buf, name }) {
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c));
  return writeRecord(recordingKey(id), { name, wav: await encodeWav(channels, buf.sampleRate) });
}

/* puts a sound on a new track, shows it and keeps it. options are the ones of addSound() */
export async function placeSound(buf, options) {
  const id = newSourceId();
  state.recordings.set(id, { buf, peaks: measurePeaks(buf), name: options.name });
  const track = addSound(id, { ...options, duration: buf.duration });
  state.trackId = track.id;
  state.selection.clear();
  commit();
  renderPanels();
  scrollToNotes();
  view.scrollX = Math.max(0, track.clips[0].s - 0.5);
  matchTempo();
  if (!(await saveRecording(id, { buf, name: options.name })))
    showStatus(
      `${track.name} is in, but the browser is out of space to keep it. Delete songs you don't need in My saved songs, then add it again.`,
    );
  return track;
}

async function addFiles(list) {
  const files = [...list];
  const sheets = files.filter(isSheet);
  if (sheets.length) return emit('open-sheet', { files: sheets, add: true });
  const added = [];
  const failed = [];
  for (const file of files) {
    showStatus(`Opening ${file.name}…`);
    try {
      const buf = await wakeAudio().decodeAudioData(await file.arrayBuffer());
      if (buf.duration < SHORTEST) throw new Error('Too short');
      const { bpb } = state.project;
      const at = Math.floor(player.position / bpb + 1e-6) * bpb;
      const track = await placeSound(buf, { name: withoutEnding(file.name), kind: 'file', at });
      added.push(track.name);
    } catch (error) {
      console.warn(error);
      failed.push(file.name);
    }
  }
  if (failed.length)
    return showStatus(`Your browser couldn't get any sound out of ${failed.join(', ')}. Try an MP3 or WAV version.`);
  showStatus(
    `${added.join(' and ')} added as ${added.length === 1 ? 'a track' : 'tracks'}. Drag the sound to move it, or drag an end to cut it. Rename it in the Name box.`,
  );
}

export function initSoundFile() {
  const input = document.getElementById('soundFile');
  on('add-sound', (files) => (files ? addFiles(files) : input.click()));
  listen(
    'soundFile',
    () => {
      const files = [...input.files];
      input.value = '';
      if (files.length) addFiles(files);
    },
    'change',
  );
}
