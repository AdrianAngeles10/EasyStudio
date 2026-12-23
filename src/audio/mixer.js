/* Joins the tracks: volume, brightness, echo and room for each, then one limiter for everything. */
export const LOUDNESS_CURVE = 1.6;

export const toneToCutoff = (v) => 180 * 2 ** (v * 6.7);

export const volumeToGain = (v) => v ** LOUDNESS_CURVE * 1.3;

export function createMixer(ctx, bpm) {
  const bus = ctx.createGain(),
    lim = ctx.createDynamicsCompressor();
  bus.gain.value = 0.75;
  lim.threshold.value = -9;
  lim.knee.value = 8;
  lim.ratio.value = 8;
  lim.attack.value = 0.003;
  lim.release.value = 0.15;
  bus.connect(lim).connect(ctx.destination);
  const echo = ctx.createDelay(2),
    fb = ctx.createGain(),
    soft = ctx.createBiquadFilter();
  fb.gain.value = 0.38;
  soft.frequency.value = 3800;
  echo.delayTime.value = Math.min(1.9, 45 / bpm);
  echo.connect(soft).connect(fb).connect(echo);
  soft.connect(bus);
  const room = ctx.createConvolver(),
    L = Math.floor(ctx.sampleRate * 1.8),
    ir = ctx.createBuffer(2, L, ctx.sampleRate);
  let seed = 11;
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let y = 0;
    for (let i = 0; i < L; i++) {
      seed = (seed * 16807) % 2147483647;
      y += (seed / 1073741824 - 1 - y) * 0.5;
      d[i] = y * Math.exp((-5 * i) / L);
    }
  }
  room.buffer = ir;
  room.connect(bus);
  const chains = new Map();
  return {
    bpm(b) {
      echo.delayTime.setTargetAtTime(Math.min(1.9, 45 / b), ctx.currentTime, 0.05);
    },
    chain(id) {
      let c = chains.get(id);
      if (c) return c.inp;
      const inp = ctx.createGain(),
        lp = ctx.createBiquadFilter(),
        vol = ctx.createGain(),
        e = ctx.createGain(),
        s = ctx.createGain();
      lp.Q.value = 0.5;
      lp.frequency.value = toneToCutoff(1);
      vol.gain.value = 0.6;
      e.gain.value = 0;
      s.gain.value = 0.1;
      inp.connect(lp).connect(vol);
      vol.connect(bus);
      vol.connect(e).connect(echo);
      vol.connect(s).connect(room);
      chains.set(id, (c = { inp, lp, vol, e, s, fresh: true }));
      return inp;
    },
    set(tracks) {
      const solo = tracks.some((t) => t.solo);
      for (const t of tracks) {
        this.chain(t.id);
        const c = chains.get(t.id),
          on = solo ? t.solo : !t.mute,
          q = (p, v) => (c.fresh ? (p.value = v) : p.setTargetAtTime(v, ctx.currentTime, 0.015));
        q(c.vol.gain, on ? volumeToGain(t.vol) : 0);
        q(c.lp.frequency, toneToCutoff(t.tone));
        q(c.e.gain, t.echo * 0.7);
        q(c.s.gain, t.space * 0.9);
        c.fresh = false;
      }
    },
  };
}
