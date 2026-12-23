import { CapsuleGeometry, Group, TorusGeometry, type Vector3 } from 'three';
import { box, createPile, darkness, height, mix, moveDots, tube, type Kit, type Part } from './kit';

const X = -48;
const Z = -4;
/** The wellhead stands at the front edge, right above the pipe. */
const HEAD = 2.8;
const PIPE_END = -76;
const BUBBLES = 16;
const UPRIGHT = Math.PI / 2;

/** An invented gas storage plant, and its pipe down to the reservoir. */
export function buildPlant(k: Kit): Part {
  const group = new Group();
  const ground = height(X, Z);
  const steel = '#a9b4cf';
  const grey = '#6b7391';

  const solid = createPile();
  solid.base.makeTranslation(X, ground, Z);
  solid.put(box(19, 2.5, 10), '#4b5068', [0, -1, -1.2]);
  solid.put(tube(0.42, 5), steel, [0, 2.6, HEAD]);
  for (const y of [1.1, 2.3, 3.5]) solid.put(tube(0.75, 0.35), '#5fb8ac', [0, y, HEAD]);
  solid.put(tube(0.26, 3.4), steel, [0, 2.9, HEAD], [0, 0, UPRIGHT]);
  for (const x of [-1.7, 1.7]) solid.put(new TorusGeometry(0.55, 0.12, 6, 14), '#f38ba8', [x, 2.9, HEAD], [0, UPRIGHT, 0]);
  solid.put(tube(0.2, 7), steel, [3.6, 1.1, HEAD], [0, 0, UPRIGHT]);
  for (const [z, y, color] of [[-0.2, 1.9, '#c3cbe2'], [-3.2, 1.95, steel]] as const) {
    solid.put(new CapsuleGeometry(1.15, 4.4, 5, 14), color, [-6, y, z], [0, 0, UPRIGHT]);
    for (const x of [-7.7, -4.3]) solid.put(box(0.4, 1.3, 1.6), grey, [x, 0.7, z]);
  }
  solid.put(box(4.6, 3, 3.6), '#7d86a6', [6.6, 1.7, -2.4]);
  solid.put(box(5, 0.35, 4), grey, [6.6, 3.35, -2.4]);
  solid.put(tube(0.1, 11), grey, [1.8, 5.6, -4.4]);
  k.add(group, solid.merge(), k.matte('#fff', { vertexColors: true }));

  const windows = createPile();
  windows.base.copy(solid.base);
  for (const x of [5.8, 7.5]) windows.put(box(1.1, 0.8, 0.1), '#fff', [x, 2, -0.58]);
  k.add(group, windows.merge(), k.tint(k.glow('#f9e2af', { vertexColors: true }), 'yellow'));

  const pipes = createPile();
  pipes.put(tube(0.85, 26, 12), '#5b6385', [X, ground - 12.6, 0]);
  pipes.put(tube(0.5, ground - PIPE_END, 12), '#8792b5', [X, (ground + PIPE_END) / 2, 0.3]);
  k.add(group, pipes.merge(), k.glow('#fff', { vertexColors: true, fog: false }));

  // So far in front that the ground does not cut through it.
  const lamp = k.shine(group, '#bfe9ff', 24, 0, X + 0.5, ground + 4, Z + 11);
  const beacon = k.shine(group, '#f38ba8', 3.4, 1, X + 1.8, ground + 11.3, Z - 4.4);
  k.tint(beacon.material, 'red');

  let time = 0;
  const bubbles = k.dots(BUBBLES, rise, '#94e2d5', 3, 1);
  k.tint(bubbles.material, 'teal');
  group.add(bubbles);

  function rise(i: number, at: Vector3): void {
    at.set(X, mix(PIPE_END, ground, (time * 0.035 + i / BUBBLES) % 1), 1.1);
  }

  return {
    group,
    apply({ light }) {
      lamp.material.opacity = 0.16 * darkness(light);
    },
    tick(dt) {
      time += dt;
      moveDots(bubbles, rise);
      beacon.material.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(time * 2)) ** 6;
    },
  };
}
