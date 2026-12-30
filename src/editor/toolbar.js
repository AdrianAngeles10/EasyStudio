import { $, listen, showStatus } from '../dom.js';
import { player } from '../playback/player-state.js';
import { matchTempo, pause, play, playheadBeat, restartIfPlaying } from '../playback/player.js';
import { commit, redo, undo } from '../project/history.js';
import { currentTrack, selectedItems, state } from '../project/state.js';
import { clamp } from '../util.js';
import { setCleanOpen, updateCleanPreview } from './clean-filter.js';
import {
  changePitch,
  deleteSelected,
  duplicateSelected,
  fixKey,
  fixTiming,
  rescaleGrid,
  splitAtPlayhead,
} from './edits.js';
import { renderPanels, renderToolbar } from './panels.js';
import { requestDraw, view, zoomTime } from './view.js';

/* the play button shows what pressing it will do */
export function showPlaying(playing) {
  $('pIcon').setAttribute('d', playing ? 'M4 3h4v12H4zM11 3h4v12h-4z' : 'M4 2l12 7-12 7z');
  $('pSay').textContent = playing ? 'Pause' : 'Play';
  $('bPlay').setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

export function setSpeed(bpm) {
  const beat = playheadBeat();
  const was = player.playing;
  if (was) pause();
  state.project.bpm = bpm;
  $('bpm').value = bpm;
  player.position = beat;
  commit();
  matchTempo().then(() => was && play(beat));
}

export function renameProject(name) {
  state.project.name = name.trim() || 'My song';
  $('projectName').value = state.project.name;
  commit();
  renderPanels();
}

function initProjectName() {
  const box = $('projectName');
  listen('projectName', () => renameProject(box.value), 'change');
  listen('projectName', () => box.select(), 'focus');
  listen(
    'projectName',
    (e) => {
      if (e.key === 'Escape') box.value = state.project.name;
      if (e.key === 'Escape' || e.key === 'Enter') box.blur();
    },
    'keydown',
  );
}

export function initToolbar() {
  initProjectName();

  $('tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]');
    if (b) {
      state.tool = b.dataset.tool;
      renderPanels();
    }
  });

  listen('bPlay', () => (player.playing ? pause() : ((view.follow = true), play())));

  listen('bStop', () => {
    if (player.playing) pause();
    player.position = state.project.loop.on ? state.project.loop.a : 0;
    view.scrollX = Math.max(0, player.position - 1);
    requestDraw();
  });

  listen('bLoop', () => {
    state.project.loop.on = !state.project.loop.on;
    commit();
    renderPanels();
    restartIfPlaying();
    showStatus(
      state.project.loop.on
        ? 'Drag the ends of the yellow bar to choose what repeats. Click it to remove the loop.'
        : 'Loop removed.',
    );
  });

  listen('bClean', () => setCleanOpen(!state.cleaning));

  listen('cNo', () => setCleanOpen(false));

  listen('strict', updateCleanPreview, 'input');

  listen('cAll', updateCleanPreview, 'change');

  listen('cGo', () => {
    const c = state.doubtful.size;
    if (!c) return;
    for (const t of state.project.tracks) t.notes = t.notes.filter((n) => !state.doubtful.has(n.i));
    state.selection.clear();
    commit();
    setCleanOpen(false);
    renderToolbar();
    showStatus(
      c + (c === 1 ? ' doubtful note or beat' : ' doubtful notes and beats') + ' removed. Undo brings them back.',
    );
  });

  listen('bMore', () => {
    const open = $('more').hidden;
    $('more').hidden = !open;
    $('bMore').setAttribute('aria-expanded', open);
    $('bMore').querySelector('span').textContent = open ? 'Less' : 'More';
  });

  listen('stay', (e) => (state.stayInKey = e.target.checked), 'change');

  listen('bUndo', () => undo());

  listen('bRedo', () => redo());

  listen('bQuant', fixTiming);

  listen('bKey', fixKey);

  listen('bDup', duplicateSelected);

  listen('bDel', deleteSelected);

  listen('bSplit', splitAtPlayhead);

  listen('octaveDown', () => changePitch(-1, true));

  listen('octaveUp', () => changePitch(1, true));

  listen('stepDown', () => changePitch(-1, false));

  listen('stepUp', () => changePitch(1, false));

  listen('bIn', () => zoomTime(1.35));

  listen('bOut', () => zoomTime(1 / 1.35));

  listen('bHalf', () => rescaleGrid(0.5));

  listen('bTwice', () => rescaleGrid(2));

  listen('snap', requestDraw, 'change');

  listen(
    'key',
    (e) => {
      const v = e.target.value;
      state.project.key = v ? { root: parseInt(v), minor: v.endsWith('m') } : null;
      commit();
    },
    'change',
  );

  listen(
    'bpm',
    (e) => {
      const bpm = clamp(+e.target.value || state.project.bpm, 30, 300);
      e.target.value = bpm;
      setSpeed(bpm);
    },
    'change',
  );

  listen(
    'send',
    (e) => {
      const d = state.project.tracks.find((t) => t.id === +e.target.value);
      if (!d) return;
      const s = selectedItems(),
        t = currentTrack();
      t.notes = t.notes.filter((n) => !state.selection.has(n.i));
      d.notes.push(...s);
      state.selection.clear();
      commit();
      renderToolbar();
      showStatus(s.length + ' moved to ' + d.name + '.');
    },
    'change',
  );
}
