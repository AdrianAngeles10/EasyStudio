/* "My saved songs": every song kept in this browser, and the older versions of the one that is open. */
import { $, listen, showStatus } from '../dom.js';
import { renameProject } from '../editor/toolbar.js';
import { emit } from '../events.js';
import { history } from '../project/history.js';
import { copySong, deleteSong, listSongs, readSong, readVersions, saveNow, saveVersion } from '../project/library.js';
import { state } from '../project/state.js';
import { escapeHtml, formatTime } from '../util.js';
import { showSaved } from './show-project.js';
import { openWindow } from './open-window.js';

let versions = [];
let deleting = null; // the id of the song that is asking "are you sure?"

function timeAgo(at) {
  const minutes = Math.floor((Date.now() - at) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const time = new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (new Date(at).toDateString() === new Date().toDateString()) return `today, ${time}`;
  return `${new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

function songRow(song) {
  const name = escapeHtml(song.name);
  const isOpen = song.id === state.project.song;
  const about = `${formatTime((song.beats * 60) / song.bpm)} long, saved ${timeAgo(song.saved)}`;
  const buttons =
    deleting === song.id
      ? `<span class="sure">Delete for good?</span><button class="danger" data-really="${song.id}">Delete</button><button data-keep>Keep</button>`
      : `${isOpen ? '<span class="sure">Open now</span>' : `<button class="main" data-open="${song.id}">Open</button>`}
         <button data-copy="${song.id}" aria-label="Make a copy of ${name}">Copy</button>
         ${isOpen ? '' : `<button data-delete="${song.id}" aria-label="Delete ${name}">Delete</button>`}`;
  return `<li><span><b>${name}</b><small>${about}</small></span>${buttons}</li>`;
}

const versionRow = (version, i) => {
  const isNow = version.project === history.current;
  return `<li><span><b>${escapeHtml(version.name || 'Saved automatically')}</b><small>${timeAgo(version.at)}</small></span>
    ${isNow ? '<span class="sure">Same as now</span>' : `<button data-back="${i}">Go back to this</button>`}</li>`;
};

async function render() {
  versions = await readVersions(state.project.song);
  const songs = await listSongs();
  $('versions').innerHTML =
    versions.map(versionRow).join('') ||
    '<li class="none">None yet. One is also saved every 10 minutes while you work.</li>';
  $('songList').innerHTML = songs.map(songRow).join('') || '<li class="none">Songs you make show up here.</li>';
}

async function open() {
  deleting = null;
  $('songName').value = state.project.name;
  $('versionName').value = '';
  openWindow($('songs'));
  await saveNow();
  render();
}

async function goBack(version) {
  await saveVersion('Before going back');
  const project = JSON.parse(version.project);
  project.song = state.project.song;
  project.name = state.project.name;
  $('songs').close();
  await showSaved(project);
  showStatus(`Back to the version from ${timeAgo(version.at)}. Undo returns to where you were.`);
}

async function openSong(id) {
  await saveNow();
  const project = await readSong(id);
  if (!project) return showStatus("That song couldn't be read.");
  $('songs').close();
  await showSaved(project);
  showStatus(project.name + ' is open.');
}

async function onListClick(e) {
  const { open: opened, copy, delete: deleted, really, keep } = e.target.dataset;
  if (opened) return openSong(opened);
  if (copy) await copySong(copy);
  if (deleted) deleting = deleted;
  if (keep !== undefined) deleting = null;
  if (really) {
    deleting = null;
    await deleteSong(really);
  }
  render();
}

export function initSongsDialog() {
  listen('bSongs', open);
  listen('gShare', () => {
    $('songs').close();
    emit('share-song');
  });
  listen('gNo', () => $('songs').close());
  listen('songList', onListClick);
  listen('versions', (e) => e.target.dataset.back && goBack(versions[e.target.dataset.back]));
  listen(
    'versionForm',
    async (e) => {
      e.preventDefault();
      await saveVersion($('versionName').value.trim() || 'My version');
      $('versionName').value = '';
      render();
    },
    'submit',
  );
  listen(
    'songName',
    async (e) => {
      renameProject(e.target.value);
      e.target.value = state.project.name;
      await saveNow();
      render();
    },
    'change',
  );
}
