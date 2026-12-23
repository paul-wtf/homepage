/** Less than this is rounding, or a toolbar that moves. In pixels. */
const LOWEST = 24;

/**
 * An on-screen keyboard lies on top of the page. Neither the size of the page nor `dvh` changes, only the visual
 * viewport. While there is one, the part that is left stands in `--seen-top`, `--seen-height` and `--covered`, which
 * counts from below.
 */
export function bindKeyboard(): void {
  const seen = window.visualViewport;
  if (!seen) return;
  const root = document.documentElement;
  const screen = document.querySelector<HTMLElement>('.zen-frame')!;

  function follow(): void {
    const { offsetTop, height, scale } = seen!;
    const all = screen.offsetHeight;
    // An enlarged page is not seen as a whole either.
    const open = scale < 1.01 && all - height > LOWEST;
    root.toggleAttribute('data-keyboard', open);
    const parts = { 'seen-top': offsetTop, 'seen-height': height, covered: Math.max(0, all - offsetTop - height) };
    for (const [name, value] of Object.entries(parts)) root.style.setProperty(`--${name}`, open ? `${value}px` : null);
  }

  for (const type of ['resize', 'scroll']) seen.addEventListener(type, follow);
}
