import { contacts, type ContactEntry } from '../../data/contact';
import { PANES, PLACES, type PaneId, type PlaceId } from '../../data/places';
import { projects } from '../../data/projects';
import { nixLogo, tools } from '../../data/tools';
import { ui } from '../../data/ui';
import { revealEmail } from '../contact-actions';
import { lang } from '../lang';
import type { SceneHandle } from '../scene/index';
import { loadScene } from '../scene/loader';
import { sceneValues } from '../scene/mapping';
import { FLAVORS, setFlavor } from '../theme';
import { parseHash, type Target } from './anchors';
import { bindKeys } from './keys';
import type { LauncherEntry } from './launcher';
import { createNavigator } from './navigator';
import { createOverlays, type TextId } from './overlays';
import { createPanes, isListed } from './panes';

const { launcher: kind, panes: paneNames, paths, places, windows } = ui[lang];
const CONTACT = PLACES.indexOf('contact');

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
  panes.visit(id);
  history.replaceState({ place }, '');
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
arrive(nav.current);
if (left !== undefined && left !== start?.place) nav.go(left, { instant: true });
else if (start) follow(start, true);
bindKeys(nav, overlays);
document.querySelector('#search-open')?.addEventListener('click', overlays.openLauncher);

const css = getComputedStyle(document.documentElement);
const color = (name: string): string => css.getPropertyValue(`--${name}`).trim();
const houses = projects.map(({ name, liveUrl }) => ({ name, live: !!liveUrl }));
const startPlace = document.querySelector<HTMLElement>('#start')!;
const startLines = [...startPlace.querySelectorAll('p')];
let scene: SceneHandle | null = null;
let position = nav.current;

/** The lines under the name stand where the sky goes from its dark upper to its lighter lower color. */
function ink(): void {
  if (!scene) return;
  const { top, height } = startPlace.getBoundingClientRect();
  for (const line of startLines) {
    const { bottom } = line.getBoundingClientRect();
    const dark = scene.skyLuminance((bottom - top) / height) > 0.18;
    line.dataset.ink = dark ? 'dark' : 'light';
  }
}

function light(): void {
  if (!scene || document.visibilityState !== 'visible') return;
  const values = sceneValues(null, houses, new Date(), null);
  scene.apply(values);
  document.documentElement.style.setProperty('--sky-top', values.light.top);
  document.documentElement.style.setProperty('--sky-low', values.light.low);
  ink();
}

nav.onScroll((p) => {
  position = p;
  scene?.position(p);
});
setInterval(light, 60_000);
document.addEventListener('visibilitychange', light);
const sizes = new ResizeObserver(ink);
for (const element of [startPlace, ...startLines]) sizes.observe(element);

loadScene(
  {
    projects: houses,
    tools,
    logo: nixLogo.join('\n'),
    palette: ['surface1', 'red', 'green', 'sun', 'sky', 'teal', 'subtext1', 'text'].map(color),
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
  (ready) => {
    scene = ready;
    scene.accents({ teal: color('teal'), yellow: color('sun'), red: color('red'), green: color('green'), sky: color('sky') });
    scene.position(position);
    light();
  },
  () => (scene = null)
);
