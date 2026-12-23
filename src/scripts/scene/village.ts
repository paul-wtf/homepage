import {
  BufferAttribute,
  CatmullRomCurve3,
  Group,
  Mesh,
  PlaneGeometry,
  Quaternion,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SceneInput } from './index';
import { box, createPile, darkness, height, mix, moveDots, slab, type Kit, type Part, type Triple } from './kit';
import type { SceneValues } from './mapping';
import { ROOM } from './terrain';

type State = SceneValues['houses'][string];

/** Project after project moves in here. */
export const PLOTS: readonly [x: number, z: number, scale: number, turn: number][] = [
  [-5, -9, 1.18, 0.12],
  [8, -11, 1.18, -0.16],
  [-17, -13, 1.02, 0.3],
  [-25, -7, 0.8, 0.45],
  [18, -21, 0.86, -0.35],
  [1, -23, 0.9, 0.05],
  [-13, -27, 0.95, 0.2],
  [20, -10, 0.84, -0.4],
  [-25, -21, 0.84, 0.35],
  [8, -33, 0.8, -0.1],
  [27, -14, 0.8, -0.45],
  [-32, -13, 0.8, 0.5],
];

const UP = new Vector3(0, 1, 0);
const WALLS = ['#8a86a8', '#7f8fae', '#9a8fa4', '#7c86a0'];
const OUTLINE: [x: number, y: number][] = [[-2.7, 0], [2.7, 0], [2.7, 3.5], [3.2, 3.5], [0, 6.4], [-3.2, 3.5], [-2.7, 3.5]];
const DEPTH = 5.6;
const FRONT = 2.33;
const SIDE = 2.73;

/** Shares of the accent color. */
const WINDOW: Record<State, Triple> = { lit: [1, 1, 1], faint: [0.3, 0.28, 0.34], dark: [0.035, 0.055, 0.2] };
const GLOW: Record<State, Triple> = { lit: [1, 1, 1], faint: [0.12, 0.12, 0.12], dark: [0, 0, 0] };

/** Where the cables leave the server room. */
const OUTLETS = { from: -8, to: 10 };
const PULSES = 7;

interface House {
  name: string;
  live: boolean;
  place: Vector3;
  scale: number;
  turn: number;
  /** Its vertices in the shape of all windows. */
  windows: [from: number, to: number];
}

function paint({ attributes: { color } }: BufferGeometry, from: number, to: number, shade: Triple): void {
  for (let i = from; i < to; i++) color.setXYZ(i, ...shade);
  color.needsUpdate = true;
}

/** Light in front of a house: a halo that faces the camera, and a pool that lies on the ground. */
function glowOf({ place, scale, turn }: House): BufferGeometry {
  const halo = new PlaneGeometry(11 * scale, 11 * scale).translate(0, 2.2 * scale, 3 * scale).rotateY(turn);
  halo.translate(place.x, place.y, place.z);
  const pool = new PlaneGeometry(11 * scale, 9 * scale, 8, 6).rotateX(-Math.PI / 2).translate(0, 0, 4.6 * scale).rotateY(turn);
  const { position } = pool.translate(place.x, 0, place.z).attributes;
  for (let i = 0; i < position.count; i++) {
    const z = Math.min(position.getZ(i), -0.05);
    position.setXYZ(i, position.getX(i), height(position.getX(i), z) + 0.14, z);
  }
  const glow = mergeGeometries([halo, pool]);
  return glow.setAttribute('color', new BufferAttribute(new Float32Array(glow.attributes.position.count * 3), 3));
}

const cornersOf = ({ place, scale, turn }: House): Vector3[] =>
  [-DEPTH / 2, DEPTH / 2].flatMap((z) =>
    OUTLINE.map(([x, y]) => new Vector3(x, y, z).applyAxisAngle(UP, turn).multiplyScalar(scale).add(place))
  );

function cableTo({ place: { x, z } }: House, from: number): CatmullRomCurve3 {
  const top = ROOM.y1;
  return new CatmullRomCurve3(
    [
      [from, top - 0.2, 0.5],
      [from, top + 4, 0.5],
      [mix(from, x, 0.6), -11, 0.5],
      [x, -5, 0.5],
      [x, height(x, 0) - 0.3, 0.45],
      [x, height(x, -1.5) + 0.2, -1.5],
      [x, height(x, z + 2) + 0.2, z + 2.6],
    ].map((point) => new Vector3(...point)),
    false,
    'catmullrom',
    0.35
  );
}

/** One house per project, and a cable to the server room for each one that runs there. */
export function buildVillage(k: Kit, { projects }: SceneInput): Part {
  const group = new Group();
  const walls = createPile();
  const roofs = createPile();
  const windows = createPile();
  const gable = slab([[-3.2, 0], [3.2, 0], [0, 2.9]], DEPTH);
  const outline = slab(OUTLINE, DEPTH);

  const houses = projects.slice(0, PLOTS.length).map(({ name, live }, i): House => {
    const [x, z, scale, turn] = PLOTS[i];
    const place = new Vector3(x, height(x, z) - 0.25, z);
    const spin = new Quaternion().setFromAxisAngle(UP, turn);
    for (const { base } of [walls, roofs, windows]) base.compose(place, spin, new Vector3(scale, scale, scale));

    const wall = WALLS[i % WALLS.length];
    walls.put(box(5.4, 4.8, 4.6), wall, [0, 1.2, 0]);
    walls.put(box(0.6, 1.8, 0.6), wall, [1.5, 5.4, -0.8]);
    walls.put(box(1.05, 1.95, 0.1), '#4a3f55', [0, 0.98, FRONT]);
    for (const at of [-1.7, 1.7]) {
      walls.put(box(0.09, 1.1, 0.14), wall, [at, 1.9, FRONT + 0.02]);
      walls.put(box(1.1, 0.09, 0.14), wall, [at, 1.9, FRONT + 0.02]);
    }
    roofs.put(gable, '#fff', [0, 3.5, 0]);

    const first = windows.count;
    for (const at of [-1.7, 1.7]) windows.put(box(1.1, 1.1, 0.1), '#fff', [at, 1.9, FRONT]);
    windows.put(box(0.9, 0.9, 0.1), '#fff', [0, 4.6, 2.83]);
    for (const at of [-SIDE, SIDE]) windows.put(box(0.1, 1, 1.1), '#fff', [at, 1.9, 0.6]);
    return { name, live, place, scale, turn, windows: [first, windows.count] };
  });

  k.add(group, walls.merge(), k.snowy(k.matte('#fff', { vertexColors: true })));
  k.add(group, roofs.merge(), k.snowy(k.matte('#5b4a63')));
  const panes = k.add(group, windows.merge(), k.tint(k.glow('#f9e2af', { vertexColors: true }), 'yellow'));
  const lights = houses.map(glowOf);
  const light = k.tint(k.halo('#f9e2af', 0, { vertexColors: true }), 'yellow');
  const glow = k.add(group, mergeGeometries(lights), light);

  const hits = houses.map(({ name, place, scale, turn }) => {
    const object = new Mesh(outline);
    object.position.copy(place);
    object.rotation.y = turn;
    object.scale.setScalar(scale);
    object.visible = false;
    group.add(object);
    return { object, hit: { kind: 'project' as const, name } };
  });

  const wired = houses.filter(({ live }) => live).sort((a, b) => a.place.x - b.place.x);
  const cables = wired.map((house, i) => cableTo(house, mix(OUTLETS.from, OUTLETS.to, wired.length > 1 ? i / (wired.length - 1) : 0.5)));
  let flow = 0;
  let load = 0;
  const pulseAt = (i: number, at: Vector3) => {
    const cable = Math.floor(i / PULSES);
    cables[cable].getPoint((flow + (i % PULSES) / PULSES + cable * 0.13) % 1, at);
    at.z += 0.35;
  };
  const pulses = k.dots(cables.length * PULSES, pulseAt, '#94e2d5', 2.6, 1);
  k.tint(pulses.material, 'teal');
  if (cables.length) {
    const wires = createPile();
    for (const cable of cables) wires.put(new TubeGeometry(cable, 90, 0.14, 6), '#a6a6a6');
    k.add(group, wires.merge(), k.tint(k.glow('#94e2d5', { vertexColors: true, fog: false }), 'teal'));
    group.add(pulses);
  }

  const labels = houses
    .map((house) => ({
      id: `project:${house.name}`,
      at: house.place.clone().setY(house.place.y + 7.6 * house.scale),
      corners: cornersOf(house),
    }))
    .sort((a, b) => b.at.z - a.at.z);

  return {
    group,
    apply(values) {
      load = values.load;
      const { count } = glow.geometry.attributes.position;
      houses.forEach(({ name, windows: [from, to] }, i) => {
        const state = values.houses[name];
        paint(panes.geometry, from, to, WINDOW[state]);
        paint(glow.geometry, (i * count) / houses.length, ((i + 1) * count) / houses.length, GLOW[state]);
      });
    },
    air(now) {
      light.opacity = 0.42 * darkness(now);
    },
    tick(dt) {
      flow += dt * (0.05 + load * 0.16);
      moveDots(pulses, pulseAt);
    },
    labels,
    hits,
    spots: Object.fromEntries(houses.map(({ name, place }) => [`project:${name}`, place.clone().setY(place.y + 2.6)])),
  };
}
