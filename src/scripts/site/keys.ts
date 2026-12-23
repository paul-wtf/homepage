import { PLACES } from '../../data/places';
import type { Navigator } from './navigator';
import type { Overlays } from './overlays';

function isTyping(el: Element | null): boolean {
  // A field in a closed overlay keeps the focus until the next frame.
  if (!el?.checkVisibility()) return false;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

/** Space presses it. On a link it only scrolls. */
const isPressable = (el: Element | null) => !!el?.matches('button, summary, [role="button"], [role="tab"]');

const MOVES: Record<string, { direction: 1 | -1; by: 'line' | 'page' }> = {
  ArrowDown: { direction: 1, by: 'line' },
  ArrowUp: { direction: -1, by: 'line' },
  PageDown: { direction: 1, by: 'page' },
  PageUp: { direction: -1, by: 'page' },
};
const ENDS: Record<string, { direction: 1 | -1; place: number }> = {
  Home: { direction: -1, place: 0 },
  End: { direction: 1, place: PLACES.length - 1 },
};

export function bindKeys(nav: Navigator, overlays: Overlays): void {
  let pressed: Element | null = null;
  document.addEventListener('pointerdown', (e) => (pressed = e.target as Element), { capture: true });

  function move(e: KeyboardEvent, from: Element | null): boolean {
    if (e.key === ' ') {
      if (isPressable(document.activeElement) || !from?.closest('[data-win]')) return false;
      return nav.press({ direction: e.shiftKey ? -1 : 1, by: 'page', repeat: e.repeat, from });
    }
    if (!e.shiftKey && MOVES[e.key]) return nav.press({ ...MOVES[e.key], repeat: e.repeat, from });
    if (!e.shiftKey && ENDS[e.key]) {
      const { direction, place } = ENDS[e.key];
      if (!nav.scrollWindow({ direction, by: 'end', from }) && !e.repeat) nav.go(place);
      return true;
    }
    if (!/^[1-9]$/.test(e.key) || !PLACES[Number(e.key)]) return false;
    if (!e.repeat) nav.go(Number(e.key));
    return true;
  }

  const actions: Record<string, () => void> = {
    '/': overlays.openLauncher,
    t: overlays.toggleTerminal,
    '?': () => overlays.openText('keys'),
  };

  // On window, so that a dialog closes before the popout or menu it covers.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.isComposing || !overlays.blocking) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) overlays.closeTop();
    },
    { capture: true }
  );

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    if (overlays.blocking) return;
    const focus = document.activeElement;
    // Text takes no focus, but the browser scrolls with the keys what was clicked last.
    const from = focus?.contains(pressed) ? pressed : focus;
    if (!isTyping(focus) && move(e, from)) {
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.key === 'Escape') {
      if (overlays.closeTop()) e.preventDefault();
      return;
    }
    const action = actions[e.key.toLowerCase()];
    if (!action || isTyping(focus)) return;
    e.preventDefault();
    action();
  });
}
