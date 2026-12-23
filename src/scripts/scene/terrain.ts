import {
  BufferAttribute,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MirroredRepeatWrapping,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import type { Pause, SceneInput } from './index';
import { hash, height, mix, noise, smooth, SNOW, type Kit, type Part } from './kit';

const WIDTH = 700;
const COLUMNS = 220;
const DEPTH = 420;
const ROWS = 132;

/** The hole for the server room in the cut. */
export const ROOM = { x0: -17, x1: 17, y0: -36, y1: -21 };

/** The gas reservoir in the cut: the middle of its lens, and the water below the gas. */
export const GAS = { x: -16, half: 68, water: -90 };
export const gasTop = (x: number) =>
  -61 - (Math.abs(x - GAS.x) / 62) ** 2 * 26 + (noise(x * 0.09, 4) - 0.5) * 2;

/** The part of the cut the picture of the ground covers. Beyond it the picture is mirrored. */
const PICTURE = { x: -100, y: -132, width: 200, height: 140 };

const TREES = 640;
/** Trees that frame the places. */
const PLANTED = [[-33, -20, 1.1], [-36, -15, 0.8], [25, -24, 1.2], [47, -16, 1.1], [50, -20, 0.8], [77, -9, 1.3], [80, -5, 0.9], [-72, -14, 1.4], [-76, -8, 1], [-41, -24, 1.3]];

interface Layer {
  top(x: number): number;
  color: string;
  stone: string;
  size: number;
  density: number;
}

const wave = (y: number, swing: number, frequency: number, row: number) => (x: number) =>
  y + (noise(x * frequency, row) - 0.5) * swing;

const LAYERS: Layer[] = [
  { top: () => 8, color: '#2c3f3b', stone: '#3b5650', size: 0.5, density: 0.35 },
  { top: wave(-3, 1.6, 0.1, 1), color: '#413a50', stone: '#574c66', size: 0.7, density: 0.9 },
  { top: wave(-9, 4, 0.05, 2), color: '#35344c', stone: '#494763', size: 1.5, density: 1.1 },
  { top: wave(-18, 5, 0.04, 3), color: '#2b2d44', stone: '#3a3d59', size: 2.2, density: 1 },
  { top: wave(-41, 5, 0.035, 5), color: '#242a40', stone: '#323b56', size: 1.7, density: 1 },
  { top: wave(-52, 5, 0.04, 6), color: '#1d2236', stone: '#29304a', size: 2.6, density: 0.8 },
];

function land(): BufferGeometry {
  const grid = new PlaneGeometry(WIDTH, DEPTH, COLUMNS, ROWS).rotateX(-Math.PI / 2).translate(0, 0, -DEPTH / 2);
  const points = grid.attributes.position;
  for (let i = 0; i < points.count; i++) points.setY(i, height(points.getX(i), points.getZ(i)));
  const faces = grid.toNonIndexed();
  faces.computeVertexNormals();

  const { position, normal } = faces.attributes;
  const colors = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const [grass, moss, rock, snow, color] = ['#2f5a50', '#274247', '#4c5072', SNOW, '#000'].map((c) => new Color(c));
  for (let i = 0; i < position.count; i += 3) {
    const y = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3;
    const jitter = hash(i, 3);
    color.copy(grass).lerp(moss, jitter * 0.8).lerp(rock, smooth(7, 26, y + jitter * 6));
    color.lerp(snow, smooth(44, 54, y + jitter * 8) * smooth(0.35, 0.7, normal.getY(i)));
    for (let corner = 0; corner < 3; corner++) colors.setXYZ(i + corner, color.r, color.g, color.b);
  }
  return faces.setAttribute('color', colors);
}

function plant(k: Kit, group: Group): void {
  const spots = [...PLANTED];
  while (spots.length < TREES + PLANTED.length) {
    const x = (k.random() - 0.5) * 300;
    const z = -5 - k.random() * 170;
    const clearing = z > -36 && x > -74 && x < 80;
    if (clearing || noise(x * 0.03 + 9, z * 0.03) < 0.42 || height(x, z) > 40) continue;
    spots.push([x, z, 0.7 + k.random() * 1.1]);
  }
  const spot = new Object3D();
  const layer = (geometry: BufferGeometry, material: Material) => {
    const trees = new InstancedMesh(geometry, material, spots.length);
    spots.forEach(([x, z, scale], i) => {
      spot.position.set(x, height(x, z) - 0.4, z);
      spot.scale.set(scale, scale * 1.15, scale);
      spot.rotation.y = x;
      spot.updateMatrix();
      trees.setMatrixAt(i, spot.matrix);
    });
    trees.castShadow = true;
    trees.frustumCulled = false;
    group.add(trees);
  };
  // The sides of a tree are steep. The upper part gets more of the snow.
  layer(new ConeGeometry(1.5, 3.4, 6).translate(0, 2.3, 0), k.snowy(k.matte('#2c5752'), 0.1, 0.75));
  layer(new ConeGeometry(1.05, 2.8, 6).translate(0, 4.2, 0), k.snowy(k.matte('#35665e'), 0, 0.45));
}

function drawGround(k: Kit, g: CanvasRenderingContext2D, w: number, h: number): void {
  const scale = w / PICTURE.width;
  const right = PICTURE.x + PICTURE.width;
  const toX = (x: number) => (x - PICTURE.x) * scale;
  const toY = (y: number) => h - (y - PICTURE.y) * scale;
  const surface = (top: (x: number) => number, from = PICTURE.x, to = right) => {
    for (let x = from; x <= to; x++) g.lineTo(toX(x), toY(top(x)));
  };

  LAYERS.forEach(({ top, color, stone, size, density }, i) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    surface(top);
    g.lineTo(w, h);
    g.fill();

    g.fillStyle = stone;
    const upper = top(0);
    const lower = LAYERS[i + 1]?.top(0) ?? PICTURE.y;
    const stones = ((upper - lower) * PICTURE.width * density * 0.09) / size ** 2;
    for (let n = 0; n < stones; n++) {
      const x = PICTURE.x + k.random() * PICTURE.width;
      const y = mix(lower, upper, k.random());
      if (y > top(x) - size) continue;
      g.globalAlpha = 0.15 + k.random() * 0.5;
      const radius = size * (0.35 + k.random() * 0.8);
      const turn = k.random() * 6;
      g.beginPath();
      for (let corner = 0; corner < 6; corner++) {
        const angle = turn + (corner / 6) * 2 * Math.PI;
        const r = radius * (0.7 + k.random() * 0.45);
        g.lineTo(toX(x + Math.cos(angle) * r * 1.5), toY(y + Math.sin(angle) * r * 0.75));
      }
      g.fill();
    }
    g.globalAlpha = 1;
    if (i === 0) return;
    g.strokeStyle = 'rgba(205,214,244,.1)';
    g.lineWidth = scale * 0.14;
    g.beginPath();
    surface(top);
    g.stroke();
  });

  g.save();
  g.beginPath();
  g.moveTo(toX(GAS.x - GAS.half), toY(GAS.water));
  surface((x) => Math.max(GAS.water, gasTop(x)), GAS.x - GAS.half, GAS.x + GAS.half);
  g.lineTo(toX(GAS.x + GAS.half), toY(GAS.water));
  g.clip();
  const gas = g.createRadialGradient(toX(GAS.x), toY(-74), 0, toX(GAS.x), toY(-74), 60 * scale);
  gas.addColorStop(0, '#2f7f79');
  gas.addColorStop(0.5, '#23595e');
  gas.addColorStop(1, '#1f3548');
  g.fillStyle = gas;
  g.fillRect(0, 0, w, h);
  for (let n = 0; n < 5200; n++) {
    const x = GAS.x + (k.random() * 2 - 1) * GAS.half;
    const y = GAS.water + k.random() * 32;
    const radius = (0.12 + k.random() * k.random() * 0.6) * scale;
    g.fillStyle =
      k.random() < 0.62
        ? `rgba(17,24,38,${0.25 + k.random() * 0.4})`
        : `rgba(148,226,213,${0.08 + k.random() * 0.3})`;
    g.beginPath();
    g.ellipse(toX(x), toY(y), radius * 1.25, radius, k.random() * 3, 0, 2 * Math.PI);
    g.fill();
  }
  g.restore();

  const room = [toX(0), toY((ROOM.y0 + ROOM.y1) / 2)] as const;
  const glow = g.createRadialGradient(...room, 12 * scale, ...room, 34 * scale);
  glow.addColorStop(0, 'rgba(148,226,213,.2)');
  glow.addColorStop(1, 'rgba(148,226,213,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
}

function cut(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-WIDTH / 2, PICTURE.y);
  for (let i = 0; i <= COLUMNS; i++) {
    const x = (i / COLUMNS - 0.5) * WIDTH;
    shape.lineTo(x, height(x, 0));
  }
  shape.lineTo(WIDTH / 2, PICTURE.y);
  const room = new Path();
  room.moveTo(ROOM.x0, ROOM.y0).lineTo(ROOM.x1, ROOM.y0).lineTo(ROOM.x1, ROOM.y1).lineTo(ROOM.x0, ROOM.y1).closePath();
  shape.holes.push(room);
  const geometry = new ShapeGeometry(shape);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (position.getX(i) - PICTURE.x) / PICTURE.width, (position.getY(i) - PICTURE.y) / PICTURE.height);
  }
  return geometry;
}

export async function buildTerrain(k: Kit, _: SceneInput, pause: Pause): Promise<Part> {
  const group = new Group();
  k.add(group, land(), k.snowy(new MeshLambertMaterial({ vertexColors: true }))).castShadow = false;
  await pause();
  plant(k, group);
  await pause();
  const picture = k.sheet(k.small ? 2048 : 3200, k.small ? 1434 : 2240, (g, w, h) => drawGround(k, g, w, h));
  picture.wrapS = MirroredRepeatWrapping;
  picture.anisotropy = 8;
  k.add(group, cut(), new MeshBasicMaterial({ map: picture, fog: false }));
  return {
    group,
    air(now) {
      k.snow.value = now.ground;
    },
  };
}
