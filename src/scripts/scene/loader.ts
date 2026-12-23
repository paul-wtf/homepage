import type { SceneHandle, SceneInput } from './index';

const IDLE_TIMEOUT = 3000;
const IDLE_FALLBACK = 300;

const root = document.documentElement;
const show = (state: 'off' | 'loading' | 'on') => void (root.dataset.scene = state);

function whenIdle(run: () => void): void {
  const wait = () =>
    'requestIdleCallback' in window
      ? requestIdleCallback(run, { timeout: IDLE_TIMEOUT })
      : setTimeout(run, IDLE_FALLBACK);
  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait, { once: true });
}

function isWanted(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return false;
  const probe = document.createElement('canvas').getContext('webgl2');
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!probe;
}

/** Fetches and builds the scene behind the page. Where that is not possible the wallpaper stays. */
export function loadScene(input: SceneInput, onReady: (s: SceneHandle) => void, onLost: () => void): void {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-scene-canvas]')!;
  show('off');

  async function load(): Promise<void> {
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
      const { createScene } = await import('./index');
      scene = createScene(canvas, input);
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

  whenIdle(() => void load());
}
