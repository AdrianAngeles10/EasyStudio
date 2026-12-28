import assert from 'node:assert/strict';
import test from 'node:test';
import { createStarter } from '../src/project/ideas.js';
import { STARTERS } from '../src/music/library.js';
import { SongFileError, cleanSong, heardParts, readSongFile, trimSound, writeSongFile } from '../src/project/song-file.js'; // prettier-ignore

const PRIVATE = 'C:/Users/jane.doe/secret';

/* a song with something private everywhere a project can hold it */
function song() {
  const project = createStarter(STARTERS[0], 5);
  const clip = { i: 900, s: 4, o: 2, l: 4, g: 1, m: false, from: PRIVATE };
  project.song = 'mb2x' + PRIVATE;
  project.saved = 1766000000000;
  project.owner = PRIVATE;
  project.sources = [
    { id: 1766000000000123, name: PRIVATE, bpm: project.bpm, shift: 0, start: 0, kind: 'voice', path: PRIVATE },
  ];
  project.tracks[0].notes[0].comment = PRIVATE;
  project.tracks.push({ ...project.tracks[0], id: 901, name: 'My voice', type: 'audio', inst: null, role: 'voice', source: 1766000000000123, notes: [], clips: [clip], device: PRIVATE }); // prettier-ignore
  project.sections = [{ id: 5, name: 'Verse', l: 16, note: PRIVATE }];
  return project;
}

test('nothing private gets into a song file', () => {
  const { song: clean } = cleanSong(song());
  const file = writeSongFile(clean, { 1: 'AAAA' });
  assert.ok(!file.includes('jane') && !file.includes('secret'));
  assert.ok(!file.includes('1766'), 'ids and times that say when it was made');
});

test('recorded sounds stay out unless they are asked for', () => {
  const { song: clean } = cleanSong(song(), () => false);
  assert.ok(clean.tracks.every((track) => track.type !== 'audio'));
  assert.equal(clean.sources.length, 0);
  assert.ok(!writeSongFile(clean).includes('My voice'));
});

test('a song comes back the same', () => {
  const { song: clean } = cleanSong(song());
  const { song: back, sounds } = readSongFile(writeSongFile(clean, { 1: 'AAAA' }));
  assert.deepEqual(back, clean);
  assert.deepEqual(sounds, { 1: 'AAAA' });
  /* an editor may have changed the line endings or added a mark at the start */
  const resaved = '\uFEFF' + writeSongFile(clean, { 1: 'AAAA' }).replaceAll('\r\n', '\n');
  assert.deepEqual(readSongFile(resaved).song, clean);
});

test('parts of a recording that were cut away are not in the file', () => {
  const { song: clean } = cleanSong(song());
  const [source] = clean.sources;
  source.bpm = 60; // so that a beat is a second
  const track = clean.tracks.at(-1);
  track.clips.push({ i: 999, s: 20, o: 8, l: 1, g: 1, m: false });
  assert.deepEqual(heardParts(clean, source).map((p) => p.map((x) => Math.round(x * 100) / 100)), [[1.95, 6.05], [7.95, 9.05]]); // prettier-ignore
  const rate = 100;
  const sound = Float32Array.from({ length: 1200 }, (_, i) => i + 1);
  const [kept, second] = trimSound(clean, source, [sound, sound], rate);
  assert.equal(second, undefined, 'two equal sides become one');
  assert.equal(kept.length, 710); // 1.95 to 9.05 seconds
  assert.equal(kept[0], 196);
  assert.equal(kept[500], 0, 'the gap in the middle is silent');
  assert.ok(Math.abs(track.clips[0].o - 0.05) < 1e-9);
  assert.ok(Math.abs(track.clips[1].o - 6.05) < 1e-9);
});

test('a file from someone else cannot bring anything strange in', () => {
  const bad = '"><img src=x onerror=alert(1)>';
  const project = song();
  Object.assign(project.tracks[0], {
    id: bad,
    color: bad,
    inst: '__proto__',
    role: bad,
    vol: 1e9,
    name: 'a\u202Eb\nc',
  });
  Object.assign(project.tracks[0].notes[0], { i: bad, s: -5, l: 'x', p: 5000, v: null });
  project.sections[0] = { id: bad, name: bad, l: bad };
  project.key = { root: bad };
  project.bpm = bad;
  const { song: clean } = cleanSong(project);
  assert.ok(!JSON.stringify(clean).includes('img'));
  assert.equal(clean.tracks[0].inst, 'piano');
  assert.equal(clean.tracks[0].vol, 1);
  assert.equal(clean.tracks[0].name, 'a b c');
  assert.equal(clean.bpm, 120);
  const { i, ...note } = clean.tracks[0].notes[0];
  assert.equal(typeof i, 'number');
  assert.equal(note.s, 0);
  assert.equal(note.p, 127);
});

test('files that are not songs are refused in plain words', () => {
  const file = writeSongFile(cleanSong(song()).song);
  for (const content of [
    '',
    'My shopping list',
    file.slice(0, -40),
    file.replace('"version":1', '"version":9'),
    file.replace(/\{"version".*/, 'null'),
  ])
    // prettier-ignore
    assert.throws(() => readSongFile(content), SongFileError);
});
