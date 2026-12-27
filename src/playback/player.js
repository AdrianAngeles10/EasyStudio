import { playClip } from '../audio/recording-clip.js';
import { playDrum, playNote, prepareNote } from '../audio/synth.js';
import { emit } from '../events.js';
import { currentTrack, playRange, secondsPerBeat, sourceOf, state } from '../project/state.js';
import { wakeAudio } from './audio-engine.js';
import { player } from './player-state.js';
import { prepareRecordings, recordingBuffer } from './recording.js';

export function scheduleNotes(ctx, mx, from, to, at, push) {
  for (const t of state.project.tracks) {
    const out = mx.chain(t.id);
    for (const n of t.notes)
      if (n.s >= from - 1e-9 && n.s < to - 1e-9 && !state.doubtful.has(n.i)) {
        const w = at + (n.s - from) * secondsPerBeat(),
          v = n.v;
        push(
          t.type === 'drums'
            ? playDrum(ctx, out, t.inst, n.p, w, v)
            : playNote(ctx, out, t.inst, n.p, w, n.l * secondsPerBeat(), v),
          w + n.l * secondsPerBeat() + 2,
        );
      }
  }
}

export function scheduleClips(ctx, mx, from, to, at, push) {
  for (const t of state.project.tracks)
    for (const c of t.clips) {
      const buf = recordingBuffer(t);
      if (!buf) break;
      const a = Math.max(from, c.s),
        b = Math.min(to, c.s + c.l);
      if (b <= a || c.m) continue;
      const nudge = (sourceOf(t).nudge ?? 0) / 1000;
      const place = (c.o + a - c.s) * secondsPerBeat() - nudge;
      const wait = Math.max(0, -place); // nudged so late that it hasn't begun yet
      const s = playClip(
        ctx,
        mx.chain(t.id),
        buf,
        place + wait,
        at + (a - from) * secondsPerBeat() + wait,
        (b - a) * secondsPerBeat() - wait,
        c.g,
      );
      if (s) push(s, at + (b - from) * secondsPerBeat() + 0.1);
    }
}

const LOOK_AHEAD = 6; // seconds

const keepVoice = (v, end) => player.voices.push({ v, end });

/* works out one coming note at a time, so that a busy bar doesn't have to do it all at once */
function prepareNext(from) {
  const to = from + LOOK_AHEAD / secondsPerBeat();
  for (const t of state.project.tracks)
    if (t.type !== 'drums')
      for (const n of t.notes) if (n.s >= from && n.s < to && prepareNote(player.context, t.inst, n.p)) return;
}

/* the first notes have to be ready before the clock starts, or they would come in late */
function prepareStart(from) {
  for (const t of state.project.tracks)
    if (t.type !== 'drums')
      for (const n of t.notes) if (n.s >= from && n.s < from + 1) prepareNote(player.context, t.inst, n.p);
}

function scheduleAhead() {
  if (!player.playing) return;
  prepareNext(player.scheduledBeat);
  const now = player.context.currentTime,
    [a, b] = playRange();
  player.voices = player.voices.filter((x) => x.end > now);
  let goal = player.startBeat + (now + 0.14 - player.startTime) / secondsPerBeat();
  for (let guard = 0; guard < 8; guard++) {
    const stop = b > player.startBeat ? b : Infinity,
      to = Math.min(goal, stop);
    if (to > player.scheduledBeat) {
      scheduleNotes(
        player.context,
        player.mixer,
        player.scheduledBeat,
        to,
        player.startTime + (player.scheduledBeat - player.startBeat) * secondsPerBeat(),
        keepVoice,
      );
      player.scheduledBeat = to;
    }
    if (goal < stop) break;
    if (!state.project.loop.on) {
      if (now >= player.startTime + (b - player.startBeat) * secondsPerBeat() + 0.2) {
        pause();
        player.position = 0;
        emit('transport-changed');
      }
      break;
    }
    player.startTime += (b - player.startBeat) * secondsPerBeat();
    goal = a + (goal - b);
    player.startBeat = player.scheduledBeat = a;
    scheduleClips(player.context, player.mixer, a, b, player.startTime, keepVoice);
  }
}

export function play(from = player.position) {
  wakeAudio();
  stopVoices();
  stopPreview();
  const [a, b] = playRange();
  if (from >= b - 0.01 || (state.project.loop.on && from < a)) from = a;
  prepareStart(from);
  player.playing = true;
  player.startBeat = player.scheduledBeat = player.position = from;
  player.startTime = player.context.currentTime + 0.06;
  scheduleClips(player.context, player.mixer, from, b, player.startTime, keepVoice);
  clearInterval(player.timer);
  player.timer = setInterval(scheduleAhead, 25);
  scheduleAhead();
  emit('transport-changed');
}

export function playheadBeat() {
  if (!player.playing) return player.position;
  let p = player.startBeat + (player.context.currentTime - player.startTime) / secondsPerBeat();
  if (p < player.startBeat) {
    const [a, b] = playRange();
    p = state.project.loop.on && player.startBeat === a ? Math.max(a, b + (p - player.startBeat)) : player.startBeat;
  }
  return p;
}

function stopVoices() {
  if (!player.context) return;
  for (const x of player.voices) x.v.stop(player.context.currentTime);
  player.voices = [];
}

export function pause() {
  player.position = Math.min(playheadBeat(), playRange()[1]);
  player.playing = false;
  clearInterval(player.timer);
  stopVoices();
  emit('transport-changed');
}

export const restartIfPlaying = () => {
  if (player.playing) play(playheadBeat());
};

export function seek(b) {
  player.position = Math.max(0, b);
  if (player.playing) play(player.position);
  emit('transport-changed');
}

export function previewNote(p, v = 0.8, seconds = 0.22) {
  wakeAudio();
  const t = currentTrack(),
    out = player.mixer.chain(t.id);
  t.type === 'drums'
    ? playDrum(player.context, out, t.inst, p, player.context.currentTime + 0.005, v)
    : playNote(player.context, out, t.inst, p, player.context.currentTime + 0.005, seconds, v);
}

/* plays a few notes without adding them to the song. notes: { s, l, p, v } in beats */
export function previewNotes(notes, type, inst) {
  wakeAudio();
  stopPreview();
  const out = player.mixer.chain('preview');
  const start = player.context.currentTime + 0.03;
  const beat = secondsPerBeat();
  const play = type === 'drums' ? playDrum : playNote;
  for (const n of notes) {
    const at = start + n.s * beat;
    const voice =
      type === 'drums'
        ? play(player.context, out, inst, n.p, at, n.v)
        : play(player.context, out, inst, n.p, at, n.l * beat, n.v);
    player.previews.push(voice);
  }
}

export function stopPreview() {
  if (player.context) for (const voice of player.previews) voice.stop(player.context.currentTime);
  player.previews = [];
}

let matchCount = 0;

/* call after changing the tempo, or which recording a track plays */
export async function matchTempo() {
  const mine = ++matchCount;
  player.mixer?.bpm(state.project.bpm);
  await prepareRecordings(() => mine !== matchCount);
  if (mine !== matchCount) return;
  restartIfPlaying();
  emit('transport-changed');
}
