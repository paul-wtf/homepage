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

export function bindKeys(_nav: Navigator, overlays: Overlays): void {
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
    if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    if (overlays.blocking) return;
    if (e.key === 'Escape') {
      if (overlays.closeTop()) e.preventDefault();
      return;
    }
    const action = actions[e.key.toLowerCase()];
    if (!action || isTyping(document.activeElement)) return;
    e.preventDefault();
    action();
  });
}
