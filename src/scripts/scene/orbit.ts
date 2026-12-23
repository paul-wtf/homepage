import { Vector3 } from 'three';
import { firstView } from './camera';
import { clamp, mix, smooth } from './kit';

/** Where the text on the start ends, in pixels from the upper left corner of the canvas. */
export interface TextBox {
  right: number;
  bottom: number;
  /** The headline alone. `bottom` is where the next line starts. */
  name: { right: number; bottom: number };
  /** How far the text moves up on the way to the next place. */
  travel: number;
}

/** A disc on the start, in pixels of the canvas. */
export interface Body {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

export interface Orbit {
  /** From 0 at sunrise to 1 at sunset. */
  sun(day: number): Body;
  moon: Body;
  /** The place of a disc in the scene. */
  world(body: Body): Vector3;
}

/** From a point to the text once that has moved up by `moved`. */
export function distanceTo(text: TextBox, moved: number, x: number, y: number): number {
  const { name, right, bottom } = text;
  const to = (end: { right: number; bottom: number }, top: number) =>
    Math.hypot(Math.max(0, x - end.right), Math.max(0, top - moved - y, y + moved - end.bottom));
  return Math.min(to(name, 0), to({ right, bottom }, name.bottom));
}

/** The plane of sun and moon in the scene, and the radius of both on it. */
const DISTANCE = -520;
export const RADIUS = 26;

const SUN = { rise: -75, set: 255, low: 34, high: 122 };
const MOON = { x: 82, y: 126 };
/** The top of the mountains on a narrow screen, as a share of its height. */
const RIDGE = 0.43;

interface Room {
  /** For the center of the disc. */
  x: [from: number, to: number];
  y: [from: number, to: number];
  /** Without the horizon in it the sun has to come and go in the open sky. */
  high: boolean;
}

/** Sun and moon keep clear of the text: right of it, or below it, or in the corner beside the name. */
export function createOrbit(width: number, height: number, slim: boolean, text: TextBox): Orbit {
  const view = firstView(width, height, slim);
  const point = new Vector3();
  const project = (x: number, y: number) => {
    point.set(x, y, DISTANCE).project(view);
    return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height };
  };
  const unit = (project(0, 0).y - project(0, 100).y) / 100;
  const r = RADIUS * unit;
  const gap = 8 + 6 * unit;

  function room(): Room | null {
    const top = r + gap / 2;
    const right = width - r;
    if (width - text.right > 4 * r + gap) return { x: [text.right + gap + r, right], y: [top, Infinity], high: false };
    if (height * RIDGE - text.bottom > 1.3 * r + gap) return { x: [r, right], y: [text.bottom + gap + r, Infinity], high: false };
    const corner: Room = { x: [text.name.right + gap + r, right], y: [top, text.name.bottom - gap - r], high: true };
    return corner.x[0] <= corner.x[1] && corner.y[0] <= corner.y[1] ? corner : null;
  }

  function world(body: Body): Vector3 {
    const ray = new Vector3((body.x / width) * 2 - 1, 1 - (body.y / height) * 2, 0.5).unproject(view).sub(view.position);
    return ray.multiplyScalar((DISTANCE - view.position.z) / ray.z).add(view.position);
  }

  const free = room();
  if (!free) {
    const none = { x: 0, y: 0, r, opacity: 0 };
    return { sun: () => none, moon: none, world };
  }
  const { x, y, high } = free;

  const moon = project(MOON.x, MOON.y);
  const rise = Math.max(x[0], Math.min(x[1], project(SUN.rise, 0).x));
  const set = Math.max(x[0], Math.min(x[1], project(SUN.set, 0).x));
  return {
    world,
    sun(day) {
      const up = Math.sin(clamp(day) * Math.PI);
      const natural = project(0, mix(SUN.low, SUN.high, up)).y;
      return {
        x: mix(rise, set, clamp(day)),
        y: high ? mix(y[1], y[0], up) : Math.max(y[0], natural),
        r,
        opacity: day <= 0 || day >= 1 ? 0 : smooth(0, 0.2, up),
      };
    },
    moon: high
      ? { x: (x[0] + x[1]) / 2, y: (y[0] + y[1]) / 2, r, opacity: 1 }
      : { x: clamp(moon.x, x[0], x[1]), y: Math.max(y[0], moon.y), r, opacity: 1 },
  };
}
