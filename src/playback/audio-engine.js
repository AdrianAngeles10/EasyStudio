import { createMixer } from '../audio/mixer.js';
import { state } from '../project/state.js';
import { player } from './player-state.js';

export function wakeAudio() {
  if (!player.context) {
    player.context = new (window.AudioContext || webkitAudioContext)({ sampleRate: 44100 });
    player.mixer = createMixer(player.context, state.project.bpm);
    player.mixer.set(state.project.tracks);
  }
  if (player.context.state !== 'running') player.context.resume();
  return player.context;
}
