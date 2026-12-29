/* Joins the tracks. The sound of a track goes through its brightness, its effects, left/right and volume, and from there
   also into the shared echo and room. Then everything goes through the effects and volume of the main strip, and a
   limiter that keeps it from getting too loud. */
import { createRack } from './effects.js';

export const LOUDNESS_CURVE = 1.6;

export const toneToCutoff = (v) => 180 * 2 ** (v * 6.7);

export const volumeToGain = (v) => v ** LOUDNESS_CURVE * 1.3;

export const START_MAIN = { vol: 0.7, fx: [] };

/* the main strip of a project. Songs from before the mixer don't have one */
export const mainOf = (project) => project.main ?? START_MAIN;

/* the highest point of the sound right now, 0-1 and more */
function createMeter(ctx, node) {
  const listener = ctx.createAnalyser();
  const wave = new Float32Array((listener.fftSize = 1024));
  node.connect(listener);
  return () => {
    listener.getFloatTimeDomainData(wave);
    let peak = 0;
    for (const x of wave) peak = Math.max(peak, Math.abs(x));
    return peak;
  };
}

export function createMixer(ctx, bpm) {
  const bus = ctx.createGain(),
    lim = ctx.createDynamicsCompressor();
  bus.gain.value = 0.75;
  lim.threshold.value = -9;
  lim.knee.value = 8;
  lim.ratio.value = 8;
  lim.attack.value = 0.003;
  lim.release.value = 0.15;
  const mainRack = createRack(ctx),
    main = ctx.createGain();
  bus.connect(mainRack.input);
  mainRack.output.connect(main).connect(lim).connect(ctx.destination);
  mainRack.set([]);
  let mainMeter = null;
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
  let isNew = true;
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
        s = ctx.createGain(),
        rack = createRack(ctx),
        pan = ctx.createStereoPanner();
      /* always two sides, or a sound in the middle would get quieter on its way through */
      pan.channelCount = 2;
      pan.channelCountMode = 'explicit';
      rack.set([]);
      lp.Q.value = 0.5;
      lp.frequency.value = toneToCutoff(1);
      vol.gain.value = 0.6;
      e.gain.value = 0;
      s.gain.value = 0.1;
      inp.connect(lp).connect(rack.input);
      rack.output.connect(pan).connect(vol);
      vol.connect(bus);
      vol.connect(e).connect(echo);
      vol.connect(s).connect(room);
      chains.set(id, (c = { inp, lp, vol, e, s, rack, pan, meter: null, fresh: true }));
      return inp;
    },
    /* how loud a track is right now, or the whole song without an id */
    level(id) {
      if (id === undefined) return (mainMeter ??= createMeter(ctx, lim))();
      const c = chains.get(id);
      return c ? (c.meter ??= createMeter(ctx, c.vol))() : 0;
    },
    set(project) {
      const { tracks, bpm } = project,
        { vol, fx } = mainOf(project);
      mainRack.set(fx, bpm);
      const loud = (vol / START_MAIN.vol) ** LOUDNESS_CURVE;
      if (isNew) main.gain.value = loud;
      else main.gain.setTargetAtTime(loud, ctx.currentTime, 0.015);
      isNew = false;
      for (const [id, c] of chains)
        if (id !== 'preview' && !tracks.some((t) => t.id === id)) {
          c.rack.remove();
          c.vol.disconnect();
          chains.delete(id);
        }
      const solo = tracks.some((t) => t.solo);
      for (const t of tracks) {
        this.chain(t.id);
        const c = chains.get(t.id),
          on = solo ? t.solo : !t.mute,
          q = (p, v) => (c.fresh ? (p.value = v) : p.setTargetAtTime(v, ctx.currentTime, 0.015));
        /* everything on one side would be louder than the same sound in the middle */
        q(c.vol.gain, on ? volumeToGain(t.vol) * (1 - 0.29 * Math.abs(t.pan ?? 0)) : 0);
        c.rack.set(t.fx, bpm);
        q(c.pan.pan, t.pan ?? 0);
        q(c.lp.frequency, toneToCutoff(t.tone));
        q(c.e.gain, t.echo * 0.7);
        q(c.s.gain, t.space * 0.9);
        c.fresh = false;
      }
    },
  };
}
