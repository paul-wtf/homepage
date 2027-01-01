import { Raycaster, Scene, Texture, Vector2, Vector3, WebGLRenderer, type Material, type Object3D, type WebGLInfo } from 'three';
import { createAir } from './air';
import { createRig, VILLAGE, YARD } from './camera';
import { installGrade } from './grade';
import { createKit, type Anchor, type Kit, type Part, type Spot } from './kit';
import type { SceneValues } from './mapping';
import type { TextBox } from './orbit';
import { createCap, FULL_PACE, nextPace, withoutTrial } from './pace';
import { buildPlant } from './plant';
import { buildReservoir } from './reservoir';
import { buildRoom } from './room';
import { buildSky } from './sky';
import { buildTerrain } from './terrain';
import { buildVillage } from './village';
import { buildWeather } from './weather';
import { buildWorkshop } from './workshop';
import { buildYard } from './yard';

export interface SceneInput {
  projects: { name: string; live: boolean }[];
  tools: { label: string; value: string }[];
  logo: string;
  /** The picture stands still, as under reduced motion: a frame is drawn only after a change, and the camera cuts. */
  still: boolean;
}

/** In pixels from the upper left corner of the canvas. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Label {
  /** `project:<name>` or `node:<name>` */
  id: string;
  /** Pixels from the upper left corner of the canvas. Can be outside of it. */
  x: number;
  y: number;
  /** False behind the camera, where the pixels mean nothing. */
  ahead: boolean;
  /** Around what it names, if labels should keep off it. */
  box: Box | null;
}

/** `position` is that of the camera. The labels are the same objects in every frame, with new numbers in them. */
type FrameListener = (labels: Label[], position: number) => void;

export type Hit = { kind: 'project'; name: string } | { kind: 'terminal' } | null;
export type Accents = Record<'teal' | 'yellow' | 'red' | 'green' | 'sky', string> & {
  /** For flames and rear lights, null keeps their own colors. */
  ember: string | null;
  /** The colors on the monitor in the workshop. */
  palette: string[];
};

export interface SceneHandle {
  position(p: number): void;
  lean(target: { project: string } | { pane: string } | null): void;
  /** Also follows the setting for reduced motion. */
  readonly still: boolean;
  /** Light and weather blend over, except before the first frame, after a rest and in a still picture. */
  apply(v: SceneValues): void;
  accents(colors: Accents): void;
  /** From pixels on the canvas. */
  pick(x: number, y: number): Hit;
  onFrame(cb: FrameListener): void;
  /** The part of the picture in which all houses should stand at their place. */
  room(box: Box | null): void;
  /** Where the text on the start stands. Sun and moon keep clear of it, and the sky behind it gets darker. */
  text(box: TextBox): void;
  /** While it is frozen a frame is drawn only for a new size. */
  freeze(on: boolean): void;
  dispose(): void;
}

declare global {
  interface Window {
    /** Only with `?debug` in the address. */
    __scene?: {
      readonly position: number;
      readonly ratio: number;
      readonly text: TextBox | null;
      readonly labels: readonly Label[];
      /** The last ones applied. */
      readonly values: SceneValues | null;
      info: WebGLInfo;
      /** In pixels on the canvas. */
      spot(id: Spot): { x: number; y: number } | null;
    };
  }
}

export type Pause = () => Promise<void>;

/** The subjects of the places. The order decides which random numbers they get. */
const SUBJECTS: ((k: Kit, input: SceneInput, pause: Pause) => Part | Promise<Part>)[] = [
  buildTerrain,
  buildPlant,
  buildVillage,
  buildWorkshop,
  buildYard,
  buildRoom,
  buildReservoir,
];

const MAX_RATIO = 1.75;
const MIN_RATIO = 0.75;
/** Enough that a single long frame does not count. */
const SAMPLES = 50;
const MAX_STEP = 0.05;
/** How fast light and weather change: most of it within three seconds. */
const CHANGE = 1;
/** Without a scroll step for so long the page rests. */
const REST_MS = 120;

function free(root: Object3D): void {
  root.traverse((object) => {
    const { geometry, material } = object as Object3D & { geometry?: { dispose(): void }; material?: Material | Material[] };
    geometry?.dispose();
    for (const m of [material ?? []].flat()) {
      for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
      m.dispose();
    }
    (object as { dispose?(): void }).dispose?.();
  });
}

export async function createScene(canvas: HTMLCanvasElement, input: SceneInput, idle: Pause): Promise<SceneHandle> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const scene = new Scene();
  const events = new AbortController();
  const listeners: FrameListener[] = [];
  const ray = new Raycaster();
  const spot = new Vector3();
  const point = { x: 0, y: 0, ahead: false };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  // Set by the event alone: Chromium drops the event when `matches` is read between the change and it.
  let reduced = motion.matches;
  motion.addEventListener('change', ({ matches }) => void (reduced = matches), { signal: events.signal });
  const isStill = () => input.still || reduced;
  const rig = createRig(isStill);
  const parts: Part[] = [];
  const gaps: number[] = [];
  const air = createAir();
  let values: SceneValues | null = null;
  let kit: Kit | null = null;
  let width = 0;
  let height = 0;
  let pace = FULL_PACE;
  let text: TextBox | null = null;
  /** The position of the page. The camera comes after it, or jumps from place to place. */
  let scrolled = 0;
  /** The position of the page in the last frame. */
  let drawnAt = 0;
  let resting = 0;
  let raf = 0;
  /** The time of the frame before, 0 after a rest. */
  let last = 0;
  let disposed = false;
  let warm = false;
  let frozen = false;
  /** Something has changed or the camera moves, so the next frame of the screen is drawn in any case. */
  let wanted = false;
  const isDue = createCap();
  let resizes: ResizeObserver | null = null;

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    rest();
    events.abort();
    resizes?.disconnect();
    free(scene);
    kit?.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    delete window.__scene;
  }

  async function pause(): Promise<void> {
    await idle();
    if (renderer.getContext().isContextLost()) throw new Error('context lost');
  }

  async function build() {
    installGrade(renderer);
    await pause();
    const k = (kit = createKit(Math.min(innerWidth, innerHeight) < 600));
    const sky = buildSky(k);
    const subjects: Part[] = [];
    for (const subject of SUBJECTS) {
      await pause();
      subjects.push(await subject(k, input, pause));
    }
    await pause();
    subjects.push(buildWeather(k, sky.tones));
    // Drawn before the shade of the sky, which has to cover their light behind the text too.
    for (const { group } of subjects) group.renderOrder = -1;
    parts.push(sky, ...subjects);
    scene.add(...parts.map(({ group }) => group));
    scene.fog = sky.fog;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    await pause();
    return { k, sky };
  }

  let built: Awaited<ReturnType<typeof build>>;
  try {
    built = await build();
  } catch (error) {
    dispose();
    throw error;
  }
  const { k, sky } = built;

  function onScreen<T extends Pick<Label, 'x' | 'y' | 'ahead'>>(at: Vector3, to: T): T {
    spot.copy(at).project(rig.camera);
    to.x = (spot.x * 0.5 + 0.5) * width;
    to.y = (0.5 - spot.y * 0.5) * height;
    to.ahead = spot.z < 1;
    return to;
  }

  let anchors: Anchor[] = [];
  let labels: Label[] = [];

  function collectLabels(): void {
    anchors = parts.flatMap((part) => part.labels ?? []);
    labels = anchors.map(({ id, corners }) => ({
      id,
      x: 0,
      y: 0,
      ahead: false,
      box: corners ? { left: 0, right: 0, top: 0, bottom: 0 } : null,
    }));
  }
  collectLabels();
  rig.hold(anchors.flatMap(({ corners }) => corners ?? []));

  function follow(): void {
    for (let i = 0; i < anchors.length; i++) {
      const { at, corners } = anchors[i];
      const label = labels[i];
      onScreen(at, label);
      if (!corners || !label.box) continue;
      const { box } = label;
      box.left = box.top = Infinity;
      box.right = box.bottom = -Infinity;
      for (const corner of corners) {
        onScreen(corner, point);
        box.left = Math.min(box.left, point.x);
        box.right = Math.max(box.right, point.x);
        box.top = Math.min(box.top, point.y);
        box.bottom = Math.max(box.bottom, point.y);
      }
    }
  }

  const find = (id: Spot) => parts.find((part) => part.spots?.[id])?.spots?.[id] ?? null;

  function change(share: number): void {
    if (!air.step(share)) return;
    renderer.toneMappingExposure = air.now.grade;
    for (const part of parts) part.air?.(air.now);
    if (sky.turned()) renderer.shadowMap.needsUpdate = true;
  }

  function draw(): void {
    sky.haze(rig.extra);
    sky.scroll(scrolled, rig.camera);
    drawnAt = scrolled;
    renderer.render(scene, rig.camera);
    follow();
    for (const cb of listeners) cb(labels, rig.position);
  }

  /**
   * Draws everything in the view once on a single pixel, also what is still invisible, such as the rain. Otherwise the
   * first rain would stop the picture for a moment: a graphics driver finishes a shader when something is drawn with it,
   * not in `compile`.
   */
  async function warmUp(): Promise<void> {
    await idle();
    if (disposed) return;
    await renderer.compileAsync(scene, rig.camera);
    // A layer for each part, and all of them for the lights, on which the shaders depend.
    for (const [i, { group }] of parts.entries()) {
      group.traverse((object) => ('isLight' in object ? object.layers.enableAll() : object.layers.enable(i + 1)));
    }
    for (const i of parts.keys()) {
      await idle();
      if (disposed) return;
      const hidden: Object3D[] = [];
      scene.traverse((object) => void (object.visible || hidden.push(object)));
      for (const object of hidden) object.visible = true;
      rig.camera.layers.set(i + 1);
      renderer.shadowMap.needsUpdate = true;
      renderer.setViewport(0, 0, 1, 1);
      renderer.render(scene, rig.camera);
      renderer.setViewport(0, 0, width, height);
      rig.camera.layers.set(0);
      for (const object of hidden) object.visible = false;
    }
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await idle();
    while (!disposed && done && gl.getSyncParameter(done, gl.SYNC_STATUS) === gl.UNSIGNALED);
    if (disposed) return;
    gl.deleteSync(done);
    renderer.shadowMap.needsUpdate = true;
    warm = true;
    request();
  }

  function request(): void {
    wanted = true;
    goOn();
  }

  function goOn(): void {
    if (raf || disposed || !warm || frozen || document.visibilityState !== 'visible') return;
    raf = requestAnimationFrame(frame);
  }

  function rest(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  /** The page goes back to the wallpaper, as after a lost context. */
  function stop(error: unknown): void {
    console.warn('3D scene stopped:', error);
    renderer.forceContextLoss();
  }

  function attempt(run: () => void): void {
    try {
      run();
    } catch (error) {
      stop(error);
    }
  }

  function frame(now: number): void {
    raf = 0;
    if (!isDue(now, wanted)) return goOn();
    wanted = false;
    const gap = last ? now - last : 0;
    last = now;
    const dt = Math.min(MAX_STEP, gap / 1000);
    const alive = !isStill();
    attempt(() => {
      if (gap && alive) measure(gap);
      change(gap && alive ? 1 - Math.exp(-dt * CHANGE) : 1);
      const moving = rig.update(dt);
      if (alive) for (const part of parts) part.tick?.(dt, rig.position);
      draw();
      if (moving) request();
      else if (alive) goOn();
      else if (!raf) last = 0;
    });
  }

  const fullRatio = () => Math.min(devicePixelRatio, MAX_RATIO);

  function measure(gap: number): void {
    gaps.push(gap);
    if (gaps.length < SAMPLES) return;
    const { quality } = pace;
    pace = nextPace(pace, gaps, MIN_RATIO / fullRatio());
    gaps.length = 0;
    if (pace.quality !== quality) sharpen();
  }

  function sharpen(): void {
    renderer.setPixelRatio(Math.max(MIN_RATIO, fullRatio() * (isStill() ? 1 : pace.quality)));
  }

  function resize(): void {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    sharpen();
    renderer.setSize(width, height, false);
    rig.resize(width, height);
    arrange();
  }

  function arrange(): void {
    if (text && width && height) sky.arrange(width, height, rig.slim, text);
  }

  /** A new size empties the canvas, so the picture has to come before the browser paints. */
  function refit(): void {
    attempt(() => {
      gaps.length = 0;
      pace = withoutTrial(pace);
      resize();
      if (!warm || document.visibilityState !== 'visible') return;
      change(isStill() ? 1 : 0);
      rig.update(0);
      draw();
    });
  }

  const { signal } = events;

  /** The size in CSS pixels can stay the same on another screen. */
  function watchRatio(): void {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        refit();
        watchRatio();
      },
      { once: true, signal }
    );
  }

  resize();
  watchRatio();
  resizes = new ResizeObserver(() => {
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) refit();
  });
  resizes.observe(canvas);

  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? request() : rest()), { signal });
  window.addEventListener(
    'pointermove',
    (e) => {
      // A label would run away from the pointer.
      if (isStill() || e.pointerType !== 'mouse' || (e.target as Element).closest?.('button')) return;
      rig.point(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
      request();
    },
    { signal, passive: true }
  );
  motion.addEventListener(
    'change',
    () => {
      if (input.still) return;
      rig.point(0, 0);
      rig.go(scrolled);
      // Long enough for a lightning to end, which would stay in the still picture.
      if (reduced) for (const part of parts) part.tick?.(2, rig.position);
      refit();
      request();
    },
    { signal }
  );

  if (new URLSearchParams(location.search).has('debug')) {
    window.__scene = {
      get position() {
        return rig.position;
      },
      get ratio() {
        return renderer.getPixelRatio();
      },
      get text() {
        return text;
      },
      get labels() {
        return labels;
      },
      get values() {
        return values;
      },
      info: renderer.info,
      spot(id) {
        const at = find(id);
        return at && onScreen(at, { x: 0, y: 0, ahead: false });
      },
    };
  }

  return {
    position(p) {
      scrolled = p;
      clearTimeout(resting);
      if (rig.go(p) || !isStill()) request();
      // The shade behind the text on the start. A frame per scroll step would make the page stutter without a GPU.
      else if (Math.min(p, drawnAt) < 1) resting = window.setTimeout(request, REST_MS);
    },
    lean(target) {
      if (!target || 'project' in target) rig.lean(VILLAGE, target && find(`project:${target.project}`));
      if (!target || 'pane' in target) rig.lean(YARD, target && find(`pane:${target.pane}`));
      request();
    },
    apply(v) {
      const first = !values;
      values = v;
      air.aim(v);
      for (const part of parts) part.apply?.(v);
      if (first) warmUp().catch(stop);
      collectLabels();
      renderer.shadowMap.needsUpdate = true;
      request();
    },
    accents(colors) {
      k.paint(colors);
      request();
    },
    pick(x, y) {
      const targets = parts.flatMap((part) => part.hits ?? []);
      ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), rig.camera);
      const [first] = ray.intersectObjects(targets.map((target) => target.object));
      return targets.find(({ object }) => object === first?.object)?.hit ?? null;
    },
    get still() {
      return isStill();
    },
    onFrame: (cb) => void listeners.push(cb),
    room(box) {
      rig.room(box);
      request();
    },
    text(box) {
      text = box;
      arrange();
      request();
    },
    freeze(on) {
      frozen = on;
      if (on) rest();
      else request();
    },
    dispose,
  };
}
