/* Opens a window so that it seems to grow out of the button that was pressed. styles/dialogs.css does the moving. */
let from = null; // the middle of the last thing that was pressed

addEventListener(
  'click',
  (e) => {
    const { left, top, width, height } = e.target.closest?.('button, label')?.getBoundingClientRect() ?? {};
    if (width) from = { x: left + width / 2, y: top + height / 2 };
  },
  true,
);

export function openWindow(dialog) {
  if (dialog.open) return;
  dialog.style.setProperty('--from-x', `${from ? from.x - innerWidth / 2 : 0}px`);
  dialog.style.setProperty('--from-y', `${from ? from.y - innerHeight / 2 : 60}px`);
  dialog.showModal();
}
