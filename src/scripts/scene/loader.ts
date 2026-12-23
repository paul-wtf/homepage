import type { SceneHandle, SceneInput } from './index';

const IDLE_TIMEOUT = 3000;
const IDLE_FALLBACK = 300;
const PAUSE_FALLBACK = 16;
const FONT_TIMEOUT = 1500;

const root = document.documentElement;
const show = (state: 'off' | 'loading' | 'on') => void (root.dataset.scene = state);

const idle = (fallback: number) =>
  new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT });
    else setTimeout(resolve, fallback);
  });

const loaded = () =>
  new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', () => resolve(), { once: true });
  });

const fontForScreens = () =>
  Promise.race([
    document.fonts.load('700 25px "JetBrains Mono Variable"').catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT)),
  ]);

function isWanted(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return false;
  const probe = document.createElement('canvas').getContext('webgl2');
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!probe;
}

/**
 * Fetches and builds the scene behind the page, in steps, and none of them while the page `isMoving`. Where that is
 * not possible the wallpaper stays.
 */
export async function loadScene(
  input: SceneInput,
  isMoving: () => boolean,
  onReady: (s: SceneHandle) => void,
  onLost: () => void
): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
  show('off');

  async function pause(): Promise<void> {
    do await idle(PAUSE_FALLBACK);
    while (isMoving());
  }

  await loaded();
  await idle(IDLE_FALLBACK);
  if (!isWanted()) return;
  show('loading');
  let scene: SceneHandle | null = null;
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      show('off');
      scene?.dispose();
      onLost();
    },
    { once: true }
  );
  try {
    // A canvas does not wait for the font of the text on it.
    const [{ createScene }] = await Promise.all([import('./index'), fontForScreens()]);
    scene = await createScene(canvas, input, pause);
    scene.onFrame(() => {
      if (root.dataset.scene === 'loading') show('on');
    });
    onReady(scene);
  } catch (error) {
    console.warn('3D scene unavailable:', error);
    show('off');
    scene?.dispose();
  }
}
