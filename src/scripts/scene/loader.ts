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

function savesData(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return !!connection?.saveData;
}

/** Chromium gives a context to its own software renderer even where that is a major performance caveat. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|microsoft basic render|apple software renderer/i;

function rendererOf(options?: WebGLContextAttributes): string | null {
  const probe = document.createElement('canvas').getContext('webgl2', options);
  if (!probe) return null;
  let name = String(probe.getParameter(probe.RENDERER));
  // Chromium and Safari hide the name behind the extension, and Firefox warns about it.
  const names = name === 'WebKit WebGL' && probe.getExtension('WEBGL_debug_renderer_info');
  if (names) name = String(probe.getParameter(names.UNMASKED_RENDERER_WEBGL));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/**
 * Fetches and builds the scene behind the page, in steps, and none of them while the page `isMoving`. Where that is
 * not possible the wallpaper stays, and where the CPU has to draw the scene it is a still picture.
 */
export async function loadScene(
  input: Omit<SceneInput, 'still'>,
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
  if (savesData()) return;
  const fast = rendererOf({ failIfMajorPerformanceCaveat: true });
  if (fast === null && rendererOf() === null) return;
  const still = fast === null || SOFTWARE.test(fast);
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
    scene = await createScene(canvas, { ...input, still }, pause);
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
