import { $ } from '../dom.js';
import { currentTrack, inKey, state } from '../project/state.js';
import { requestDraw } from './view.js';

/* how sure the app is of a note it found, 0 to 1. Notes the person added or moved have no doubt attached. */
function confidenceOf(t, n) {
  if (n.c == null || n.u) return 1;
  let c = n.c;
  const q = n.s * 4,
    d = Math.abs(q - Math.round(q)) / 4;
  if (d > 0.07) c -= 0.06;
  if (n.v < 0.35) c -= 0.05;
  if (t.type === 'synth') {
    if (n.l < 0.12) c -= 0.08;
    if (state.project.key && !inKey(n.p)) c -= 0.07;
  }
  return c;
}

export function updateCleanPreview() {
  state.doubtful = new Set();
  if (!state.cleaning) {
    requestDraw();
    return;
  }
  const who = $('cAll').value,
    th = 0.3 + ($('strict').value / 100) * 0.69,
    by = [];
  let found = 0;
  for (const t of state.project.tracks) {
    if (
      t.type === 'audio' ||
      (who === 'one' && t !== currentTrack()) ||
      (who === 'drums' && t.type !== 'drums') ||
      (who === 'notes' && t.type !== 'synth')
    )
      continue;
    let c = 0;
    for (const n of t.notes) {
      if (n.c != null) found++;
      if (confidenceOf(t, n) < th) {
        state.doubtful.add(n.i);
        c++;
      }
    }
    if (c) by.push(c + ' in ' + t.name);
  }
  $('cSay').textContent = !found
    ? 'This only cleans notes and beats the app found in a song.'
    : state.doubtful.size
      ? `${state.doubtful.size} of ${found} look wrong: ${by.join(', ')}. They are crossed out and silent.`
      : 'Nothing looks wrong at this level. Slide right to be stricter.';
  $('cGo').disabled = !state.doubtful.size;
  $('cGo').textContent = state.doubtful.size ? `Remove ${state.doubtful.size}` : 'Remove them';
  requestDraw();
}

export function setCleanOpen(v) {
  state.cleaning = v;
  $('clean').hidden = !v;
  $('bClean').setAttribute('aria-expanded', v);
  $('bClean').setAttribute('aria-pressed', v);
  updateCleanPreview();
}
