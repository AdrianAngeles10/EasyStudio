/* Records the microphone in time with the song: a count of four, then clicks, the song or silence. */
import { trimBuffer } from '../audio/buffers.js';
import { secondsPerBeat, state } from '../project/state.js';
import { player } from './player-state.js';
import { pause, play } from './player.js';

const COUNT_IN = 4; // beats
const LEAD = 0.3; // seconds kept from before the first beat, for people who start early
const PLAY_DELAY = 0.06; // play() starts this much later than it is called
const SHORTEST = 0.3;

/* the loop if there is one, else from the bar with the playhead for as long as the person likes */
export function whereToRecord() {
  const { loop, bpb } = state.project;
  if (loop.on && loop.b > loop.a) return { from: loop.a, beats: loop.b - loop.a };
  return { from: Math.floor(player.position / bpb + 1e-6) * bpb, beats: Infinity };
}

function click(context, at, isFirst) {
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.value = isFirst ? 1760 : 1320;
  volume.gain.setValueAtTime(0.25, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  tone.connect(volume).connect(context.destination);
  tone.start(at);
  tone.stop(at + 0.06);
  return tone;
}

/* what to say when the microphone couldn't be opened */
export const microphoneProblem = (error) =>
  ({
    NotAllowedError:
      'The microphone is blocked. If you just allowed it, press Record again. If not, allow it in your browser, or record yourself with another app and use that recording.',
    NotFoundError: 'No microphone was found. Plug one in, or use a recording from another device.',
  })[error.name] ?? "The microphone couldn't be started. Close other apps that use it and try again.";

/**
 * Starts counting in and recording.
 * @param mic      from openMicrophone()
 * @param timing   'flash' for a silent count, 'clicks', 'song', or 'free' to start at once
 * @param longest  seconds
 */
export function startTake(context, mic, { timing, longest }) {
  const { from, beats } = whereToRecord();
  const beat = secondsPerBeat();
  const isFree = timing === 'free';
  const limit = Math.min(longest, beats * beat);
  let zero = context.currentTime + (isFree ? 0 : 0.3 + COUNT_IN * beat); // when the first beat is
  let timer = 0;
  const clicks = [];
  if (!isFree) for (let i = 0; i < COUNT_IN; i++) clicks.push(click(context, zero - (COUNT_IN - i) * beat, i === 0));
  if (timing === 'clicks')
    for (let i = 0; i * beat < limit; i++) clicks.push(click(context, zero + i * beat, i % state.project.bpb === 0));
  if (timing === 'song')
    timer = setTimeout(
      () => {
        play(from);
        zero = player.startTime; // when it really began
      },
      (zero - context.currentTime - PLAY_DELAY) * 1000,
    );

  /* lets go of the microphone and returns what it heard */
  function stop() {
    clearTimeout(timer);
    for (const tone of clicks) tone.stop();
    const heard = mic.stop();
    if (player.playing) pause();
    return heard;
  }

  /* stops. Returns { buffer, zero }, where zero is when the first beat is, in seconds from the start of the buffer, or
     null without a beat. Returns null when it was too short */
  function finish() {
    const { samples, rate, start } = stop();
    if (context.currentTime - zero < SHORTEST || start === null) return null;
    /* sound takes a moment to reach the ears, so people following it are late by that much */
    const isFollowing = timing === 'clicks' || timing === 'song';
    const late = isFollowing ? (context.outputLatency || 0) + (context.baseLatency || 0) : 0;
    const begin = isFree ? 0 : Math.max(0, zero + late - LEAD - start);
    const end = zero + late + limit - start + 0.1;
    const whole = new AudioBuffer({ length: Math.max(1, samples.length), sampleRate: rate });
    whole.copyToChannel(samples, 0);
    return {
      buffer: trimBuffer(whole, begin, Math.min(whole.duration, end)),
      zero: isFree ? null : zero + late - start - begin,
    };
  }

  return {
    limit,
    time: () => context.currentTime - zero, // seconds since the first beat
    level: () => mic.level(),
    finish,
    cancel: stop,
  };
}

/* the count and the loudness bar of a recording window. Call for every frame */
export function showTake(take, { beats, level, isFree }) {
  const time = take.time();
  const place = time / secondsPerBeat();
  const beat = Math.floor(place);
  const lit = isFree ? -1 : ((beat % 4) + 4) % 4;
  /* the light goes out halfway, so that every beat is a flash */
  const isFlash = place - beat < 0.5;
  [...beats.children].forEach((dot, i) => dot.classList.toggle('on', i === lit && isFlash));
  beats.hidden = isFree;
  level.firstElementChild.style.width = Math.min(100, Math.sqrt(take.level()) * 160) + '%';
  return time < 0 ? `Get ready… ${-beat}` : `Recording ${Math.floor(time)} s. Press Stop when you are done.`;
}
