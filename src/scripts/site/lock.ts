import { latest, subscribe } from '../live/status';
import { ui } from '../../data/ui';
import { lang } from '../lang';

const CLOCK_MS = 1000;

export interface Lock {
  now(): void;
  isLocked(): boolean;
  onChange(cb: (locked: boolean) => void): void;
}

export function createLock(): Lock {
  const el = document.querySelector<HTMLElement>('[data-lock]');
  const time = el?.querySelector<HTMLElement>('[data-lock-time]');
  const date = el?.querySelector<HTMLElement>('[data-lock-date]');
  const track = el?.querySelector<HTMLElement>('[data-lock-track]');
  const trackText = el?.querySelector<HTMLElement>('[data-lock-track-text]');
  const html = document.documentElement;
  const listeners: ((locked: boolean) => void)[] = [];

  let locked = false;
  let clock = 0;
  let before: Element | null = null;

  function render(): void {
    const now = new Date();
    if (time) time.textContent = now.toLocaleTimeString(ui[lang].locale, { hour: '2-digit', minute: '2-digit' });
    if (date) date.textContent = now.toLocaleDateString(ui[lang].locale, { weekday: 'long', day: 'numeric', month: 'long' });
    const music = latest()?.music;
    if (track) track.hidden = !music;
    if (track && music) track.dataset.state = music.state;
    if (trackText && music) trackText.textContent = `${music.track} · ${music.artist}`;
  }

  function lock(): void {
    if (!el || locked) return;
    locked = true;
    before = document.activeElement;
    render();
    clock = window.setInterval(render, CLOCK_MS);
    el.hidden = false;
    html.classList.add('is-locked');
    el.focus({ preventScroll: true });
    announce();
  }

  function announce(): void {
    for (const cb of listeners) cb(locked);
  }

  function unlock(e: Event): void {
    if (!el || !locked) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    locked = false;
    clearInterval(clock);
    el.hidden = true;
    html.classList.remove('is-locked');
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    before = null;
    announce();
  }

  // On window, so the unlocking key is swallowed before any document listener sees it.
  // The click and not the pointerdown, because a tap would otherwise go on to the link below.
  for (const type of ['keydown', 'click']) window.addEventListener(type, unlock, { capture: true });
  subscribe(() => {
    if (locked) render();
  });

  return { now: lock, isLocked: () => locked, onChange: (cb) => void listeners.push(cb) };
}
