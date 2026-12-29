/* Just enough music theory to keep beginners out of trouble. Pitches are MIDI numbers; a key is { root: 0-11, minor }. */
import { NOTE_NAMES } from '../util.js';

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

/* the notes of each kind of chord, counted in keys above its root, how the chord's name ends, and a plain word for it */
export const QUALITIES = {
  maj: { notes: [0, 4, 7], suffix: '', feel: 'Happy' },
  min: { notes: [0, 3, 7], suffix: 'm', feel: 'Sad' },
  dom7: { notes: [0, 4, 7, 10], suffix: '7', feel: 'Bluesy' },
  maj7: { notes: [0, 4, 7, 11], suffix: 'maj7', feel: 'Dreamy' },
  min7: { notes: [0, 3, 7, 10], suffix: 'm7', feel: 'Mellow' },
  power: { notes: [0, 7, 12], suffix: '5', feel: 'Rock' },
  sus2: { notes: [0, 2, 7], suffix: 'sus2', feel: 'Open' },
  sus4: { notes: [0, 5, 7], suffix: 'sus4', feel: 'Waiting' },
  add9: { notes: [0, 4, 7, 14], suffix: 'add9', feel: 'Sparkling' },
  six: { notes: [0, 4, 7, 9], suffix: '6', feel: 'Vintage' },
  min6: { notes: [0, 3, 7, 9], suffix: 'm6', feel: 'Secretive' },
  dom9: { notes: [0, 4, 7, 10, 14], suffix: '9', feel: 'Funky' },
  maj9: { notes: [0, 4, 7, 11, 14], suffix: 'maj9', feel: 'Lush' },
  min9: { notes: [0, 3, 7, 10, 14], suffix: 'm9', feel: 'Soulful' },
  dim: { notes: [0, 3, 6], suffix: 'dim', feel: 'Tense' },
  dim7: { notes: [0, 3, 6, 9], suffix: 'dim7', feel: 'Scary' },
  halfdim: { notes: [0, 3, 6, 10], suffix: 'm7b5', feel: 'Uneasy' },
  aug: { notes: [0, 4, 8], suffix: 'aug', feel: 'Strange' },
  /* rare ones, mostly from jazz. The tallest leave out a note that would only crowd the others, as players do */
  min11: { notes: [0, 3, 7, 10, 14, 17], suffix: 'm11', feel: 'Deep', rare: true },
  dom11: { notes: [0, 7, 10, 14, 17], suffix: '11', feel: 'Floating', rare: true },
  dom13: { notes: [0, 4, 10, 14, 21], suffix: '13', feel: 'Big band', rare: true },
  maj13: { notes: [0, 4, 11, 14, 21], suffix: 'maj13', feel: 'Golden', rare: true },
  min13: { notes: [0, 3, 10, 14, 21], suffix: 'm13', feel: 'Velvet', rare: true },
  sixnine: { notes: [0, 4, 7, 9, 14], suffix: '6/9', feel: 'Breezy', rare: true },
  min69: { notes: [0, 3, 7, 9, 14], suffix: 'm6/9', feel: 'Moonlit', rare: true },
  minadd9: { notes: [0, 3, 7, 14], suffix: 'm(add9)', feel: 'Lonely', rare: true },
  add11: { notes: [0, 4, 7, 17], suffix: '(add11)', feel: 'Glowing', rare: true },
  sevensus: { notes: [0, 5, 7, 10], suffix: '7sus4', feel: 'Hovering', rare: true },
  ninesus: { notes: [0, 5, 7, 10, 14], suffix: '9sus4', feel: 'Drifting', rare: true },
  minmaj7: { notes: [0, 3, 7, 11], suffix: 'm(maj7)', feel: 'Spy movie', rare: true },
  maj7s11: { notes: [0, 4, 7, 11, 18], suffix: 'maj7#11', feel: 'Outer space', rare: true },
  maj7s5: { notes: [0, 4, 8, 11], suffix: 'maj7#5', feel: 'Surreal', rare: true },
  maj7b5: { notes: [0, 4, 6, 11], suffix: 'maj7b5', feel: 'Off balance', rare: true },
  dom7b9: { notes: [0, 4, 7, 10, 13], suffix: '7b9', feel: 'Sinister', rare: true },
  dom7s9: { notes: [0, 4, 7, 10, 15], suffix: '7#9', feel: 'Gritty', rare: true },
  dom7s11: { notes: [0, 4, 7, 10, 18], suffix: '7#11', feel: 'Quirky', rare: true },
  dom7b13: { notes: [0, 4, 7, 10, 20], suffix: '7b13', feel: 'Brooding', rare: true },
  dom7b5: { notes: [0, 4, 6, 10], suffix: '7b5', feel: 'Twisted', rare: true },
  dom7s5: { notes: [0, 4, 8, 10], suffix: '7#5', feel: 'On edge', rare: true },
  flat5: { notes: [0, 4, 6], suffix: '(b5)', feel: 'Crooked', rare: true },
};

/* how a numeral can end, for capital and for small numerals */
const ENDINGS = {
  '': ['maj', 'min'],
  7: ['dom7', 'min7'],
  9: ['dom9', 'min9'],
  6: ['six', 'min6'],
  m7b5: ['halfdim', 'halfdim'],
  maj7: ['maj7', 'minmaj7'],
  add9: ['add9', 'minadd9'],
  5: ['power', 'power'],
  b5: ['flat5', 'flat5'],
  11: ['dom11', 'min11'],
  13: ['dom13', 'min13'],
  '6/9': ['sixnine', 'min69'],
  '7sus4': ['sevensus', 'sevensus'],
  '9sus4': ['ninesus', 'ninesus'],
  '7b5': ['dom7b5', 'dom7b5'],
  '7#5': ['dom7s5', 'dom7s5'],
  '7b9': ['dom7b9', 'dom7b9'],
  '7#9': ['dom7s9', 'dom7s9'],
  '7#11': ['dom7s11', 'dom7s11'],
  '7b13': ['dom7b13', 'dom7b13'],
  'maj7#11': ['maj7s11', 'maj7s11'],
};

const wrap = (n) => ((n % 12) + 12) % 12;

export const scaleOf = (key) => (key.minor ? MINOR : MAJOR).map((step) => wrap(key.root + step));

export const keyName = (key) => NOTE_NAMES[key.root] + (key.minor ? ' minor' : ' major');

/* a chord can say which of its notes goes at the bottom with turn: 0 for the root, 1 for the next note and so on */
export function chordName({ root, quality, turn }) {
  const { notes, suffix } = QUALITIES[quality];
  const name = NOTE_NAMES[root] + suffix;
  return turn ? `${name}/${NOTE_NAMES[wrap(root + notes[turn])]}` : name;
}

export const chordTones = (chord) => [
  ...new Set(QUALITIES[chord.quality].notes.map((step) => wrap(chord.root + step))),
];

/* the key with the same notes in the other mood: C major and A minor share all of theirs */
export const relativeKey = (key) => ({ root: wrap(key.root + (key.minor ? 3 : -3)), minor: !key.minor });

/* how far to move music from one key so that it fits another, in whole keys and by the shortest way */
export function keysApart(from, to) {
  const asMajor = (key) => (key.minor ? relativeKey(key) : key).root;
  return wrap(asMajor(to) - asMajor(from) + 6) - 6;
}

/* the nearest pitch that belongs to the key */
export function nearestInScale(pitch, key) {
  const scale = scaleOf(key);
  for (const step of [0, -1, 1]) if (scale.includes(wrap(pitch + step))) return pitch + step;
  return pitch;
}

/* the next note of the key above (1) or below (-1) a pitch */
export function nextInScale(pitch, key, direction) {
  const scale = scaleOf(key);
  do pitch += direction;
  while (!scale.includes(wrap(pitch)));
  return pitch;
}

/* the seven chords that fit a key, with a plain word for how each one feels */
export function chordsInKey(key) {
  const feels = key.minor
    ? ['Home', 'Tense', 'Bright', 'Deep', 'Drifting', 'Hopeful', 'Rising']
    : ['Home', 'Gentle', 'Wistful', 'Lifting', 'Leading home', 'Sad', 'Tense'];
  const scale = scaleOf(key);
  return scale.map((root, i) => {
    const third = wrap(scale[(i + 2) % 7] - root);
    const fifth = wrap(scale[(i + 4) % 7] - root);
    return { root, quality: fifth === 6 ? 'dim' : third === 4 ? 'maj' : 'min', feel: feels[i] };
  });
}

/* reads "vi", "V7", "Imaj7", "V7#9" or "bVII" in a key. Capitals are major, small letters minor */
export function readNumeral(text, key) {
  const [, shift, numeral, ending] = text.match(/^([b#]?)([ivIV]+)(.*)$/);
  const step = (key.minor ? MINOR : MAJOR)[NUMERALS.indexOf(numeral.toLowerCase())];
  const root = wrap(key.root + step + (shift === 'b' ? -1 : shift === '#' ? 1 : 0));
  const isSmall = numeral === numeral.toLowerCase();
  return { root, quality: ENDINGS[ending]?.[isSmall ? 1 : 0] ?? ending };
}

export const fitsKey = (chord, key) => chordTones(chord).every((pc) => scaleOf(key).includes(pc));

const isSame = (a, b) => a.root === b.root && a.quality === b.quality;

/* which chords like to follow each chord of the key, by its place in the key */
const NEXT = {
  major: [
    ['IV', 'V', 'vi', 'ii'],
    ['V', 'IV', 'vi', 'I'],
    ['vi', 'IV', 'ii', 'I'],
    ['I', 'V', 'ii', 'iv'],
    ['I', 'vi', 'IV', 'ii'],
    ['IV', 'V', 'ii', 'iii'],
    ['I', 'iii', 'vi', 'V'],
  ],
  minor: [
    ['VI', 'VII', 'iv', 'V'],
    ['V', 'i', 'VI', 'iv'],
    ['VI', 'VII', 'iv', 'i'],
    ['i', 'V', 'VII', 'VI'],
    ['i', 'VI', 'iv', 'VII'],
    ['VII', 'III', 'iv', 'V'],
    ['i', 'III', 'VI', 'iv'],
  ],
};
const FIRST = { major: ['I', 'vi', 'IV', 'V'], minor: ['i', 'VI', 'iv', 'III'] };

/* four chords that sound natural after a chord, or that a song can start with when there is none */
export function nextChords(chord, key) {
  const mode = key.minor ? 'minor' : 'major';
  const fitting = chordsInKey(key);
  const place = chord ? scaleOf(key).indexOf(chord.root) : -1;
  const isFromKey = chord && fitsKey(chord, key);
  const numerals = !chord ? FIRST[mode] : NEXT[mode][Math.max(0, place)];
  const next = [...numerals, ...FIRST[mode]].map((numeral) => readNumeral(numeral, key));
  if (chord && !isFromKey) {
    /* a chord from outside wants to move four notes up the scale, or else home */
    const pull = fitting.find((c) => c.root === wrap(chord.root + 5) && c.quality !== 'dim');
    next.unshift(...(pull ? [pull] : []), fitting[0]);
  }
  return next
    .filter((c, i) => next.findIndex((other) => isSame(c, other)) === i && !(chord && isSame(c, chord)))
    .slice(0, 4)
    .map(({ root, quality }) => ({
      root,
      quality,
      feel:
        fitting.find((c) => isSame(c, { root, quality }))?.feel ?? (quality === 'min' ? 'Bittersweet' : 'Strong pull'),
    }));
}

/* the chord that a group of pitches spells exactly, or null. Lower notes decide when there are two readings */
export function nameChord(pitches) {
  const heard = new Set([...pitches].sort((a, b) => a - b).map(wrap));
  const common = Object.keys(QUALITIES).filter((quality) => !QUALITIES[quality].rare);
  const rare = Object.keys(QUALITIES).filter((quality) => QUALITIES[quality].rare);
  for (const qualities of [common, rare])
    for (const root of heard)
      for (const quality of qualities) {
        const tones = chordTones({ root, quality });
        if (tones.length === heard.size && tones.every((pc) => heard.has(pc))) return { root, quality };
      }
  return null;
}

/* the chord's notes near the middle of the piano, turned over so that the hand moves as little as possible */
export function voiceChord(chord, before) {
  const steps = QUALITIES[chord.quality].notes;
  if (chord.turn !== undefined) {
    const root = 53 + wrap(chord.root - 53);
    const pitches = steps.map((step) => root + step);
    while (pitches[chord.turn] > Math.min(...pitches)) pitches[chord.turn] -= 12;
    return pitches.sort((a, b) => a - b);
  }
  const isWide = steps[steps.length - 1] >= 12;
  let best = null;
  for (let bottom = 53; bottom < 70; bottom++) {
    const turn = steps.findIndex((step) => wrap(chord.root + step) === wrap(bottom));
    /* wide chords keep their root at the bottom, or their notes would bunch up */
    if (turn < 0 || (turn && isWide)) continue;
    const notes = steps.map((_, i) => {
      const step = steps[(turn + i) % steps.length] + (turn + i >= steps.length ? 12 : 0);
      return bottom + step - steps[turn];
    });
    const middle = notes.reduce((sum, p) => sum + p, 0) / notes.length;
    const target = before ? before.reduce((sum, p) => sum + p, 0) / before.length : 63;
    const distance = Math.abs(middle - target) + Math.abs(middle - 63) * 0.3;
    if (!best || distance < best.distance) best = { distance, notes };
  }
  return best.notes;
}
