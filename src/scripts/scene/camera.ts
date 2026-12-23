import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, mix } from './kit';

interface Stop {
  eye: Vector3;
  look: Vector3;
  /** 1 where a window takes the left side, or the lower part of a narrow screen. */
  window: 0 | 1;
}

type Triple = [number, number, number];
const stop = (eye: Triple, look: Triple, window: 0 | 1): Stop => ({
  eye: new Vector3(...eye),
  look: new Vector3(...look),
  window,
});

/** One per place, in their order. */
const STOPS = [
  stop([6, 25, 98], [6, 33, -40], 0),
  stop([-57, 9, 33], [-49, 4.2, -4], 1),
  stop([-10, 14, 51], [-7, 5, -12], 1),
  stop([36, 8, 24], [39.6, 4.7, -5], 1),
  stop([76, 5.5, 25], [67, 3.4, -7], 1),
  stop([4, -26, 48], [0, -26, 0], 1),
  stop([-16, -73, 66], [-16, -74, 0], 0),
];
const VILLAGE = 2;
const FOV = 40;
const SPEED = 4.2;

/** How many times farther away the camera stands so that everything fits on a tall screen. */
const pullFor = (aspect: number, slim: boolean) => clamp(1.45 / aspect, 1, slim ? 1.75 : 1.3);

/** The camera at rest on the start. */
export function firstView(width: number, height: number, slim: boolean): PerspectiveCamera {
  const { eye, look } = STOPS[0];
  const camera = new PerspectiveCamera(FOV, width / height, 0.5, 1200);
  camera.position.copy(eye).sub(look).multiplyScalar(pullFor(camera.aspect, slim)).add(look);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  return camera;
}

/** Without `reduced` motion the camera flies to its goal and sways a little with the pointer. */
export function createRig(reduced: boolean) {
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 1200);
  const narrow = matchMedia('(max-width: 860px)');
  const eye = new Vector3();
  const look = new Vector3();
  const subject = STOPS[VILLAGE].look.clone();
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  let width = 1;
  let height = 1;
  let goal: number | null = null;
  let position = 0;
  let wanted: Vector3 | null = null;
  let lean = 0;
  let extra = 0;

  function aim(): void {
    const from = Math.min(STOPS.length - 2, Math.floor(position));
    const t = position - from;
    const a = STOPS[from];
    const b = STOPS[from + 1];
    eye.lerpVectors(a.eye, b.eye, t);
    look.lerpVectors(a.look, b.look, t);
    const aboveGround = from >= 1 && from <= 3;
    if (aboveGround) {
      const lift = Math.sin(t * Math.PI) * 5;
      eye.y += lift;
      eye.z += lift * 1.5;
    }
    look.lerp(subject, lean * 0.62);
    eye.lerp(subject, lean * 0.27);
    eye.y += lean * 0.8;

    const slim = narrow.matches;
    const pull = pullFor(camera.aspect, slim);
    eye.sub(look);
    extra = eye.length() * (pull - 1);
    eye.multiplyScalar(pull).add(look);
    eye.x += sway.x * 3 * (1 - lean * 0.7);
    eye.y -= sway.y * 1.6 * (1 - lean * 0.7);
    camera.position.copy(eye);
    camera.lookAt(look);
    const free = mix(a.window, b.window, t);
    camera.setViewOffset(width, height, slim ? 0 : -free * width * 0.2, slim ? free * height * 0.27 : 0, width, height);
    camera.updateMatrixWorld();
  }

  return {
    camera,
    get position() {
      return position;
    },
    get slim() {
      return narrow.matches;
    },
    /** How much farther away it stands so that everything fits on a tall screen. */
    get extra() {
      return extra;
    },
    go(place: number): void {
      const next = clamp(reduced ? Math.round(place) : place, 0, STOPS.length - 1);
      if (goal === null) position = next;
      goal = next;
    },
    lean(to: Vector3 | null): void {
      wanted = to;
    },
    /** Both from -0.5 to 0.5. */
    point(x: number, y: number): void {
      if (reduced) return;
      pointer.x = x;
      pointer.y = y;
    },
    resize(w: number, h: number): void {
      width = w;
      height = h;
      camera.aspect = w / h;
    },
    update(dt: number): boolean {
      const speed = reduced ? 1 : 1 - Math.exp(-dt * SPEED);
      const near = wanted ? clamp(1 - Math.abs(position - VILLAGE) * 2.5) : 0;
      const target = goal ?? 0;
      const rest = Math.max(
        Math.abs(target - position),
        Math.abs(near - lean),
        Math.abs(pointer.x - sway.x),
        Math.abs(pointer.y - sway.y),
        wanted && near ? subject.distanceTo(wanted) : 0
      );
      const step = rest < 0.0004 ? 1 : speed;
      position += (target - position) * step;
      lean += (near - lean) * step;
      sway.x += (pointer.x - sway.x) * step;
      sway.y += (pointer.y - sway.y) * step;
      if (wanted) subject.lerp(wanted, step);
      aim();
      return step < 1;
    },
  };
}
