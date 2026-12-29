import assert from 'node:assert/strict';
import test from 'node:test';
import { STARTERS } from '../src/music/library.js';
import { createStarter } from '../src/project/ideas.js';
import { buildSheetProject, playOrder } from '../src/project/sheet-project.js';
import { drawPicture, drawScoreRows } from '../src/sheet/draw-score.js';
import { findStaves } from '../src/sheet/find-staves.js';
import { readScore } from '../src/sheet/read-score.js';
import { signsFor, spell, timeFor, writeScore } from '../src/sheet/write-score.js';

/* ---- reading ---- */

/* a white page with rows of five lines, leaning a little like a photo does */
function paper(tops, { space = 12, lean = 0, joined = false } = {}) {
  const width = 900;
  const height = 700;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const dot = (x, y) => data.fill(20, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (const top of tops)
    for (let line = 0; line < 5; line++)
      for (let x = 60; x < 840; x++)
        for (const thick of [0, 1]) dot(x, Math.round(top + line * space + lean * (x - 60)) + thick);
  if (joined) for (let y = tops[0]; y < tops[1] + 4 * space; y++) for (const x of [60, 61, 62]) dot(x, y);
  return { width, height, data };
}

test('finds every staff, also when the photo leans', () => {
  for (const lean of [0, 0.03, -0.05]) {
    const { staves, space } = findStaves(paper([100, 300, 500], { lean }));
    assert.equal(staves.length, 3, `leaning ${lean}`);
    assert.ok(Math.abs(space - 12) < 1);
    const [x, y] = staves[0].toPage(400, 72); // a spot on the middle line
    assert.ok(Math.abs(y * 700 - (124 + lean * (x * 900 - 60))) < 2.5);
  }
});

test('staves joined at the left are played together', () => {
  const systems = (options) => findStaves(paper([100, 240, 500], options)).staves.map((staff) => staff.system);
  assert.deepEqual(systems({ joined: true }), [0, 0, 1]);
  assert.deepEqual(systems(), [0, 1, 2]);
});

test('a blank page has no staves', () => {
  assert.deepEqual(findStaves(paper([])).staves, []);
});

/* what the network says about a symbol when it is sure. length: 0 whole, 1 half, 2 quarter, 3 eighth */
const one = (count, i, p = 1) => Array.from({ length: count }, (_, k) => (k === i ? p : (1 - p) / (count - 1)));
const event = (kind, x, step, length, { dots = 0, triplet = 0, tie = false, p = 1 } = {}) => ({
  kind,
  x,
  y: 72 - step * 4,
  lengths: one(7, length, p),
  dots: one(3, dots, p),
  tuplet: one(3, triplet),
  tie,
});
const note = (...args) => event('note', ...args);
const rest = (x, length) => event('rest', x, 0, length);
const sign = (kind, x, step = 0) => ({ kind, x, y: 72 - step * 4 });
const page = (...staves) => [staves.map((symbols, i) => ({ system: 0, i, symbols }))];
const simple = (notes) => notes.map(({ s, l, p }) => [s, l, p]);

test('reads pitches from the clef, the key and signs that last for a bar', () => {
  /* G clef, F sharp in the key: F, F natural, F again, then F in the next bar */
  const { parts, key } = readScore(
    page([
      sign('cG', 20, -2),
      sign('ks', 40, 4),
      { ...sign('time', 60), time: '4/4' },
      note(100, 4, 2),
      sign('an', 130, 4),
      note(142, 4, 2),
      note(180, 4, 1),
      sign('bar', 220),
      note(240, 4, 0),
    ]),
  );
  assert.equal(key, 1);
  assert.deepEqual(simple(parts[0]), [
    [0, 1, 78],
    [1, 1, 77],
    [2, 2, 77],
    [4, 4, 78],
  ]);
});

test('two staves share one clock', () => {
  const time = { ...sign('time', 60), time: '4/4' };
  const { parts, bars } = readScore(
    page(
      [sign('cG', 20, -2), time, note(100, 0, 3), note(130, 1, 3), note(160, 2, 2), note(220, 0, 1), sign('bar', 280)],
      [sign('cF', 20, 2), time, note(100, 0, 1), note(220, -2, 1), sign('bar', 280)],
    ),
  );
  assert.deepEqual(
    parts[1].map((n) => [n.s, n.p]),
    [
      [0, 50],
      [2, 47],
    ],
  );
  assert.ok(bars[0].fits);
});

test('a tie makes one long note, but a slur does not', () => {
  const time = { ...sign('time', 60), time: '4/4' };
  const { parts } = readScore(
    page([sign('cG', 20, -2), time, note(100, 0, 1, { tie: true }), note(160, 0, 2, { tie: true }), note(200, 1, 2)]),
  );
  assert.deepEqual(simple(parts[0]), [
    [0, 3, 71],
    [3, 1, 72],
  ]);
});

test('a doubtful length changes when the bar does not add up', () => {
  const time = { ...sign('time', 60), time: '3/4' };
  const unsure = note(100, 0, 1, { p: 0.6 });
  unsure.lengths = [0, 0.6, 0.4, 0, 0, 0, 0];
  const { parts, bars } = readScore(
    page([sign('cG', 20, -2), time, unsure, note(140, 1, 2), rest(180, 2), sign('bar', 220)]),
  );
  assert.deepEqual(simple(parts[0]), [
    [0, 1, 71],
    [1, 1, 72],
  ]);
  assert.ok(bars[0].fits);
});

test('a short first bar leads into the second', () => {
  const time = { ...sign('time', 60), time: '4/4' };
  const { parts } = readScore(
    page([sign('cG', 20, -2), time, note(100, 0, 2), sign('bar', 130), note(160, 1, 0), sign('bar', 220)]),
  );
  assert.deepEqual(
    parts[0].map((n) => n.s),
    [3, 4],
  );
});

test('repeated bars are played twice when asked', () => {
  const bars = [{}, { starts: true }, { ends: true }, {}];
  assert.deepEqual(playOrder(bars, true), [0, 1, 2, 1, 2, 3]);
  assert.deepEqual(playOrder(bars, false), [0, 1, 2, 3]);
  assert.deepEqual(playOrder([{ ends: true }, {}], true), [0, 0, 1]);
});

test('what was read becomes a song in the right key', () => {
  const time = { ...sign('time', 60), time: '4/4' };
  const read = readScore(page([sign('cG', 20, -2), time, note(100, 1, 1), note(160, -1, 1), sign('bar', 220)]));
  const song = buildSheetProject(read, { name: 'Page', bpm: 90, repeats: false });
  assert.deepEqual(song.key, { root: 9, minor: true }, 'it ends on A');
  assert.equal(song.tracks.length, 1);
  assert.equal(song.tracks[0].source, song.sources[0].id);
});

/* ---- writing ---- */

test('notes are spelled to suit the key', () => {
  const letters = 'CDEFGAB';
  const name = (pitch, key) => {
    const { white, change } = spell(pitch, signsFor(key), key.minor);
    return letters[white % 7] + { '-1': 'b', 0: '', 1: '#' }[change] + Math.floor(white / 7);
  };
  assert.equal(name(66, { root: 7, minor: false }), 'F#4');
  assert.equal(name(66, { root: 1, minor: false }), 'Gb4');
  assert.equal(name(68, { root: 9, minor: true }), 'G#4');
  assert.equal(name(70, { root: 5, minor: false }), 'Bb4');
  assert.equal(name(60, { root: 0, minor: false }), 'C4');
});

test('bars of any length get a time signature', () => {
  assert.deepEqual([4, 3, 1.5, 4.5].map(timeFor), [
    [4, 4],
    [3, 4],
    [3, 8],
    [9, 8],
  ]);
});

test('every bar of every ready-made song is exactly full', () => {
  for (const starter of STARTERS) {
    const song = createStarter(starter, 3);
    const score = writeScore(song, song.tracks);
    for (const staff of score.staves)
      staff.bars.forEach(({ events }, b) => {
        let now = b * score.barTicks;
        for (const event of events) {
          assert.equal(event.from, now, `${starter.name}, ${staff.name}, bar ${b + 1}`);
          now += event.ticks;
        }
        assert.equal(now, (b + 1) * score.barTicks);
      });
    assert.doesNotMatch(drawScoreRows(score, 100), /NaN|undefined|Infinity/);
  }
});

test('triplets are written as triplets', () => {
  const song = createStarter(STARTERS[0], 1);
  const [track] = song.tracks;
  track.notes = [0, 1 / 3, 2 / 3].map((s) => ({ s, l: 0.3, p: 72, v: 0.8 }));
  const { events } = writeScore(song, [track]).staves[0].bars[0];
  assert.deepEqual(
    events.slice(0, 3).map((e) => [e.ticks, e.triplet]),
    [
      [4, 0],
      [4, 0],
      [4, 0],
    ],
  );
});

test('names typed by people cannot break the picture', () => {
  const song = createStarter(STARTERS[0], 1);
  song.name = '<script>&"';
  song.tracks[0].name = '</text><b>';
  const { svg } = drawPicture(writeScore(song, song.tracks), 100);
  assert.doesNotMatch(svg(10), /<script|<b>/);
});

test('a hand that moves to the other staff keeps the time', () => {
  const time = { ...sign('time', 60), time: '4/4' };
  /* the left hand plays eight eighths: five on its own staff and three on the upper one, under a melody */
  const { parts, bars } = readScore(
    page(
      [sign('cG', 20, -2), time, note(100, 6, 2), note(140, 5, 1), note(200, -1, 3), note(220, 3, 3), note(240, -1, 3)],
      [sign('cF', 20, 2), time, note(100, -3, 3), note(120, 4, 3), note(140, 6, 3), note(160, 4, 3), note(180, 6, 3)],
    ),
  );
  assert.ok(bars[0].fits);
  assert.deepEqual(parts[0].map((n) => n.s), [0, 1, 2.5, 3, 3.5]); // prettier-ignore
  assert.deepEqual(parts[1].map((n) => n.s), [0, 0.5, 1, 1.5, 2]); // prettier-ignore
});

test('staves that play together are cut out with one scale, so that their bars line up', () => {
  /* the lines of the lower staff are a little closer together */
  const upper = paper([100], { space: 7.4 });
  const lower = paper([240], { space: 7 });
  const both = { ...upper, data: upper.data.map((v, i) => Math.min(v, lower.data[i])) };
  for (let y = 100; y < 268; y++)
    for (const x of [60, 61, 62]) both.data.fill(20, (y * 900 + x) * 4, (y * 900 + x) * 4 + 3);
  const { staves } = findStaves(both);
  assert.deepEqual(staves.map((staff) => staff.system), [0, 0]); // prettier-ignore
  for (const x of [50, 400, 800]) assert.equal(staves[0].toPage(x, 72)[0], staves[1].toPage(x, 72)[0]);
});

test('faint notes far outside the staff are chord names', () => {
  const ghost = { ...note(140, 10, 0), sure: 0.45 };
  const { parts } = readScore(page([sign('cG', 20, -2), { ...note(100, 10, 2), sure: 0.9 }, ghost, note(180, 0, 2)]));
  assert.equal(parts[0].length, 2);
});
