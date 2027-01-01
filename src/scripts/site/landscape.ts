import { PLACES } from '../../data/places';
import { projects } from '../../data/projects';
import { nixLogo, tools } from '../../data/tools';
import { ui } from '../../data/ui';
import { lang } from '../lang';
import { latest, subscribe } from '../live/status';
import type { SceneHandle } from '../scene/index';
import { loadScene } from '../scene/loader';
import { sceneValues } from '../scene/mapping';
import type { TextBox } from '../scene/orbit';
import { currentFlavor, gradeOf, THEME_EVENT } from '../theme';
import { WALLPAPER_PREVIEW_EVENT, type WallpaperPreview } from '../wallpaper/scene';
import { createLabels, type Labels } from './labels';
import type { Navigator } from './navigator';
import type { Overlays } from './overlays';
import type { Panes } from './panes';
import { bindPicture } from './picture';

const root = document.documentElement;
const houses = projects.map(({ name, liveUrl }) => ({ name, live: !!liveUrl }));

const start = document.querySelector<HTMLElement>('#start')!;

/** Without a scroll event for so long the page has come to rest. In milliseconds. */
const STILL = 100;

/** With the longest weather, so that sun and moon do not move when the weather comes or changes. */
function measureText(): TextBox {
  const line = start.querySelector<HTMLElement>('[data-weather-line]')!;
  const { conditions, atHome } = ui[lang].live;
  const longest = Object.values(conditions).reduce((a, b) => (b.length > a.length ? b : a));
  const sample = line.cloneNode() as HTMLElement;
  sample.hidden = false;
  sample.textContent = `-10°, ${longest}, ${atHome}`;
  line.replaceWith(sample);

  const { left, top } = start.getBoundingClientRect();
  const range = document.createRange();
  // From the text itself, the elements around it can be wider.
  const ends = (...elements: Element[]) => {
    const rects = elements.flatMap((element) => {
      range.selectNodeContents(element.firstChild!);
      return [...range.getClientRects()];
    });
    return {
      right: Math.max(...rects.map((r) => r.right)) - left,
      bottom: Math.max(...rects.map((r) => r.bottom)) - top,
    };
  };
  const [h1, em, tagline] = ['h1', 'h1 em', '.tagline'].map((selector) => start.querySelector(selector)!);
  const box = {
    ...ends(h1, em, tagline, sample),
    name: { right: ends(h1, em).right, bottom: tagline.getBoundingClientRect().top - top },
    travel: start.offsetHeight,
  };
  sample.replaceWith(line);
  return box;
}

/** Puts the scene behind the page and keeps it in step with the place, the panes, the flavor, the status and the time. */
export function bindLandscape(nav: Navigator, panes: Panes, overlays: Overlays): void {
  const view = document.querySelector<HTMLElement>('#view')!;
  const css = getComputedStyle(root);
  const color = (name: string): string => css.getPropertyValue(`--${name}`).trim();
  let scene: SceneHandle | null = null;
  let labels: Labels | null = null;
  let position = nav.current;
  let moved = -Infinity;
  let locked = false;
  let preview: WallpaperPreview | null = null;

  function show(): void {
    if (!scene || document.visibilityState !== 'visible') return;
    const values = sceneValues(latest(), houses, new Date(), preview, gradeOf(currentFlavor()));
    scene.apply(values);
    labels?.nodes(values.racks);
  }

  function paint(): void {
    scene?.accents({
      teal: color('teal'),
      yellow: color('sun'),
      red: color('red'),
      green: color('green'),
      sky: color('sky'),
      ember: gradeOf(currentFlavor()) ? color('red') : null,
      palette: ['surface1', 'red', 'green', 'sun', 'sky', 'teal', 'subtext1', 'text'].map(color),
    });
  }

  function turn(): void {
    if (panes.projectChosen) scene?.lean({ project: panes.project });
    scene?.lean({ pane: panes.sidefact });
    labels?.select(panes.project);
  }

  /** What a click on the picture does at the current place. */
  function actionAt(x: number, y: number): (() => void) | null {
    const place = PLACES[nav.current];
    if (!scene || root.dataset.scene !== 'on' || (place !== 'projects' && place !== 'setup')) return null;
    const hit = scene.pick(x, y);
    if (hit?.kind === 'project' && place === 'projects') return () => void panes.selectProject(hit.name);
    if (hit?.kind === 'terminal' && place === 'setup') return () => overlays.openTerminal();
    return null;
  }

  bindPicture(view, actionAt);
  panes.onChange(turn);
  nav.onChange((place) => labels?.at(place));
  nav.onScroll((p) => {
    moved = performance.now();
    position = p;
    scene?.position(p);
  });
  overlays.onLock((now) => {
    locked = now;
    scene?.freeze(now);
  });
  subscribe(show);
  window.addEventListener(WALLPAPER_PREVIEW_EVENT, (e) => {
    preview = (e as CustomEvent<WallpaperPreview | null>).detail;
    show();
  });
  window.addEventListener(THEME_EVENT, () => {
    paint();
    show();
  });
  setInterval(show, 60_000);
  document.addEventListener('visibilitychange', show);
  const measure = () => scene?.text(measureText());
  new ResizeObserver(measure).observe(start);
  void document.fonts.ready.then(measure);

  void loadScene(
    {
      projects: houses,
      tools,
      logo: nixLogo.join('\n'),
    },
    () => performance.now() - moved < STILL,
    (ready) => {
      scene = ready;
      scene.freeze(locked);
      paint();
      scene.position(position);
      labels = createLabels({
        view,
        projects: houses.map(({ name }) => name),
        title: ui[lang].projects.choose,
        locale: ui[lang].locale,
        isStill: () => ready.still,
        onPick: (project) => panes.selectProject(project),
        onRoom: ready.room,
      });
      labels.at(nav.current);
      scene.onFrame(labels.follow);
      turn();
      measure();
      show();
    },
    () => {
      labels?.dispose();
      scene = labels = null;
    }
  );
}
