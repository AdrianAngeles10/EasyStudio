import assert from 'node:assert/strict';
import test from 'node:test';
import { DRUM_KITS } from '../src/audio/drum-kits.js';
import { INSTRUMENTS } from '../src/audio/instruments.js';
import {
  placeChords,
  progressionChords,
  writeBass,
  writeBeat,
  writeChords,
  writeMelody,
} from '../src/music/compose.js';
import { chordBefore, findChords } from '../src/music/find-chords.js';
import {
  BASS_STYLES,
  BEATS,
  CHORD_STYLES,
  MELODY_STYLES,
  PROGRESSIONS,
  RICH_CHORDS,
  STARTERS,
  SURPRISE_CHORDS,
} from '../src/music/library.js';
import { GENRES, GENRE_GROUPS, genreChords } from '../src/music/genres.js';
import {
  QUALITIES,
  chordName,
  chordTones,
  chordsInKey,
  fitsKey,
  keysApart,
  nameChord,
  nextChords,
  nearestInScale,
  nextInScale,
  readNumeral,
  scaleOf,
  voiceChord,
} from '../src/music/theory.js';

const C = { root: 0, minor: false };
const A_MINOR = { root: 9, minor: true };
const names = (chords) => chords.map(chordName).join(' ');

test('knows which chords fit a key', () => {
  assert.equal(names(chordsInKey(C)), 'C Dm Em F G Am Bdim');
  assert.equal(names(chordsInKey(A_MINOR)), 'Am Bdim C Dm Em F G');
  assert.equal(names(chordsInKey({ root: 7, minor: false })), 'G Am Bm C D Em F#dim');
});

test('reads chords written as numerals', () => {
  assert.equal(names(['ii7', 'V7', 'Imaj7', 'bVII'].map((n) => readNumeral(n, C))), 'Dm7 G7 Cmaj7 A#');
});

test('a progression for a major key also fits its minor twin', () => {
  const pop = PROGRESSIONS.find((p) => p.name === 'Happy pop');
  assert.equal(names(progressionChords(pop, C)), 'C G Am F');
  assert.equal(names(progressionChords(pop, A_MINOR)), 'C G Am F');
});

test('finds the shortest way between two keys', () => {
  assert.equal(keysApart(C, A_MINOR), 0);
  assert.equal(keysApart(C, { root: 2, minor: false }), 2);
  assert.equal(keysApart(C, { root: 11, minor: false }), -1);
});

test('stay in key moves a wrong note to a neighbour', () => {
  for (let p = 40; p < 90; p++) {
    const near = nearestInScale(p, C);
    assert.ok(scaleOf(C).includes(near % 12) && Math.abs(near - p) <= 1);
  }
});

test('every written part stays in range, in time and in the key', () => {
  for (const key of [C, A_MINOR, { root: 6, minor: false }]) {
    const chords = placeChords(chordsInKey(key).slice(0, 4), 8, 4);
    const inTime = (n) => n.s >= 8 && n.s < 24 && n.l > 0 && n.v > 0 && n.v <= 1;
    for (const { id } of CHORD_STYLES) {
      const notes = writeChords(chords, id);
      assert.ok(notes.length && notes.every((n) => inTime(n) && n.p >= 40 && n.p <= 86), id);
      assert.ok(
        notes.every((n) => scaleOf(key).includes(n.p % 12)),
        id,
      );
    }
    for (const { id } of BASS_STYLES) {
      const notes = writeBass(chords, id);
      assert.ok(notes.length && notes.every((n) => inTime(n) && n.p >= 27 && n.p <= 52), id);
    }
    for (const { id } of MELODY_STYLES)
      for (let seed = 0; seed < 40; seed++) {
        const notes = writeMelody(chords, key, id, seed);
        assert.ok(notes.length > 3 && notes.every(inTime), id);
        assert.ok(
          notes.every((n) => scaleOf(key).includes(n.p % 12)),
          id,
        );
        assert.ok(
          notes.every((n, i) => !i || notes[i - 1].s + notes[i - 1].l <= n.s + 1e-9),
          id + ' overlaps',
        );
      }
  }
});

test('beats have sixteen steps and stay inside their bars', () => {
  for (const beat of BEATS) {
    for (const drum of ['kick', 'snare', 'clap', 'hat', 'open', 'tom'])
      if (beat[drum]) assert.equal(beat[drum].length, 16, `${beat.name} ${drum}`);
    assert.ok(writeBeat(beat, 4, 4).every((n) => n.s >= 4 && n.s < 20 && n.p >= 0 && n.p <= 6));
  }
});

test('hears the chords in music that is already there', () => {
  for (const { id } of CHORD_STYLES) {
    const written = placeChords(chordsInKey(C).slice(3, 6), 0, 4);
    const heard = findChords([{ type: 'synth', notes: writeChords(written, id) }], C, 0, 12);
    assert.equal(names(heard), 'F G Am', id);
  }
});

test('every song starter uses ideas and sounds that exist', () => {
  const has = (list, field, value) => list.some((x) => x[field] === value);
  for (const s of STARTERS) {
    assert.ok(has(PROGRESSIONS, 'name', s.chords) && has(BEATS, 'name', s.beat), s.name);
    assert.ok(has(CHORD_STYLES, 'id', s.style) && has(BASS_STYLES, 'id', s.bass), s.name);
    assert.ok(has(MELODY_STYLES, 'id', s.melody) && DRUM_KITS[s.kit], s.name);
    for (const id of [s.inst, s.bassInst, s.melodyInst]) assert.ok(INSTRUMENTS[id], `${s.name} ${id}`);
  }
});

test('the next note up or down stays in the key', () => {
  const cMajor = { root: 0, minor: false };
  assert.deepEqual(
    [60, 64, 67].map((p) => nextInScale(p, cMajor, 1)),
    [62, 65, 69],
  );
  assert.equal(nextInScale(60, cMajor, -1), 59);
});

test('every numeral in the library is a chord the app knows, in every key', () => {
  const all = [
    ...[...PROGRESSIONS, ...GENRES.flatMap((g) => g.progressions)].map((p) => [p.mode, p.chords]),
    ...Object.entries(RICH_CHORDS),
    ...Object.entries(SURPRISE_CHORDS).map(([mode, list]) => [mode, list.flatMap((c) => [c.chord, c.then])]),
  ];
  for (const [mode, numerals] of all)
    for (let root = 0; root < 12; root++)
      for (const numeral of numerals) {
        const chord = readNumeral(numeral, { root, minor: mode === 'minor' });
        assert.ok(QUALITIES[chord.quality], numeral);
        const notes = voiceChord(chord);
        assert.ok(notes[0] >= 48 && notes.at(-1) <= 86, numeral);
        assert.ok(nameChord(notes), numeral);
      }
});

test('rich chords stay in the key and surprise chords leave it', () => {
  for (const mode of ['major', 'minor']) {
    const key = { root: 3, minor: mode === 'minor' };
    for (const numeral of RICH_CHORDS[mode]) assert.ok(fitsKey(readNumeral(numeral, key), key), mode + numeral);
    for (const { chord } of SURPRISE_CHORDS[mode]) assert.ok(!fitsKey(readNumeral(chord, key), key), mode + chord);
  }
});

test('suggests four different chords after any chord', () => {
  const c = { root: 0, minor: false };
  const names = (chord, key) => nextChords(chord, key).map(chordName);
  assert.deepEqual(names({ root: 7, quality: 'maj' }, c), ['C', 'Am', 'F', 'Dm']);
  assert.equal(names({ root: 4, quality: 'dom7' }, c)[0], 'Am');
  assert.equal(names(null, c)[0], 'C');
  for (const minor of [false, true])
    for (let root = 0; root < 12; root++)
      for (const quality of Object.keys(QUALITIES))
        assert.equal(new Set(names({ root, quality }, { root: 0, minor })).size, 4);
});

test('reads back the chord before the playhead, however it is played', () => {
  const key = { root: 0, minor: false };
  for (const { id } of CHORD_STYLES)
    for (const quality of ['maj', 'min', 'sus4', 'dim']) {
      const notes = writeChords([{ root: 2, quality, s: 0, l: 4 }], id);
      const found = chordBefore([{ type: 'synth', role: 'chords', notes }], key, 4);
      assert.equal(found.root, 2, id + quality);
    }
  assert.equal(chordBefore([], key, 4), null);
});

test('every kind of chord can be played with any of its notes at the bottom', () => {
  for (const [quality, { notes }] of Object.entries(QUALITIES))
    for (let root = 0; root < 12; root++) {
      const spelled = (chord) => new Set(voiceChord(chord).map((p) => p % 12));
      const chord = { root, quality };
      assert.deepEqual([...spelled(chord)].sort(), [...chordTones(chord)].sort(), quality);
      chordTones(chord).forEach((pc, turn) => {
        const pitches = voiceChord({ ...chord, turn });
        assert.equal(pitches[0] % 12, pc, quality + turn);
        assert.equal(pitches.length, notes.length);
        assert.ok(pitches[0] >= 40 && pitches.at(-1) <= 86, quality + turn);
        assert.deepEqual(spelled({ ...chord, turn }), new Set(pitches.map((p) => p % 12)));
      });
    }
  assert.equal(chordName({ root: 0, quality: 'maj', turn: 1 }), 'C/E');
});

test('rare chords never take the name of a common one', () => {
  assert.equal(chordName(nameChord([64, 67, 72])), 'C');
  const names = Object.values(QUALITIES).map((q) => q.suffix);
  assert.equal(new Set(names).size, names.length);
});

test('every genre has plenty of chords, a rhythm and a sound', () => {
  assert.ok(GENRES.length >= 40 && GENRE_GROUPS.every((group) => group.genres.length > 3));
  for (const field of ['id', 'name']) assert.equal(new Set(GENRES.map((g) => g[field])).size, GENRES.length);
  for (const genre of GENRES) {
    assert.ok(CHORD_STYLES.some(({ id }) => id === genre.style) && INSTRUMENTS[genre.inst], genre.id);
    assert.ok(genre.bpm[0] < genre.bpm[1] && genre.progressions.length >= 6, genre.id);
    for (const key of [C, A_MINOR]) {
      const chords = genreChords(genre, (p) => progressionChords(p, key), [
        ...chordsInKey(key),
        ...RICH_CHORDS[key.minor ? 'minor' : 'major'].map((n) => readNumeral(n, key)),
      ]);
      assert.ok(chords.length >= 16, genre.id);
      assert.equal(new Set(chords.map(chordName)).size, chords.length, genre.id);
    }
  }
});

test('a rhythm carries on from one chord to the next', () => {
  const starts = (length) => {
    const chords = placeChords(['ii7', 'V7'].map((n) => readNumeral(n, C)), 8, length); // prettier-ignore
    return [...new Set(writeChords(chords, 'bossa').filter((n) => n.p >= 53).map((n) => n.s - 8))]; // prettier-ignore
  };
  assert.deepEqual(starts(4), [0, 1.5, 3, 5, 6.5]);
  /* even a chord that falls between two hits is played */
  for (const { id } of CHORD_STYLES) {
    const chords = placeChords(chordsInKey(C), 0, 0.25);
    const notes = writeChords(chords, id);
    for (const { s } of chords) assert.ok(id === 'bounce' || notes.some((n) => n.s >= s - 1e-6 && n.s < s + 0.25), id);
  }
});

test('rhythms stay inside bars of three beats', () => {
  for (const { id } of CHORD_STYLES) {
    const chords = placeChords(chordsInKey(C).slice(0, 4), 0, 3);
    const notes = writeChords(chords, id);
    for (const { s } of chords) {
      const inBar = notes.filter((n) => n.s >= s - 1e-6 && n.s < s + 3 - 1e-6);
      assert.ok(inBar.length && inBar.every((n) => n.s + n.l <= s + 3.1), id);
    }
  }
});
