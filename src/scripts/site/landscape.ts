import { projects } from '../../data/projects';
import { nixLogo, tools } from '../../data/tools';
import type { SceneHandle } from '../scene/index';
import { loadScene } from '../scene/loader';
import { sceneValues } from '../scene/mapping';
import type { Navigator } from './navigator';

const root = document.documentElement;
const houses = projects.map(({ name, liveUrl }) => ({ name, live: !!liveUrl }));

/** Puts the scene behind the page and keeps it in step with the place and the time of day. */
export function bindLandscape(nav: Navigator): void {
  const css = getComputedStyle(root);
  const color = (name: string): string => css.getPropertyValue(`--${name}`).trim();
  let scene: SceneHandle | null = null;
  let position = nav.current;

  function light(): void {
    if (!scene || document.visibilityState !== 'visible') return;
    const values = sceneValues(null, houses, new Date(), null);
    scene.apply(values);
    root.style.setProperty('--sky-top', values.light.top);
    const horizon = scene.skyLuminance(1);
    root.style.setProperty('--shade', String(Math.min(1, Math.max(0, (horizon - 0.05) / 0.15))));
  }

  nav.onScroll((p) => {
    position = p;
    scene?.position(p);
  });
  setInterval(light, 60_000);
  document.addEventListener('visibilitychange', light);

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
}
