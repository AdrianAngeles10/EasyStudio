/* Every song the person has made, kept in this browser. project.song says which one the open project is, and because it
   is part of the project, undoing past the start of a new song goes back to saving the right song.

   Records: 'songs'        a list of { id, name, saved, beats, bpm, fresh }
            'song:ID'      the project
            'versions:ID'  older copies, newest first: [{ at, name, project }]. An empty name means it was automatic
            'open'         the id of the song that was open last */
import { history } from './history.js';
import { songEnd, state } from './state.js';
import { forgetRecordings, moveOldRecords, readRecord, writeRecord } from './storage.js';
import { FIRST_SOURCE } from './upgrade.js';

const SAVE_DELAY = 500;
const VERSION_EVERY = 10 * 60 * 1000;
const MOST_AUTOMATIC = 15;
const MOST_VERSIONS = 60;

const newSongId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* one thing at a time, so that two changes to the same record can't overwrite each other */
let queue = Promise.resolve();
const inTurn = (job) => (queue = queue.then(job, job));

const readSongs = async () => (await readRecord('songs')) ?? [];
export const readVersions = async (id) => (await readRecord('versions:' + id)) ?? [];

/* ---- saving the open song ---- */

let timer = null;
let fresh = { id: null, snapshot: '' }; // a ready-made song that nobody has changed yet
let onFailure = () => {};

async function addVersion(id, name, project) {
  const versions = await readVersions(id);
  if (versions[0]?.project === project) {
    if (name) versions[0].name = name;
  } else versions.unshift({ at: Date.now(), name, project });
  let automatic = 0;
  const kept = versions.filter((v) => v.name || ++automatic <= MOST_AUTOMATIC).slice(0, MOST_VERSIONS);
  return writeRecord('versions:' + id, kept);
}

/* ready-made songs that were only looked at don't pile up in the list */
async function dropUntouched(songs, except) {
  for (const { id } of songs.filter((s) => s.fresh && s.id !== except)) await removeRecords(id);
  return songs.filter((s) => !s.fresh || s.id === except);
}

const removeRecords = async (id) => {
  await writeRecord('song:' + id, null);
  await writeRecord('versions:' + id, null);
};

/* saves right away. Call before opening something else */
export function saveNow() {
  clearTimeout(timer);
  timer = null;
  const { project } = state;
  if (!project.song || !project.tracks.some((t) => t.notes.length || t.clips.length)) return queue;
  const snapshot = history.current;
  const { song: id, name, bpm } = project;
  const isFresh = fresh.id === id && fresh.snapshot === snapshot;
  if (isFresh && project.demo) return queue;
  const entry = { id, name, bpm, saved: Date.now(), beats: songEnd(), fresh: isFresh };
  return inTurn(async () => {
    const before = await readRecord('song:' + id);
    if (before !== snapshot) {
      if (!(await writeRecord('song:' + id, snapshot))) return onFailure();
      const [newest] = await readVersions(id);
      if (!isFresh && (!newest || Date.now() - newest.at > VERSION_EVERY)) await addVersion(id, '', before ?? snapshot);
    }
    const songs = await dropUntouched(await readSongs(), id);
    const old = songs.find((s) => s.id === id);
    if (before === snapshot && old) entry.saved = old.saved;
    await writeRecord('songs', [entry, ...songs.filter((s) => s.id !== id)]);
    await writeRecord('open', id);
  });
}

export function saveSoon() {
  clearTimeout(timer);
  timer = setTimeout(saveNow, SAVE_DELAY);
}

/* failed() is called when the browser has no room left */
export function startSaving(failed) {
  onFailure = failed;
  addEventListener('visibilitychange', () => document.hidden && timer && saveNow());
}

/* gives a project that is about to be shown its place in the list */
export function enterSong(project) {
  project.song ??= newSongId();
}

/* call once the project is showing: until it changes, it is thrown away when something else opens */
export function markFresh() {
  fresh = { id: state.project.song, snapshot: history.current };
}

/* ---- versions ---- */

export function saveVersion(name) {
  const { song } = state.project;
  const snapshot = history.current;
  fresh = { id: null, snapshot: '' };
  saveNow();
  return inTurn(() => addVersion(song, name, snapshot));
}

/* ---- the list ---- */

export async function listSongs() {
  await queue;
  return (await readSongs()).sort((a, b) => b.saved - a.saved);
}

/* returns the saved project, or null */
export async function readSong(id) {
  await queue;
  const saved = await readRecord('song:' + id);
  return saved ? JSON.parse(saved) : null;
}

export const copySong = (id) =>
  inTurn(async () => {
    const songs = await readSongs();
    const original = songs.find((s) => s.id === id);
    const project = JSON.parse(await readRecord('song:' + id));
    const copy = { ...original, id: newSongId(), name: original.name + ' copy', saved: Date.now(), fresh: false };
    Object.assign(project, { song: copy.id, name: copy.name });
    if (!(await writeRecord('song:' + copy.id, JSON.stringify(project)))) return onFailure();
    await writeRecord('songs', [copy, ...songs]);
  });

export const deleteSong = (id) =>
  inTurn(async () => {
    await writeRecord(
      'songs',
      (await readSongs()).filter((s) => s.id !== id),
    );
    await removeRecords(id);
    await forgetUnused();
  });

/* recordings are big, so those that no song and no version uses any more are thrown away */
async function forgetUnused() {
  const used = new Set(state.project.sources.map((s) => s.id));
  const collect = (json) => json && JSON.parse(json).sources?.forEach((source) => used.add(source.id));
  for (const { id } of await readSongs()) {
    collect(await readRecord('song:' + id));
    for (const version of await readVersions(id)) collect(version.project);
  }
  for (const past of [...history.past, ...history.future]) collect(past);
  await forgetRecordings([...used]);
}

/* the song that was open last time, or null. Moves over the one song that older versions of the app kept */
export async function lastSong() {
  await moveOldRecords(FIRST_SOURCE);
  const id = await readRecord('open');
  if (id) return readSong(id);
  const old = await readRecord('project');
  if (!old) return null;
  const project = JSON.parse(old);
  if (!project.tracks?.length) return null;
  enterSong(project);
  return project;
}

export const forgetOldRecord = () => inTurn(() => writeRecord('project', null));

export const cleanUp = () => inTurn(forgetUnused);
