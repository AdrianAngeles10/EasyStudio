/* one slice of the recording, with tiny fades so cuts don't click */
export function playClip(ctx, out, buf, from, t, dur, gain) {
  if (from >= buf.duration || dur < 0.003) return null;
  dur = Math.min(dur, buf.duration - from);
  const s = ctx.createBufferSource(),
    g = ctx.createGain(),
    f = Math.min(0.005, dur / 3);
  s.buffer = buf;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + f);
  g.gain.setValueAtTime(gain, t + dur - f);
  g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(g).connect(out);
  s.start(t, from, dur);
  s.onended = () => g.disconnect();
  return {
    stop(at) {
      g.gain.cancelScheduledValues(at);
      g.gain.setTargetAtTime(0, at, 0.005);
      try {
        s.stop(at + 0.04);
      } catch {}
    },
  };
}
