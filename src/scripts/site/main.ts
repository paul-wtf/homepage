import { contacts, type ContactEntry } from '../../data/contact';
import { PANES, PLACES, type PaneId, type PlaceId } from '../../data/places';
import { projects } from '../../data/projects';
import { ui } from '../../data/ui';
import { revealEmail } from '../contact-actions';
import { lang } from '../lang';
import { FLAVORS, setFlavor } from '../theme';
import { bindKeys } from './keys';
import type { LauncherEntry } from './launcher';
import { createNavigator } from './navigator';
import { createOverlays, type TextId } from './overlays';
import { createPanes, isListed } from './panes';

const { launcher: kind, panes: paneNames, paths, places, windows } = ui[lang];
const CONTACT = PLACES.indexOf('contact');

const panes = createPanes(document);
const nav = createNavigator((place, { pane, project }) => {
  if (pane) panes.show(PLACES[place], pane);
  if (project) panes.selectProject(project);
});
const overlays = createOverlays(nav, entries);

const goTo = (place: PlaceId, pane?: string): void => nav.go(PLACES.indexOf(place), { pane });

function showProject(name: string): void {
  goTo('projects');
  panes.selectProject(name, { focus: true });
}

function showContact(contact: ContactEntry['kind']): void {
  revealEmail();
  goTo('contact');
  document.querySelector<HTMLElement>(`[data-contact="${contact}"]`)?.focus({ preventScroll: true });
}

function windowEntries(): LauncherEntry[] {
  const pane = (place: keyof typeof PANES, id: PaneId, label: string): LauncherEntry => ({
    label,
    detail: `~/${places[place]}/${paneNames[id]}`,
    kind: kind.window,
    run: () => goTo(place, id),
  });
  return [
    { label: windows.portrait, detail: `~/${paths.about}/portrait`, kind: kind.window, run: () => goTo('about') },
    pane('setup', 'hardware', windows.workstation),
    pane('setup', 'hardware', windows.laptop),
    pane('setup', 'tools', windows.tools),
    pane('sidefacts', 'car', windows.car),
    pane('sidefacts', 'pax', windows.pax),
    pane('sidefacts', 'cats', windows.cats),
    ...(isListed('music') ? [pane('sidefacts', 'music', windows.music)] : []),
    { label: windows.server, detail: `~/${places.homelab}/server`, kind: kind.window, run: () => goTo('homelab') },
  ];
}

function entries(): LauncherEntry[] {
  const texts = [...document.querySelectorAll<HTMLElement>(':is(section, template)[data-text]')];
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
      run: () => showProject(p.name),
    })),
    ...windowEntries(),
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
      run: () => showContact(c.kind),
    })),
    ...FLAVORS.map((flavor) => ({
      label: `theme ${flavor}`,
      detail: 'Catppuccin',
      kind: kind.theme,
      run: () => setFlavor(flavor),
    })),
  ];
}

function arrive(place: number): void {
  const id = PLACES[place];
  for (const link of document.querySelectorAll<HTMLElement>('#top-nav [data-section]')) {
    if (link.dataset.section === id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  for (const win of document.querySelectorAll('[data-win]')) {
    win.classList.toggle('is-focus', win.closest('[data-place]')?.id === id);
  }
  if (place === CONTACT) revealEmail();
}

nav.onChange(arrive);
arrive(nav.current);
bindKeys(nav, overlays);
document.querySelector('#search-open')?.addEventListener('click', overlays.openLauncher);
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-opens]')) {
  const open = () => overlays.openText(link.dataset.opens as TextId);
  link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (open()) e.preventDefault();
  });
  if (link.hash === location.hash) open();
}
