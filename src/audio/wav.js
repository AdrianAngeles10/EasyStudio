import { takeBreak } from '../util.js';

export async function encodeWav(chs, sr) {
  const n = chs[0].length,
    c = chs.length,
    b = new DataView(new ArrayBuffer(44 + n * c * 2)),
    s = (o, t) => [...t].forEach((x, i) => b.setUint8(o + i, x.charCodeAt(0)));
  s(0, 'RIFF');
  b.setUint32(4, 36 + n * c * 2, true);
  s(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, c, true);
  b.setUint32(24, sr, true);
  b.setUint32(28, sr * c * 2, true);
  b.setUint16(32, c * 2, true);
  b.setUint16(34, 16, true);
  s(36, 'data');
  b.setUint32(40, n * c * 2, true);
  let pk = 0;
  for (const x of chs)
    for (const v of x) {
      const a = Math.abs(v);
      if (a > pk) pk = a;
    }
  const k = pk > 0.98 ? 0.98 / pk : 1;
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < c; j++, o += 2) b.setInt16(o, Math.round(chs[j][i] * k * 32767), true);
    if (i % 65536 === 65535) await takeBreak();
  }
  return new Blob([b], { type: 'audio/wav' });
}
