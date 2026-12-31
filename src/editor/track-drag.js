/* Dragging a track to another place in the list. With a mouse any quiet part of the row works, with a finger only the
   grip, because the rest scrolls the list. */
import { $ } from '../dom.js';

const START = 5; // pixels to move before it counts as dragging and not as a click
const EDGE = 36; // this close to the end of the list, it scrolls

/* the rows that are listed together: next to each other, without a heading in between */
function neighbours(row) {
  const rows = [row];
  while (rows[0].previousElementSibling?.matches('.tr')) rows.unshift(rows[0].previousElementSibling);
  while (rows.at(-1).nextElementSibling?.matches('.tr')) rows.push(rows.at(-1).nextElementSibling);
  return rows;
}

/* onMove(id, steps) is called when a track is dropped in another place */
export function initTrackDrag(onMove) {
  const list = $('list');
  let drag = null;
  let isDropped = false; // the click that comes after a drop is not meant as a click

  function follow(e) {
    const { row, rows, at, isAcross, size } = drag;
    const scrolled = (isAcross ? list.scrollLeft : list.scrollTop) - drag.scroll;
    const moved = (isAcross ? e.clientX : e.clientY) - drag.start + scrolled;
    if (!drag.isMoving) {
      if (Math.abs(moved) < START) return;
      drag.isMoving = true;
      list.setPointerCapture(e.pointerId);
      list.classList.add('dragging');
      row.classList.add('held');
    }
    const box = list.getBoundingClientRect();
    const [here, first, last] = isAcross ? [e.clientX, box.left, box.right] : [e.clientY, box.top, box.bottom];
    const push = here < first + EDGE ? -8 : here > last - EDGE ? 8 : 0;
    list.scrollBy(isAcross ? push : 0, isAcross ? 0 : push);

    const distance = Math.max(-at * size, Math.min((rows.length - 1 - at) * size, moved));
    drag.steps = Math.round(distance / size);
    const shift = (pixels) => (isAcross ? `translateX(${pixels}px)` : `translateY(${pixels}px)`);
    rows.forEach((other, i) => {
      const makesRoom = drag.steps > 0 ? i > at && i <= at + drag.steps : i < at && i >= at + drag.steps;
      other.style.transform = shift(other === row ? distance : makesRoom ? -Math.sign(drag.steps) * size : 0);
    });
  }

  function end(isKept) {
    if (!drag) return;
    const { row, rows, steps, isMoving } = drag;
    drag = null;
    if (!isMoving) return;
    list.classList.remove('dragging');
    row.classList.remove('held');
    for (const other of rows) other.style.transform = '';
    isDropped = true;
    setTimeout(() => (isDropped = false));
    if (isKept && steps) onMove(+row.dataset.t, steps);
  }

  list.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.tr');
    const onGrip = e.target.closest('.grip');
    if (!row || e.button || !e.isPrimary || e.target.closest('.cap') || (e.pointerType !== 'mouse' && !onGrip)) return;
    const isAcross = getComputedStyle(list).flexDirection === 'row';
    const rows = neighbours(row);
    drag = {
      row,
      rows,
      at: rows.indexOf(row),
      isAcross,
      size: isAcross ? row.offsetWidth : row.offsetHeight,
      start: isAcross ? e.clientX : e.clientY,
      scroll: isAcross ? list.scrollLeft : list.scrollTop,
      steps: 0,
      isMoving: false,
    };
  });
  list.addEventListener('pointermove', (e) => drag && follow(e));
  list.addEventListener('pointerup', () => end(true));
  list.addEventListener('pointercancel', () => end(false));
  window.addEventListener('pointerup', () => end(true));
  window.addEventListener('keydown', (e) => e.key === 'Escape' && drag?.isMoving && end(false));
  list.addEventListener(
    'click',
    (e) => {
      if (isDropped) e.stopPropagation();
    },
    true,
  );
  /* the same with the keyboard */
  list.addEventListener('keydown', (e) => {
    if (!e.target.matches('.grip')) return;
    const steps = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (!steps) return;
    e.preventDefault();
    e.stopPropagation();
    const id = e.target.closest('.tr').dataset.t;
    onMove(+id, steps);
    list.querySelector(`[data-t="${id}"] .grip`)?.focus();
  });
}
