import { contacts, type ContactEntry } from '../../data/contact';
import { PANES, PLACES, type PaneId, type PlaceId } from '../../data/places';
import { projects } from '../../data/projects';
import { ui } from '../../data/ui';
import { revealEmail } from '../contact-actions';
import { lang } from '../lang';
import { MOVE_EVENT } from '../move';
import { FLAVORS, setFlavor } from '../theme';
import { parseHash, type Target } from './anchors';
import { bindKeyboard } from './keyboard';
import { bindKeys } from './keys';
import { bindLandscape } from './landscape';
import type { LauncherEntry } from './launcher';
import { createNavigator } from './navigator';
import { createOverlays, type TextId } from './overlays';
import { createPanes, isListed } from './panes';

const { launcher: kind, panes: paneNames, paths, places, windows } = ui[lang];
const CONTACT = PLACES.indexOf('contact');

// Gone when another module could not be loaded, see Layout.astro. The page works without that one.
document.documentElement.classList.add('js');

const panes = createPanes(document);
const nav = createNavigator(document.querySelector<HTMLElement>('#view')!);
const overlays = createOverlays(nav, entries);

nav.beforeGo((place, { pane, project }) => {
  if (pane) panes.show(PLACES[place], pane);
  if (project) panes.selectProject(project);
});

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
      detail: flavor === 'black-metal' ? 'Bathory' : 'Catppuccin',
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
  for (const link of document.querySelectorAll('#top-nav [data-lang]')) {
    const [page] = link.getAttribute('href')!.split('#');
    link.setAttribute('href', place ? `${page}#${id}` : page);
  }
  for (const win of document.querySelectorAll('[data-win]')) {
    win.classList.toggle('is-focus', win.closest('[data-place]')?.id === id);
  }
  if (place === CONTACT) revealEmail();
  panes.visit(id);
  history.replaceState({ place }, '');
}

/** A key or a swipe moves the page but not the focus, so a screen reader would say nothing. */
function tell(place: number): void {
  const heading = document.querySelector(`#${PLACES[place]} :is(h1, h2)`)!;
  document.querySelector('[data-place-status]')!.textContent = heading.textContent;
}

function follow({ text, place, ...opts }: Target, instant = false): void {
  nav.go(place, { ...opts, instant });
  if (text) overlays.openText(text);
}

/** Tab goes on from the element that had the focus last, as after a link the browser follows itself. */
function tabFrom(el: HTMLElement): void {
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.blur();
  el.removeAttribute('tabindex');
}

/** The place the visitor left this entry of the history at. */
const saved = (): number | undefined => history.state?.place;

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  const target = link && parseHash(link.hash);
  if (!target) return;
  e.preventDefault();
  if (!target.text) {
    if (link.hash !== location.hash) history.pushState({ place: target.place }, '', link.hash);
    tabFrom(document.getElementById(PLACES[target.place])!);
  }
  follow(target);
});

window.addEventListener('hashchange', () => {
  const target = parseHash(location.hash);
  const place = saved();
  if (target) follow(target);
  else if (place !== undefined) nav.go(place);
});

const start = parseHash(location.hash);
const left = saved();
nav.onChange(arrive);
panes.onChange(nav.endSlide);
arrive(nav.current);
if (left !== undefined && left !== start?.place) nav.go(left, { instant: true });
else if (start) follow(start, true);
nav.onChange(tell);
bindKeys(nav, overlays);
bindKeyboard();
nav.onChange(() => window.dispatchEvent(new Event(MOVE_EVENT)));
window.addEventListener('beforeprint', revealEmail);
document.querySelector('#search-open')?.addEventListener('click', overlays.openLauncher);
bindLandscape(nav, panes, overlays);
