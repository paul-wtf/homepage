import { projects } from '../../data/projects';
import { nixLogo, tools } from '../../data/tools';
import { ui } from '../../data/ui';
import { lang } from '../lang';
import type { SceneHandle } from '../scene/index';
import { loadScene } from '../scene/loader';
import { sceneValues } from '../scene/mapping';
import type { TextBox } from '../scene/orbit';
import type { Navigator } from './navigator';

const root = document.documentElement;
const houses = projects.map(({ name, liveUrl }) => ({ name, live: !!liveUrl }));

const start = document.querySelector<HTMLElement>('#start')!;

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

/** Puts the scene behind the page and keeps it in step with the place and the time of day. */
export function bindLandscape(nav: Navigator): void {
  const css = getComputedStyle(root);
  const color = (name: string): string => css.getPropertyValue(`--${name}`).trim();
  let scene: SceneHandle | null = null;
  let position = nav.current;

  function light(): void {
    if (!scene || document.visibilityState !== 'visible') return;
    scene.apply(sceneValues(null, houses, new Date(), null));
  }

  nav.onScroll((p) => {
    position = p;
    scene?.position(p);
  });
  setInterval(light, 60_000);
  document.addEventListener('visibilitychange', light);
  const measure = () => scene?.text(measureText());
  new ResizeObserver(measure).observe(start);
  void document.fonts.ready.then(measure);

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
      measure();
      light();
    },
    () => (scene = null)
  );
}
