import { BoxGeometry, Color, Group, InstancedMesh, Mesh, Object3D, Vector3, type BufferGeometry } from 'three';
import { PLACES } from '../../data/places';
import { box, createPile, hash, type Anchor, type Kit, type Part } from './kit';
import type { Rack } from './mapping';
import { ROOM } from './terrain';

/** The last place from which the room is not in the picture. */
const ABOVE = PLACES.indexOf('homelab') - 1;

const WIDTH = ROOM.x1 - ROOM.x0;
const HEIGHT = ROOM.y1 - ROOM.y0;
const DEPTH = 13;
const MIDDLE = (ROOM.y0 + ROOM.y1) / 2;
const FLOOR = ROOM.y0 + 0.2;

const RACK = { width: 5.4, height: 11.6, depth: 4, z: -5 };
/** From the middle of one rack to the next, where there is room enough. */
const PITCH = 7.6;
const MARGIN = 1;
const SLOTS = 12;
const LEDS = 3;
const FLICKER_S = 0.08;

/** Shares of the accent color, for a slot in use, an empty one and one nothing is known about. */
const SLOT = { used: '#fff', empty: '#5a5a5a', unknown: '#8c8c8c' };

const LAMPS = [-11, 0, 11].map((x) => new Vector3(x, ROOM.y1 - 1.2, -5));
/** Shows the front of the racks. */
const FILL = new Vector3(0, ROOM.y1 - 3, 9);

export function rackLayout(count: number): { x: number; scale: number }[] {
  const pitch = Math.min(PITCH, (WIDTH - 2 * MARGIN) / count);
  return Array.from({ length: count }, (_, i) => ({ x: (i - (count - 1) / 2) * pitch, scale: pitch / PITCH }));
}

const usedSlots = (share: number | null) => share && Math.ceil(share * SLOTS);

/** No daylight gets down here, so the light of the room is part of its colors. */
function light(geometry: BufferGeometry): BufferGeometry {
  const { position, normal, color } = geometry.attributes;
  const at = new Vector3();
  const face = new Vector3();
  const way = new Vector3();
  const from = (lamp: Vector3, power: number, reach: number) => {
    way.subVectors(lamp, at);
    const distance = way.length();
    return (power * Math.max(0, way.dot(face) / distance)) / (1 + (distance / reach) ** 2);
  };
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i);
    face.fromBufferAttribute(normal, i);
    const sum = LAMPS.reduce((all, lamp) => all + from(lamp, 1.6, 5), 0.3 + from(FILL, 1.1, 14));
    color.setXYZ(i, color.getX(i) * sum * 0.82, color.getY(i) * sum, color.getZ(i) * sum * 0.97);
  }
  return geometry;
}

function shell(): BufferGeometry {
  const pile = createPile();
  // Mirrored, the box shows its inside.
  const inside = new BoxGeometry(WIDTH, HEIGHT, DEPTH, WIDTH, HEIGHT, DEPTH).scale(-1, 1, 1);
  const { normal } = inside.attributes;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  pile.put(inside, '#4a5072', [0, MIDDLE, -DEPTH / 2]);
  return light(pile.merge());
}

export function buildRoom(k: Kit): Part {
  const group = new Group();
  const plain = { fog: false, vertexColors: true };
  const matter = k.glow('#fff', plain);
  k.add(group, shell(), matter);

  const fittings = createPile();
  for (const { x } of LAMPS) fittings.put(box(5.5, 0.18, 0.5), '#d9f5ee', [x, ROOM.y1 - 0.4, -5]);
  for (const y of [ROOM.y0, ROOM.y1]) fittings.put(box(WIDTH + 1, 0.5, 0.6), '#6b7391', [0, y, 0.1]);
  for (const x of [ROOM.x0, ROOM.x1]) fittings.put(box(0.5, HEIGHT, 0.6), '#6b7391', [x, MIDDLE, 0.1]);
  k.add(group, fittings.merge(), matter);

  const slotFace = k.tint(k.glow('#94e2d5', plain), 'teal');
  const alarm = k.tint(k.glow('#f38ba8', { fog: false }), 'red');
  const ledFace = k.tint(k.glow('#a6e3a1', { fog: false }), 'green');
  const on = new Color('#fff');
  const off = new Color('#333');

  const racks = new Object3D();
  group.add(racks);
  let built = '';
  let labels: Anchor[] = [];
  let leds: InstancedMesh | null = null;
  let load = 0;
  let waited = 0;

  function clear(): void {
    for (const child of racks.children) {
      (child as Mesh).geometry.dispose();
      if (child instanceof InstancedMesh) child.dispose();
    }
    racks.clear();
    leds = null;
  }

  function build(nodes: Rack[]): void {
    clear();
    labels = [];
    const bodies = createPile();
    const slots = createPile();
    const alarms = createPile();
    const spots: Vector3[] = [];
    const sizes: number[] = [];

    rackLayout(nodes.length).forEach(({ x, scale }, i) => {
      const { name, share, ready } = nodes[i];
      for (const { base } of [bodies, slots, alarms]) base.makeScale(scale, scale, scale).setPosition(x, FLOOR, 0);
      const front = RACK.z + RACK.depth / 2;
      const used = usedSlots(share);
      bodies.put(box(RACK.width, RACK.height, RACK.depth), '#2b2f47', [0, RACK.height / 2, RACK.z]);
      for (let slot = 0; slot < SLOTS; slot++) {
        const y = 0.75 + slot * 0.92;
        const kind = used === null ? 'unknown' : slot < used ? 'used' : 'empty';
        slots.put(box(4.6, 0.62, 0.2), SLOT[kind], [0, y, front + 0.05]);
        for (let led = 0; led < LEDS; led++) {
          const at: [number, number, number] = [1.3 + led * 0.4, y, front + 0.2];
          if (ready) {
            spots.push(new Vector3(...at).multiplyScalar(scale).add(new Vector3(x, FLOOR, 0)));
            sizes.push(scale);
          } else {
            alarms.put(box(0.2, 0.2, 0.1), '#fff', at);
          }
        }
      }
      if (!ready) alarms.put(box(RACK.width, 0.3, 0.3), '#fff', [0, RACK.height + 0.15, front - 0.1]);
      if (name) labels.push({ id: `node:${name}`, at: new Vector3(x, FLOOR + (RACK.height + 0.9) * scale, front * scale) });
    });
    if (!nodes.length) return;

    k.add(racks, light(bodies.merge()), matter);
    k.add(racks, slots.merge(), slotFace);
    if (alarms.count) k.add(racks, alarms.merge(), alarm);
    if (!spots.length) return;
    leds = new InstancedMesh(box(0.2, 0.2, 0.1), ledFace, spots.length);
    const spot = new Object3D();
    spots.forEach((at, i) => {
      spot.position.copy(at);
      spot.scale.setScalar(sizes[i]);
      spot.updateMatrix();
      leds!.setMatrixAt(i, spot.matrix);
      leds!.setColorAt(i, hash(i, 5) < 0.6 ? on : off);
    });
    racks.add(leds);
  }

  function flicker(): void {
    if (!leds?.instanceColor) return;
    for (let n = 0; n < 5; n++) {
      leds.setColorAt(Math.floor(Math.random() * leds.count), Math.random() < 0.35 + load ? on : off);
    }
    leds.instanceColor.needsUpdate = true;
  }

  return {
    group,
    apply(values) {
      load = values.load;
      const wanted = JSON.stringify(values.racks.map(({ share, ...rack }) => ({ ...rack, used: usedSlots(share) })));
      if (wanted === built) return;
      built = wanted;
      build(values.racks);
    },
    tick(dt, position) {
      waited += dt;
      if (waited < FLICKER_S || position < ABOVE) return;
      waited = 0;
      flicker();
    },
    get labels() {
      return labels;
    },
  };
}
