/* "What sounds off?": looks for the usual beginner problems and knows how to fix each one. Every problem is
   { title, why, button, track, notes, fix }. track and notes say where it is, and fix() changes the project. */
import { LOUDNESS_CURVE } from '../audio/mixer.js';
import { findChords } from '../music/find-chords.js';
import { chordTones, nearestInScale } from '../music/theory.js';
import { clamp } from '../util.js';
import { songKey } from './ideas.js';
import { inKey, isAudible, mergeDuplicates, songEnd, state } from './state.js';

const LONG_CLASH = 1; // beats. Shorter ones pass by unnoticed
const LOW = 48; // below C3, chords turn to mud
const MOST_PER_BEAT = 3.2;
const TOO_LOUD = 12; // decibels above the others
const TOO_QUIET = -17;

const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const synthTracks = () => state.project.tracks.filter((t) => t.type === 'synth' && t.notes.length && isAudible(t));

const ends = (n) => n.s + n.l;

const overlap = (a, b) => Math.min(ends(a), ends(b)) - Math.max(a.s, b.s);

/* moves notes with move(note), which gives the new pitch */
const mover = (track, notes, move) => () => {
  for (const n of notes) Object.assign(n, { p: move(n), u: 1 });
  mergeDuplicates(track);
};

/* what each bar's chord allows, so that a borrowed chord isn't mistaken for a wrong note. The Chords track knows best,
   but anything that fits the music as a whole is fine too */
function chordGuide(tracks) {
  const { bpb } = state.project;
  const chordTracks = tracks.filter((track) => track.role === 'chords');
  const readings = [chordTracks, tracks]
    .filter((list) => list.length)
    .map((list) => findChords(list, songKey(), 0, songEnd(), bpb).map(chordTones));
  return (n) => readings.flatMap((bars) => bars[Math.floor((n.s + 0.05) / bpb)] ?? []);
}

const inChord = (allowed) => (n) => allowed(n).includes(n.p % 12);

/* a quick step on the way to the note right beside it, as in a walking bass */
const isPassing = (track) => (n) => {
  if (n.l > 1) return false;
  const after = track.notes.filter((next) => next.s > ends(n) - 0.05 && next.s < ends(n) + 0.3);
  const next = after.length || ends(n) < songEnd() - 1 ? after : byTime(track.notes).slice(0, 1); // a loop goes around
  return next.some((x) => Math.abs(x.p - n.p) === 1);
};

/* part of a chord that the person picked from the list, and hasn't moved since */
const isPicked = (track) => (n) => track.role === 'chords' && track.idea && !n.u;

/* one of three or more notes struck together, which is a richer chord and not a slip */
const isStacked = (track) => (n) => track.notes.filter((x) => Math.abs(x.s - n.s) < 0.05).length >= 3;

function findWrongNotes(tracks, allowed) {
  if (!state.project.key) return [];
  return tracks.flatMap((track) => {
    const wrong = track.notes.filter(
      (n) => !inKey(n.p) && !inChord(allowed)(n) && !isPassing(track)(n) && !isPicked(track)(n),
    );
    if (!wrong.length) return [];
    return {
      title: `${count(wrong.length, 'note')} in ${track.name} may be wrong`,
      why: `${wrong.length === 1 ? "It doesn't" : "They don't"} belong to the key of the song, so ${wrong.length === 1 ? 'it' : 'they'} can sound like a mistake.`,
      button: wrong.length === 1 ? 'Move it to the closest fit' : 'Move them to the closest fit',
      track,
      notes: wrong,
      fix: mover(track, wrong, (n) => nearestInScale(n.p, state.project.key)),
    };
  });
}

/* the closest note that belongs to the chord */
function nearestInChord(n, tones) {
  for (const step of [-1, 1, -2, 2, -3, 3]) if (tones.includes((n.p + step + 12) % 12)) return n.p + step;
  return n.p;
}

/* calls visit(a, b) for every two notes that sound together. Both lists are in order of time */
function eachPair(first, second, visit) {
  let from = 0;
  const longest = second.reduce((most, n) => Math.max(most, n.l), 0);
  for (const a of first) {
    while (from < second.length && second[from].s < a.s - longest) from++;
    for (let i = from; i < second.length && second[i].s < ends(a); i++) visit(a, second[i]);
  }
}

const byTime = (notes) => [...notes].sort((a, b) => a.s - b.s);

/* two tracks holding notes right next to each other for a while */
function findClashes(tracks, allowed) {
  const clashing = new Map();
  tracks.forEach((one, i) => {
    for (const other of tracks.slice(i + 1))
      eachPair(byTime(one.notes), byTime(other.notes), (a, b) => {
        if (![1, 13].includes(Math.abs(a.p - b.p)) || overlap(a, b) < LONG_CLASH) return;
        const [track, n] = [
          [one, a],
          [other, b],
        ].find(([where, note]) => !inChord(allowed)(note) && !isStacked(where)(note)) ?? [null];
        if (!track) return;
        if (!clashing.has(track)) clashing.set(track, new Set());
        clashing.get(track).add(n);
      });
  });
  return [...clashing].map(([track, set]) => {
    const notes = [...set];
    return {
      title: `${count(notes.length, 'note')} in ${track.name} ${notes.length === 1 ? 'clashes' : 'clash'}`,
      why: 'Another track holds the note right next door at the same time, which sounds sour.',
      button: 'Move to a note of the chord',
      track,
      notes,
      fix: mover(track, notes, (n) => nearestInChord(n, allowed(n))),
    };
  });
}

function findMud(tracks) {
  return tracks.flatMap((track) => {
    if (track.role === 'bass') return []; // its notes are meant to be low and run into each other
    const low = byTime(track.notes.filter((n) => n.p < LOW));
    const muddy = new Set();
    eachPair(low, low, (a, b) => {
      if (a !== b && a.p !== b.p && Math.abs(a.p - b.p) < 5 && overlap(a, b) > 0.25) muddy.add(a).add(b);
    });
    if (muddy.size < 4) return [];
    return {
      title: `${track.name} sounds muddy`,
      why: 'Low notes close together blur into a rumble. They are clearer one octave higher.',
      button: 'Move them up an octave',
      track,
      notes: [...muddy],
      fix: mover(track, [...muddy], (n) => n.p + 12),
    };
  });
}

/* how far a note is from the closest place where notes normally start */
const offGrid = (n) => Math.min(...[4, 3].map((k) => Math.abs(n.s * k - Math.round(n.s * k)) / k));

function findBadTiming() {
  return state.project.tracks.flatMap((track) => {
    if (track.type === 'audio' || !isAudible(track)) return [];
    const late = track.notes.filter((n) => offGrid(n) > 0.05);
    /* when most notes are off the grid, the feel is on purpose or the tempo is different */
    if (!late.length || late.length > track.notes.length * 0.4) return [];
    return {
      title: `${count(late.length, track.type === 'drums' ? 'hit' : 'note')} in ${track.name} ${late.length === 1 ? 'is' : 'are'} off the beat`,
      why: 'They start a little early or late compared with everything else.',
      button: 'Line up with the beat',
      track,
      notes: late,
      fix() {
        for (const n of late) n.s = Math.round(n.s * 4) / 4;
        mergeDuplicates(track);
      },
    };
  });
}

/* a tune with no room to breathe */
function findBusyTunes(tracks) {
  const { bpb } = state.project;
  return tracks
    .filter((track) => ['melody', 'melody2', undefined].includes(track.role))
    .flatMap((track) => {
      const bars = new Map();
      for (const n of track.notes) {
        const bar = Math.floor((n.s + 0.01) / bpb);
        if (!bars.has(bar)) bars.set(bar, new Map());
        bars.get(bar).set(n.s.toFixed(2), true);
      }
      const busy = new Set([...bars].filter(([, starts]) => starts.size > MOST_PER_BEAT * bpb).map(([bar]) => bar));
      if (busy.size < 2) return [];
      const isExtra = (n) => busy.has(Math.floor((n.s + 0.01) / bpb)) && Math.abs(n.s * 2 - Math.round(n.s * 2)) > 0.2;
      const extra = track.notes.filter(isExtra);
      if (!extra.length) return [];
      return {
        title: `${track.name} is very busy`,
        why: `${count(busy.size, 'bar')} ${busy.size === 1 ? 'has' : 'have'} so many notes that the tune is hard to follow.`,
        button: `Take out ${count(extra.length, 'quick note')}`,
        track,
        notes: extra,
        fix() {
          track.notes = track.notes.filter((n) => !extra.includes(n));
        },
      };
    });
}

/* levels: from measureLevels(). Compares each track with the middle of the others */
function findBadLevels(levels) {
  if (levels.size < 3) return [];
  return state.project.tracks.flatMap((track) => {
    if (!levels.has(track.id)) return [];
    const others = [...levels].filter(([id]) => id !== track.id).map(([, level]) => level);
    others.sort((a, b) => a - b);
    const half = others.length >> 1;
    const usual = others.length % 2 ? others[half] : (others[half - 1] + others[half]) / 2;
    const apart = levels.get(track.id) - usual;
    if (apart < TOO_LOUD && apart > TOO_QUIET) return [];
    const isLoud = apart > 0;
    const wanted = isLoud ? 4 : -9;
    const vol = clamp(track.vol * 10 ** ((wanted - apart) / 20 / LOUDNESS_CURVE), 0.05, 1);
    if (Math.abs(vol - track.vol) < 0.03) return [];
    return {
      title: `${track.name} is too ${isLoud ? 'loud' : 'quiet'}`,
      why: isLoud ? 'It drowns out the other tracks.' : 'The other tracks cover it up, so you can hardly hear it.',
      button: isLoud ? 'Turn it down' : 'Turn it up',
      track,
      notes: [],
      fix: () => (track.vol = vol),
    };
  });
}

/* everything that seems wrong, with the most important first */
export function findProblems(levels = new Map()) {
  const tracks = synthTracks();
  const allowed = chordGuide(tracks);
  return [
    ...findWrongNotes(tracks, allowed),
    ...findClashes(tracks, allowed),
    ...findBadLevels(levels),
    ...findBadTiming(),
    ...findMud(tracks),
    ...findBusyTunes(tracks),
  ];
}
