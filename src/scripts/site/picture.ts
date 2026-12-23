/** Further than this it was a selection, and not a click. In pixels. */
const STILL = 6;

/**
 * Clicks on the picture behind the page, and the pointer over it. `find` gets pixels from the upper left corner of the
 * canvas and says what a click there does.
 */
export function bindPicture(view: HTMLElement, find: (x: number, y: number) => (() => void) | null): void {
  const canvas = document.querySelector('[data-scene-canvas]')!;
  let pressed = { x: 0, y: 0 };
  let moved = false;

  function actionAt({ target, clientX, clientY }: MouseEvent): (() => void) | null {
    if ((target as Element).closest('[data-win], a, button')) return null;
    const { left, top } = canvas.getBoundingClientRect();
    return find(clientX - left, clientY - top);
  }

  // Not pointer events: those would send every touch through this thread, and a swipe never ends in a click.
  view.addEventListener('mousedown', (e) => {
    pressed = { x: e.clientX, y: e.clientY };
    moved = false;
  });
  view.addEventListener('mousemove', (e) => {
    if (e.buttons) moved ||= Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > STILL;
    view.style.cursor = !e.buttons && actionAt(e) ? 'pointer' : '';
  });
  view.addEventListener('click', (e) => {
    if (!moved) actionAt(e)?.();
  });
}
