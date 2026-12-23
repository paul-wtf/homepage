import { PerspectiveCamera, Vector3 } from 'three';
import { NARROW } from '../../data/breakpoint';
import { PLACES, type PlaceId } from '../../data/places';
import type { Box } from './index';
import { clamp, mix, smooth } from './kit';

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

const VIEWS: Record<PlaceId, Stop> = {
  start: stop([6, 25, 98], [6, 33, -40], 0),
  about: stop([-57, 9, 33], [-49, 4.2, -4], 1),
  projects: stop([-10, 14, 51], [-7, 5, -12], 1),
  setup: stop([36, 8, 26], [39.6, 4.7, -5], 1),
  sidefacts: stop([76, 5.5, 25], [67, 3.4, -7], 1),
  homelab: stop([4, -26, 51], [0, -26, 0], 1),
  contact: stop([-16, -73, 66], [-16, -74, 0], 0),
};
const STOPS = PLACES.map((id) => VIEWS[id]);
const PLANT = PLACES.indexOf('about');
export const VILLAGE = PLACES.indexOf('projects');
export const YARD = PLACES.indexOf('sidefacts');
/**
 * Where the camera leans towards a part of the place: how far it turns, how much closer it comes, and `x` where it
 * stands then. Farther to the side the houses in front would hide those behind.
 */
const LEANS = [
  { place: VILLAGE, turn: 0.62, near: 0.16, x: -6 },
  { place: YARD, turn: 0.4, near: 0.12, x: null },
];

type Lean = (typeof LEANS)[number] & {
  subject: Vector3;
  wanted: Vector3 | null;
  /** From 0 to 1. */
  done: number;
};

const FOV = 40;
const SPEED = 4.2;

/** How many times farther away the camera stands so that everything fits on a tall screen. */
const pullFor = (aspect: number, slim: boolean) => clamp(1.45 / aspect, 1, slim ? 1.75 : 1.3);

/** Farther away the houses would be too small to click. */
const MAX_PULL = 5;
/** The shares of the room that the houses take up at most, before the camera leans and then. The rest is for its turn. */
const AT_REST = 0.84;
const LEANING = 0.93;

/** Between both, or in their middle where the first is the larger one. */
const within = (v: number, min: number, max: number) => (min > max ? (min + max) / 2 : clamp(v, min, max));

/** The camera at rest on the start. */
export function firstView(width: number, height: number, slim: boolean): PerspectiveCamera {
  const { eye, look } = STOPS[0];
  const camera = new PerspectiveCamera(FOV, width / height, 0.5, 1200);
  camera.position.copy(eye).sub(look).multiplyScalar(pullFor(camera.aspect, slim)).add(look);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  return camera;
}

/** Unless it `isStill` the camera flies to its goal and sways a little with the pointer. */
export function createRig(isStill: () => boolean) {
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 1200);
  const narrow = matchMedia(NARROW);
  const eye = new Vector3();
  const look = new Vector3();
  const point = new Vector3();
  const leans = LEANS.map((lean): Lean => ({ ...lean, subject: STOPS[lean.place].look.clone(), wanted: null, done: 0 }));
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  let width = 1;
  let height = 1;
  let goal: number | null = null;
  let position = 0;
  let extra = 0;
  /** What has to stay in the room at the village, and the camera's distance there that makes it fit. */
  let held: Vector3[] = [];
  let room: Box | null = null;
  let villagePull = 1;
  const extent: Box = { left: 0, right: 0, top: 0, bottom: 0 };

  /** At `at` on the way from place to place. `most` limits the lean at the village. */
  function stand(at: number, pull: number, most: number, swayed: 0 | 1): void {
    const from = Math.min(STOPS.length - 2, Math.floor(at));
    const t = at - from;
    const a = STOPS[from];
    const b = STOPS[from + 1];
    eye.lerpVectors(a.eye, b.eye, t);
    look.lerpVectors(a.look, b.look, t);
    const acrossTheLand = from >= PLANT && from < YARD;
    if (acrossTheLand) {
      const lift = Math.sin(t * Math.PI) * 5;
      eye.y += lift;
      eye.z += lift * 1.5;
    }
    // The closer it comes, the higher it stands and the less it sways.
    let still = 0;
    for (const lean of leans) {
      const done = lean.place === VILLAGE ? Math.min(lean.done, most) : lean.done;
      look.lerp(lean.subject, done * lean.turn);
      eye.lerp(lean.subject, done * lean.near);
      eye.y += done * lean.near * 3;
      still += done * lean.near * 2.6;
    }

    eye.sub(look);
    extra = eye.length() * (pull - 1);
    eye.multiplyScalar(pull).add(look);
    for (const lean of leans) {
      if (lean.x !== null) eye.x = mix(eye.x, lean.x, Math.min(lean.done, most));
    }
    eye.x += swayed * sway.x * 3 * (1 - still);
    eye.y -= swayed * sway.y * 1.6 * (1 - still);
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }

  /** The part of the picture that the held points take up, without a view offset. */
  function measure(): Box {
    const focus = height / 2 / Math.tan((FOV * Math.PI) / 360);
    extent.left = extent.top = Infinity;
    extent.right = extent.bottom = -Infinity;
    for (const at of held) {
      point.copy(at).applyMatrix4(camera.matrixWorldInverse);
      const x = width / 2 - (focus * point.x) / point.z;
      const y = height / 2 + (focus * point.y) / point.z;
      extent.left = Math.min(extent.left, x);
      extent.right = Math.max(extent.right, x);
      extent.top = Math.min(extent.top, y);
      extent.bottom = Math.max(extent.bottom, y);
    }
    return extent;
  }

  function fits(share: number): boolean {
    if (!room) return true;
    const { left, right, top, bottom } = measure();
    return right - left <= (room.right - room.left) * share && bottom - top <= (room.bottom - room.top) * share;
  }

  /** From 0 to 1, for an `ok` that holds up to some value. */
  function largest(ok: (v: number) => boolean): number {
    if (ok(1)) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 10; i++) {
      const middle = (low + high) / 2;
      if (ok(middle)) low = middle;
      else high = middle;
    }
    return low;
  }

  function fitVillage(): void {
    const least = pullFor(camera.aspect, narrow.matches);
    villagePull = least;
    if (!room || !held.length) return;
    const near = largest((v) => {
      stand(VILLAGE, mix(MAX_PULL, least, v), 0, 0);
      return fits(AT_REST);
    });
    villagePull = mix(MAX_PULL, least, near);
  }

  function aim(): void {
    const slim = narrow.matches;
    const away = Math.abs(position - VILLAGE);
    const pull = mix(pullFor(camera.aspect, slim), villagePull, smooth(1, 0, away));
    const leaning = leans[0].done;
    const share =
      room && leaning
        ? largest((v) => {
            stand(position, pull, leaning * v, 0);
            return fits(LEANING);
          })
        : 1;
    stand(position, pull, leaning * share, 1);

    const from = Math.min(STOPS.length - 2, Math.floor(position));
    const free = mix(STOPS[from].window, STOPS[from + 1].window, position - from);
    let x = slim ? 0 : -free * width * 0.2;
    let y = slim ? free * height * 0.27 : 0;
    const hold = room && held.length ? smooth(0.4, 0, away) : 0;
    if (room && hold) {
      const { left, right, top, bottom } = measure();
      x = mix(x, within(x, right - room.right, left - room.left), hold);
      y = mix(y, within(y, bottom - room.bottom, top - room.top), hold);
    }
    camera.setViewOffset(width, height, x, y, width, height);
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
    /** False when it leads to where the camera goes already. */
    go(place: number): boolean {
      const next = clamp(isStill() ? Math.round(place) : place, 0, STOPS.length - 1);
      if (next === goal) return false;
      if (goal === null) position = next;
      goal = next;
      return true;
    },
    lean(place: number, to: Vector3 | null): void {
      leans.find((lean) => lean.place === place)!.wanted = to;
    },
    /** Both from -0.5 to 0.5. */
    point(x: number, y: number): void {
      pointer.x = x;
      pointer.y = y;
    },
    resize(w: number, h: number): void {
      width = w;
      height = h;
      camera.aspect = w / h;
      fitVillage();
    },
    /** These points stay inside the room at the village. */
    hold(points: Vector3[]): void {
      held = points;
      fitVillage();
    },
    room(box: Box | null): void {
      room = box;
      fitVillage();
    },
    update(dt: number): boolean {
      const speed = isStill() ? 1 : 1 - Math.exp(-dt * SPEED);
      const target = goal ?? 0;
      const share = ({ place, wanted }: Lean) => (wanted ? clamp(1 - Math.abs(position - place) * 2.5) : 0);
      const rest = Math.max(
        Math.abs(target - position),
        Math.abs(pointer.x - sway.x),
        Math.abs(pointer.y - sway.y),
        ...leans.map((lean) =>
          Math.max(Math.abs(share(lean) - lean.done), share(lean) && lean.subject.distanceTo(lean.wanted!))
        )
      );
      const step = rest < 0.0004 ? 1 : speed;
      position += (target - position) * step;
      sway.x += (pointer.x - sway.x) * step;
      sway.y += (pointer.y - sway.y) * step;
      for (const lean of leans) {
        lean.done += (share(lean) - lean.done) * step;
        if (lean.wanted) lean.subject.lerp(lean.wanted, step);
      }
      aim();
      return step < 1;
    },
  };
}
