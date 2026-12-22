import { contacts } from '../../data/contact';
import { PLACES } from '../../data/places';
import { projects } from '../../data/projects';
import { ui } from '../../data/ui';
import { lang } from '../lang';
import { initScrollFocus } from '../scroll-focus';
import { FLAVORS, setFlavor } from '../theme';
import { bindKeys } from './keys';
import type { LauncherEntry } from './launcher';
import { createNavigator } from './navigator';
import { createOverlays, type TextId } from './overlays';

const { launcher: kind, paths, places } = ui[lang];

const nav = createNavigator();
const overlays = createOverlays(nav, entries);

function showContact(label: string): void {
  const place = PLACES.indexOf('contact');
  nav.go(place);
  const tiles = [...document.querySelectorAll<HTMLElement>('#contact .tile')];
  tiles.find((t) => t.querySelector('.label')?.textContent === label)?.focus({ preventScroll: true });
}

function entries(): LauncherEntry[] {
  const texts = [...document.querySelectorAll<HTMLTemplateElement>('template[data-text]')];
  return [
    ...PLACES.map((id, place) => ({
      label: `${place} ${places[id]}`,
      kind: kind.place,
      run: () => nav.go(place),
    })),
    ...projects.map((p) => ({
      label: p.name,
      detail: `~/${paths.projects}/${p.name}`,
      kind: kind.project,
      run: () => nav.go(PLACES.indexOf('projects'), { project: p.name }),
    })),
    ...texts.map(({ dataset }) => ({
      label: dataset.label ?? '',
      detail: dataset.path,
      kind: kind.window,
      run: () => void overlays.openText(dataset.text as TextId),
    })),
    ...contacts.map((c) => ({
      label: c.label,
      detail: `~/${paths.contact}/${c.kind}`,
      kind: kind.contact,
      run: () => showContact(c.label),
    })),
    ...FLAVORS.map((flavor) => ({
      label: `theme ${flavor}`,
      detail: 'Catppuccin',
      kind: kind.theme,
      run: () => setFlavor(flavor),
    })),
  ];
}

bindKeys(nav, overlays);
document.querySelector('#search-open')?.addEventListener('click', overlays.openLauncher);
initScrollFocus();
