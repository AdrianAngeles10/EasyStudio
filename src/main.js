/* Starts the app and connects its parts. */
import { initExportDialog } from './dialogs/export-dialog.js';
import { initHumDialog } from './dialogs/hum-dialog.js';
import { initImportDialog } from './dialogs/import-dialog.js';
import { initSaving } from './dialogs/save-file.js';
import { initScoreDialog } from './dialogs/score-dialog.js';
import { initSheetDialog } from './dialogs/sheet-dialog.js';
import { showSaved } from './dialogs/show-project.js';
import { initSongFile } from './dialogs/song-file-dialog.js';
import { initSongsDialog } from './dialogs/songs-dialog.js';
import { initSoundFile } from './dialogs/sound-file.js';
import { initStartDialog, openStart } from './dialogs/start-dialog.js';
import { initVoiceDialog } from './dialogs/voice-dialog.js';
import { $, showStatus } from './dom.js';
import { initCheckup } from './editor/checkup.js';
import { startDrawing } from './editor/drawing.js';
import { initDrumGrid } from './editor/drum-grid.js';
import { initIdeas } from './editor/ideas-panel.js';
import { initKnobs } from './editor/knob.js';
import { initMixer } from './editor/mixer-panel.js';
import { initPanels, renderPanels } from './editor/panels.js';
import { initPointer } from './editor/pointer.js';
import { initSections } from './editor/sections-bar.js';
import { initShortcuts } from './editor/shortcuts.js';
import { initToolbar, showPlaying } from './editor/toolbar.js';
import { requestDraw } from './editor/view.js';
import { emit, on } from './events.js';
import { player } from './playback/player-state.js';
import { matchTempo } from './playback/player.js';
import { createDemo } from './project/demo.js';
import { history, resetHistory } from './project/history.js';
import {
  cleanUp,
  enterSong,
  forgetOldRecord,
  lastSong,
  markFresh,
  saveNow,
  saveSoon,
  startSaving,
} from './project/library.js';
import { state } from './project/state.js';

on('project-changed', () => {
  $('bUndo').disabled = !history.past.length;
  $('bRedo').disabled = !history.future.length;
  saveSoon();
  player.mixer?.set(state.project);
  requestDraw();
});

on('history-moved', () => {
  renderPanels();
  matchTempo();
});

on('transport-changed', () => {
  showPlaying(player.playing);
  requestDraw();
});

function startWithDemo() {
  state.project = createDemo();
  enterSong(state.project);
  state.trackId = state.project.tracks[0].id;
  resetHistory();
  markFresh();
  renderPanels();
  $('bUndo').disabled = $('bRedo').disabled = true;
  showStatus(
    matchMedia('(pointer:coarse)').matches
      ? 'Demo tune. Tap to add a note, drag to move it, two fingers to scroll.'
      : 'Demo tune. Click to add a note, drag to move it, drag its right end to stretch it, right-click to erase.',
  );
}

/* picks up the song that was open last time. Returns false if there is none */
async function restoreLastSession() {
  try {
    const project = await lastSong();
    if (!project?.tracks?.length || history.past.length) return false;
    const opened = showSaved(project);
    resetHistory(); // the demo is not worth going back to
    emit('project-changed');
    showStatus('Picked up where you left off with ' + project.name + '.');
    await saveNow();
    await forgetOldRecord();
    await opened;
    cleanUp();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

startSaving(() =>
  showStatus(
    "This song couldn't be saved: the browser is out of space. Delete songs you don't need in My saved songs.",
  ),
);
initPanels(); // first, because showing the demo needs the key menu to be filled
initKnobs();
initMixer();
startWithDemo();
initSaving();
initToolbar();
initShortcuts();
initPointer();
initDrumGrid();
initImportDialog();
initExportDialog();
initSheetDialog();
initScoreDialog();
initHumDialog();
initSoundFile();
initVoiceDialog();
initIdeas();
initStartDialog();
initSongsDialog();
initSongFile();
initSections();
initCheckup();
startDrawing();
restoreLastSession().then((restored) => restored || openStart());
