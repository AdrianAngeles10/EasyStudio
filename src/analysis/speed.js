import { nextTask } from './constants.js';

/* change speed without changing pitch (WSOLA) */
export async function changeSpeed(ctx, buf, ratio) {
  const N = 2048,
    Hs = 1024,
    Ha = Hs * ratio,
    R = 480,
    ch = buf.numberOfChannels,
    len = Math.floor(buf.length / ratio);
  const out = ctx.createBuffer(ch, Math.max(1, len), buf.sampleRate),
    X = [],
    Y = [];
  for (let c = 0; c < ch; c++) {
    X.push(buf.getChannelData(c));
    Y.push(out.getChannelData(c));
  }
  const m = X[0],
    w = new Float32Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  let prev = 0;
  for (let k = 0; k * Hs < len; k++) {
    const want = Math.round(k * Ha);
    let pos = want;
    if (k) {
      const ref = prev + Hs;
      let best = -Infinity;
      const score = (d) => {
        let s = 0,
          e = 1e-6;
        for (let i = 0; i < Hs; i += 4) {
          const v = m[want + d + i] || 0;
          s += v * (m[ref + i] || 0);
          e += v * v;
        }
        return s / Math.sqrt(e);
      };
      let bd = 0;
      for (let d = -R; d <= R; d += 8) {
        if (want + d < 0) continue;
        const s = score(d);
        if (s > best) {
          best = s;
          bd = d;
        }
      }
      const c0 = bd;
      for (let d = c0 - 7; d <= c0 + 7; d++) {
        if (want + d < 0) continue;
        const s = score(d);
        if (s > best) {
          best = s;
          bd = d;
        }
      }
      pos = want + bd;
    }
    for (let c = 0; c < ch; c++) {
      const x = X[c],
        y = Y[c],
        o = k * Hs;
      for (let i = 0; i < N && o + i < len; i++) y[o + i] += (x[pos + i] || 0) * (k === 0 && i < Hs ? 1 : w[i]);
    }
    prev = pos;
    if (k % 500 === 499) await nextTask();
  }
  return out;
}

/* changes speed and pitch separately: plays the sound faster or slower to move its pitch, after stretching it by the
   opposite amount to keep the length right */
export async function changeSpeedAndPitch(ctx, buf, speed, keys) {
  if (!keys) return changeSpeed(ctx, buf, speed);
  const rate = 2 ** (keys / 12);
  const stretched = await changeSpeed(ctx, buf, speed / rate);
  const length = Math.max(1, Math.floor(buf.length / speed));
  const offline = new OfflineAudioContext(buf.numberOfChannels, length, buf.sampleRate);
  const player = offline.createBufferSource();
  player.buffer = stretched;
  player.playbackRate.value = rate;
  player.connect(offline.destination);
  player.start();
  return offline.startRendering();
}
