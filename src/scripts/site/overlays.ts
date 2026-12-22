import { PLACES } from '../../data/places';
import { projects } from '../../data/projects';
import { ui } from '../../data/ui';
import { lang } from '../lang';
import { latest } from '../live/status';
import { createLauncher, type LauncherEntry } from './launcher';
import { createLock } from './lock';
import type { Navigator } from './navigator';
import { createTerminal, isCommand, launchable, type Terminal } from './terminal';

export type TextId = 'til' | 'changelog' | 'keys' | `cat:${string}`;

export interface Overlays {
  openLauncher(): void;
  openText(id: TextId): boolean;
  openTerminal(line?: string, run?: boolean): void;
  toggleTerminal(): void;
  closeTop(): boolean;
  readonly blocking: boolean;
}

const strings = ui[lang];

function findTarget(target: string): { place: number; project?: string } | null {
  const [head, name, ...rest] = target.trim().toLowerCase().split('/');
  if (rest.length) return null;
  const wanted = head.replaceAll('-', ' ');
  const place = /^\d$/.test(head)
    ? Number(head)
    : PLACES.findIndex((id) => id === wanted || strings.places[id] === wanted);
  const id = PLACES[place];
  if (!id) return null;
  if (name === undefined) return { place };
  const project = id === 'projects' && projects.find((p) => p.name.toLowerCase() === name);
  return project ? { place, project: project.name } : null;
}

function setUpDialog(dialog: HTMLDialogElement): void {
  // Chromium hands the focus back without the caret when a click moved the selection,
  // and the field then ignores what is typed.
  dialog.addEventListener('close', () => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement) el.setSelectionRange(el.selectionStart, el.selectionEnd);
  });
  let pressed = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressed = e.target === dialog;
  });
  dialog.addEventListener('click', (e) => {
    if (pressed && e.target === dialog) dialog.close();
  });
}

export function createOverlays(nav: Navigator, entries: () => LauncherEntry[]): Overlays {
  const dock = document.querySelector<HTMLElement>('[data-terminal]')!;
  const text = document.querySelector<HTMLDialogElement>('[data-text-window]')!;
  const textBox = text.querySelector<HTMLElement>('.overlay-window')!;
  const lock = createLock();
  const launcher = createLauncher(allEntries, typedLine);
  let terminal: Terminal | null = null;
  let before: Element | null = null;

  document.querySelectorAll<HTMLDialogElement>('dialog').forEach(setUpDialog);
  dock.querySelector('[data-terminal-close]')?.addEventListener('click', closeTerminal);

  function allEntries(): LauncherEntry[] {
    const kind = strings.launcher;
    return [
      ...entries(),
      ...launchable.map((c) => ({
        label: c.usage,
        detail: c.description,
        kind: kind.command,
        run: () => openTerminal(c.line, c.complete),
      })),
      { label: kind.lock, kind: kind.action, run: lock.now },
    ];
  }

  function typedLine(query: string): LauncherEntry | null {
    const words = query.trim().split(/\s+/);
    if (words.length < 2 || !isCommand(words[0])) return null;
    const line = words.join(' ');
    return { label: line, kind: strings.launcher.command, run: () => openTerminal(line, true) };
  }

  function openLauncher(): void {
    text.close();
    launcher.open();
  }

  function openText(id: TextId): boolean {
    const template = document.querySelector<HTMLTemplateElement>(`template[data-text="${CSS.escape(id)}"]`);
    if (!template) return false;
    launcher.close();
    textBox.replaceChildren(template.content.cloneNode(true));
    text.setAttribute('aria-label', template.dataset.label ?? '');
    if (!text.open) text.showModal();
    textBox.scrollTop = 0;
    textBox.focus({ preventScroll: true });
    return true;
  }

  function startTerminal(): Terminal {
    const term = createTerminal({
      go(target) {
        const found = findTarget(target);
        if (found) nav.go(found.place, { project: found.project });
        return !!found;
      },
      close: closeTerminal,
      live: latest,
      open: (url) => window.open(url, '_blank', 'noopener,noreferrer'),
      photo: (cat) => openText(`cat:${cat}`),
      lock: lock.now,
    });
    dock.append(term.el);
    return term;
  }

  function openTerminal(line?: string, run = false): void {
    terminal ??= startTerminal();
    if (!dock.contains(document.activeElement)) before = document.activeElement;
    dock.hidden = false;
    terminal.focus();
    if (line === undefined) return;
    if (run) terminal.exec(line);
    else terminal.fill(line);
  }

  function closeTerminal(): void {
    const inside = dock.contains(document.activeElement);
    dock.hidden = true;
    if (inside && before instanceof HTMLElement) before.focus({ preventScroll: true });
    before = null;
  }

  return {
    openLauncher,
    openText,
    openTerminal,
    toggleTerminal() {
      if (dock.hidden) openTerminal();
      else closeTerminal();
    },
    closeTop() {
      if (launcher.isOpen()) launcher.close();
      else if (text.open) text.close();
      else if (!dock.hidden) closeTerminal();
      else return false;
      return true;
    },
    get blocking() {
      return launcher.isOpen() || text.open || lock.isLocked();
    },
  };
}
