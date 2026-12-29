import { $ } from '../dom.js';
import { player } from '../playback/player-state.js';
import { pause, play, seek } from '../playback/player.js';
import { redo, undo } from '../project/history.js';
import { currentItems, state } from '../project/state.js';
import {
  copySelected,
  deleteSelected,
  duplicateSelected,
  nudgeSelected,
  pasteItems,
  splitAtPlayhead,
} from './edits.js';
import { toggleMixer } from './mixer-panel.js';
import { renderPanels, renderToolbar } from './panels.js';
import { requestDraw, view } from './view.js';

export function initShortcuts() {
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const tag = e.target.tagName,
      typing = (tag === 'INPUT' && e.target.type !== 'range') || tag === 'SELECT';
    if (typing) return;
    const c = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase(),
      s = +$('snap').value || 0.25;
    let hit = true;
    if (k === ' ') player.playing ? pause() : ((view.follow = true), play());
    else if (c && k === 'z') e.shiftKey ? redo() : undo();
    else if (c && k === 'y') redo();
    else if (c && k === 'a') {
      state.selection = new Set(currentItems().map((n) => n.i));
      renderToolbar();
      requestDraw();
    } else if (c && k === 'c') copySelected();
    else if (c && k === 'x') {
      copySelected();
      deleteSelected();
    } else if (c && k === 'v') pasteItems();
    else if (c && (k === 'd' || k === 'b')) duplicateSelected();
    else if (k === 'delete' || k === 'backspace') deleteSelected();
    else if (k === 'escape') {
      state.selection.clear();
      renderToolbar();
      requestDraw();
    } else if (tag === 'INPUT') hit = false;
    else if (k === 'arrowup') nudgeSelected(c || e.shiftKey ? 12 : 1, 0);
    else if (k === 'arrowdown') nudgeSelected(c || e.shiftKey ? -12 : -1, 0);
    else if (k === 'arrowleft') nudgeSelected(0, -s);
    else if (k === 'arrowright') nudgeSelected(0, s);
    else if (!c && k === 's') splitAtPlayhead();
    else if (!c && k === 'm') toggleMixer();
    else if (!c && '123'.includes(k)) {
      state.tool = ['draw', 'select', 'erase'][+k - 1];
      renderPanels();
    } else if (!c && k === 'home') {
      seek(0);
      view.scrollX = 0;
    } else hit = false;
    if (hit) e.preventDefault();
  });
}
