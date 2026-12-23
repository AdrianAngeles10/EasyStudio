/* The song as a row of sections, such as Verse and Chorus. project.sections lists them in order as { id, name, l }, with
   the length in beats; each one starts where the one before it ends. Moving a section moves the music inside it. */
import { newId, songEnd, state } from './state.js';

export const SECTION_NAMES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Break', 'Ending'];

const EARLY = 0.08; // a note this close before a section, in beats, was meant for its first beat
const BLOCK_BARS = 8;
const CRASH = 6;
const CLOSED_HAT = 3;

const isNear = (a, b) => Math.abs(a - b) < 0.01;

/* the sections with their start beats. The last one stretches to cover anything added after it */
export function sectionList() {
  let start = 0;
  const list = (state.project.sections ?? []).map((section) => {
    const placed = { ...section, start };
    start += section.l;
    return placed;
  });
  if (list.length) list[list.length - 1].l += Math.max(0, songEnd() - start);
  return list;
}

export const sectionAt = (beat) => sectionList().find((s) => beat >= s.start - 1e-6 && beat < s.start + s.l - 1e-6);

/* ---- cutting the song up and putting it back together ---- */

/* what one track plays between two beats, counted from the first of them */
function takePart(track, from, to) {
  const isInside = (s) => (from < EARLY || s >= from - EARLY) && s < to - EARLY;
  const notes = track.notes
    .filter((n) => isInside(n.s))
    .map((n) => ({ ...n, s: n.s - from, l: Math.max(0.05, Math.min(n.l, to - n.s)) }));
  const clips = [];
  for (const c of track.clips) {
    const a = Math.max(from, c.s);
    const b = Math.min(to, c.s + c.l);
    if (b - a > 0.01) clips.push({ ...c, s: a - from, o: c.o + a - c.s, l: b - a });
  }
  return { notes, clips };
}

/* pieces of a recording that follow on from each other become one again */
function joinClips(clips) {
  const out = [];
  for (const c of [...clips].sort((a, b) => a.s - b.s)) {
    const last = out[out.length - 1];
    const follows = last && isNear(last.s + last.l, c.s) && isNear(last.o + last.l, c.o);
    if (follows && last.g === c.g && last.m === c.m) last.l += c.l;
    else out.push(c);
  }
  return out;
}

/* parts: [{ name, l, music }], where music gives { notes, clips } for each track in turn */
function layOut(parts) {
  const { project } = state;
  const used = new Set();
  const place = (item, start) => {
    const id = item.i === undefined || used.has(item.i) ? newId() : item.i;
    used.add(id);
    return { ...item, i: id, s: Math.max(0, item.s + start) };
  };
  const tracks = project.tracks.map(() => ({ notes: [], clips: [] }));
  let start = 0;
  for (const part of parts) {
    part.music.forEach(({ notes, clips }, i) => {
      for (const n of notes) tracks[i].notes.push(place(n, start));
      for (const c of clips) tracks[i].clips.push(place(c, start));
    });
    start += part.l;
  }
  project.tracks.forEach((track, i) => {
    track.notes = tracks[i].notes;
    track.clips = joinClips(tracks[i].clips);
  });
  project.sections = parts.map(({ id, name, l }) => ({ id: id ?? newId(), name, l }));
  if (project.sources.length) project.rearranged = true;
}

const cutUp = () =>
  sectionList().map((s) => ({
    id: s.id,
    name: s.name,
    l: s.l,
    music: state.project.tracks.map((track) => takePart(track, s.start, s.start + s.l)),
  }));

/* ---- changing the order ---- */

const indexOf = (id) => state.project.sections.findIndex((s) => s.id === id);

/* to: its new place in the row, counted after it has been taken out. Returns whether anything moved */
export function moveSection(id, to) {
  const from = indexOf(id);
  if (to < 0 || to >= state.project.sections.length || to === from) return false;
  const parts = cutUp();
  parts.splice(to, 0, ...parts.splice(from, 1));
  layOut(parts);
  return true;
}

/* puts a copy right after the original and returns the copy's id */
export function copySection(id) {
  const parts = cutUp();
  const at = indexOf(id);
  const copy = { ...parts[at], id: newId() };
  parts.splice(at + 1, 0, copy);
  layOut(parts);
  return copy.id;
}

export function removeSection(id) {
  if (state.project.sections.length < 2) return false;
  layOut(cutUp().filter((part) => part.id !== id));
  return true;
}

export function renameSection(id, name) {
  state.project.sections[indexOf(id)].name = name;
}

/* an empty section at the end, to fill in by hand or with ideas */
export function addSection() {
  const { project } = state;
  project.sections = sectionList().map(({ id, name, l }) => ({ id, name, l }));
  const section = { id: newId(), name: 'Verse', l: BLOCK_BARS * project.bpb };
  project.sections.push(section);
  return section.id;
}

/* takes the names away and leaves the music alone */
export function clearSections() {
  delete state.project.sections;
}

/* ---- finding sections in a song that is already long ---- */

export const isLong = () => songEnd() > 2 * BLOCK_BARS * state.project.bpb;

/* cuts the song every eight bars and guesses the names from how much is going on in each piece */
export function splitIntoSections() {
  const { project } = state;
  const block = BLOCK_BARS * project.bpb;
  const end = songEnd();
  const lengths = Array.from({ length: Math.ceil(end / block) }, (_, i) => Math.min(block, end - i * block));
  if (lengths.length > 1 && lengths[lengths.length - 1] <= 2 * project.bpb)
    lengths[lengths.length - 2] += lengths.pop();
  const energy = lengths.map((l, i) => {
    let sum = 0;
    for (const track of project.tracks)
      for (const n of track.notes) if (n.s >= i * block - EARLY && n.s < i * block + l - EARLY) sum += n.v;
    return sum / l;
  });
  const usual = energy.reduce((a, b) => a + b, 0) / energy.length;
  project.sections = lengths.map((l, i) => {
    const share = energy[i] / (usual || 1);
    let name = share > 1.05 ? 'Chorus' : share < 0.5 ? 'Break' : 'Verse';
    if (i === 0 && share < 0.75) name = 'Intro';
    if (i > 0 && i === lengths.length - 1 && share < 0.75) name = 'Ending';
    return { id: newId(), name, l };
  });
}

/* ---- building a full song from a short idea ---- */

/* a chorus uses the second half of the idea when there is more than eight bars of it. again: the second time around */
const PLAN = [
  { name: 'Intro', bars: 4 },
  { name: 'Verse', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Verse', bars: 8, again: true },
  { name: 'Chorus', bars: 8 },
  { name: 'Break', bars: 4 },
  { name: 'Chorus', bars: 8 },
  { name: 'Ending', bars: 4 },
];

const louder = (n, by) => ({ ...n, v: Math.min(1, n.v * by) });

/* what each kind of track does in each section: a list of the notes to play for every note of the idea.
   at: beats into the section, half: beats to its middle */
const ARRANGE = {
  Intro({ role }, n, { half }) {
    if (role === 'chords' || role === 'pad') return [louder(n, 0.85)];
    if (role === 'bass') return n.s >= half ? [louder(n, 0.85)] : [];
    if (role === 'drums') return n.s >= half && n.p === CLOSED_HAT ? [n] : [];
    return [];
  },
  Verse({ role }, n, { again }) {
    if (role === 'sparkle' || (role === 'melody2' && !again)) return [];
    return role === 'drums' && n.p === CRASH ? [] : [louder(n, 0.88)];
  },
  Chorus({ role }, n) {
    const strong = louder(n, 1.08);
    return role === 'melody' && n.p <= 88 ? [strong, { ...n, i: undefined, p: n.p + 12, v: n.v * 0.45 }] : [strong];
  },
  Break: ({ role }, n) => (role === 'bass' || role === 'drums' ? [n] : []),
  Ending({ role }, n, { l, bar }) {
    if (!['chords', 'pad', 'bass'].includes(role) || n.s >= l - bar) return [];
    return [louder(n, 0.85)];
  },
};

const roleOf = (track) => track.role ?? { drums: 'drums', audio: 'recording' }[track.type] ?? 'other';

/* the idea from beat `from`, repeated until it fills l beats */
function repeat(track, from, length, l) {
  const out = { notes: [], clips: [] };
  for (let at = 0; at < l - 0.01; at += length) {
    const piece = takePart(track, from, from + Math.min(length, l - at));
    for (const kind of ['notes', 'clips']) out[kind].push(...piece[kind].map((x) => ({ ...x, s: x.s + at })));
  }
  return out;
}

function arrange(step, idea) {
  const bar = state.project.bpb;
  const l = step.bars * bar;
  const half = l / 2;
  const isLate = step.name === 'Chorus' && idea.length > BLOCK_BARS * bar;
  const from = idea.from + (isLate ? idea.length / 2 : 0);
  const length = idea.length > BLOCK_BARS * bar ? idea.length / 2 : idea.length;
  const everything = state.project.tracks.map((track) => repeat(track, from, length, l));
  let music = state.project.tracks.map((track, i) => {
    const info = { l, half, bar, again: step.again };
    const as = { role: roleOf(track) };
    const notes = everything[i].notes.flatMap((n) => ARRANGE[step.name](as, n, info));
    const hasRecording = !['Intro', 'Ending'].includes(step.name);
    if (step.name === 'Ending' && notes.length) {
      /* finish by holding the chord that the idea begins with */
      const first = takePart(track, idea.from, idea.from + bar).notes.filter((n) => n.s < EARLY);
      notes.push(...first.map((n) => ({ ...n, s: l - bar, l: bar * 0.97 })));
    }
    if (
      step.name === 'Chorus' &&
      as.role === 'drums' &&
      notes.length &&
      !notes.some((n) => n.p === CRASH && n.s < EARLY)
    )
      notes.push({ s: 0, l: 0.25, p: CRASH, v: 0.6 });
    return { notes, clips: hasRecording ? everything[i].clips : [] };
  });
  /* a song without chords, say, would have a silent intro: let everyone play instead */
  if (!music.some((part) => part.notes.length || part.clips.length)) music = everything;
  return { name: step.name, l, music };
}

/* writes a whole song from the loop, or from everything when there is no loop. Returns its length in bars */
export function makeFullSong() {
  const { project } = state;
  const { loop, bpb } = project;
  const useLoop = loop.on && loop.b > loop.a;
  const from = useLoop ? Math.floor(loop.a / bpb + 0.01) * bpb : 0;
  const to = useLoop ? Math.ceil(loop.b / bpb - 0.01) * bpb : Math.min(songEnd(), 2 * BLOCK_BARS * bpb);
  const idea = { from, length: to - from };
  layOut(PLAN.map((step) => arrange(step, idea)));
  loop.on = false;
  return PLAN.reduce((sum, step) => sum + step.bars, 0);
}
