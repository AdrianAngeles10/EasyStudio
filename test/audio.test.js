import assert from 'node:assert/strict';
import test from 'node:test';
import { DRUM_KITS, DRUM_NAMES } from '../src/audio/drum-kits.js';
import { INSTRUMENTS, INSTRUMENT_GROUPS } from '../src/audio/instruments.js';
import { renderNatural } from '../src/audio/natural-sound.js';
import { encodeWav } from '../src/audio/wav.js';
import { zipFile } from '../src/audio/zip.js';
import { SAMPLE_RATE } from './helpers.js';

test('every instrument has its own name, a group and exactly one kind of sound', () => {
  const list = Object.values(INSTRUMENTS);
  assert.ok(list.length >= 100);
  assert.equal(new Set(list.map((i) => i.name)).size, list.length);
  for (const i of list) {
    assert.ok(i.name && INSTRUMENT_GROUPS.includes(i.g));
    assert.equal([i.w, i.t, i.fm, i.ks, i.parts, i.real].filter(Boolean).length, 1, i.name);
    assert.ok(i.lv > 0 && i.lv <= 1.3 && i.r > 0, i.name);
  }
});

test('every acoustic instrument makes a clean note that dies away or repeats smoothly', () => {
  const natural = Object.values(INSTRUMENTS).filter((i) => i.real);
  assert.ok(natural.length >= 97);
  for (const { name, real } of natural) {
    const { data, rate, loop } = renderNatural(real, 220, 57);
    assert.ok(
      data.every((x) => Math.abs(x) < 2),
      name,
    );
    assert.equal(Boolean(loop), !real.fade, name);
    let biggest = 0;
    for (let i = 1; i < data.length; i++) biggest = Math.max(biggest, Math.abs(data[i] - data[i - 1]));
    const seam = loop ? data[Math.round(loop[0] * rate)] - data[data.length - 1] : data[data.length - 1];
    assert.ok(Math.abs(seam) <= biggest, name);
  }
});

test('every kit has a sound for every drum', () => {
  for (const kit of Object.values(DRUM_KITS)) {
    assert.equal(kit.d.length, DRUM_NAMES.length, kit.name);
    assert.ok(
      kit.d.every((layers) => layers.length > 0),
      kit.name,
    );
  }
});

test('writes a valid WAV file', async () => {
  const blob = await encodeWav([new Float32Array(100).fill(0.5), new Float32Array(100)], SAMPLE_RATE);
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.equal(bytes.length, 44 + 100 * 2 * 2);
  assert.equal(bytes.readUInt32LE(24), SAMPLE_RATE);
});

test('puts a file in a ZIP unchanged', async () => {
  const zip = Buffer.from(await (await zipFile('tune.wav', new Blob(['123456789']))).arrayBuffer());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt32LE(14), 0xcbf43926); // the well-known checksum of "123456789"
  assert.equal(zip.toString('latin1', 30, 38), 'tune.wav');
  assert.equal(zip.toString('latin1', 38, 47), '123456789');
});
