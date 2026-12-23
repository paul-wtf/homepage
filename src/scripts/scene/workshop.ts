import { CylinderGeometry, Group, Mesh, Object3D, PlaneGeometry, PointLight, TorusGeometry, Vector3 } from 'three';
import type { Accents, SceneInput } from './index';
import { box, createPile, darkness, hash, height, tube, type Kit, type Part } from './kit';

const X = 40;
const Z = -5.5;
const FLOOR = height(X, -5) + 0.1;
/** Nothing falls under its roof, nor in front of it, where it would seem to be inside. */
export const WORKSHOP = { x: [X - 9.6, X + 9.6], z: [Z - 6.2, Infinity], top: FLOOR + 8.7 };
const TEXT = '#cdd6f4';

function drawTools(g: CanvasRenderingContext2D, { teal, palette }: Accents, { logo, tools }: SceneInput): void {
  g.font = '700 25px "JetBrains Mono Variable", monospace';
  g.fillStyle = teal;
  logo.split('\n').forEach((line, i) => g.fillText(line, 40, 80 + i * 32));
  tools.forEach(({ label, value }, i) => {
    g.fillStyle = teal;
    g.fillText(label.toLowerCase(), 380, 56 + i * 34);
    g.fillStyle = TEXT;
    g.fillText(value, 580, 56 + i * 34);
  });
  palette.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(380 + i * 44, 330, 36, 30);
  });
}

function drawBars(g: CanvasRenderingContext2D, { teal, sky }: Accents): void {
  for (let i = 0; i < 16; i++) {
    const bar = 40 + hash(i, 8) * 210;
    g.fillStyle = i % 5 ? teal : sky;
    g.fillRect(28 + i * 29, 310 - bar, 20, bar);
  }
}

function drawCode(g: CanvasRenderingContext2D, { teal, yellow }: Accents): void {
  const inks = [teal, TEXT, yellow, '#6c7086', '#89b4fa'];
  for (let row = 0; row < 12; row++) {
    let x = 26 + (row % 4) * 24;
    for (let word = 0; word < 3; word++) {
      const length = 30 + hash(row, word) * 95;
      g.fillStyle = inks[Math.floor(hash(word, row) * inks.length)];
      g.fillRect(x, 24 + row * 25, length, 11);
      x += length + 14;
    }
  }
}

export function buildWorkshop(k: Kit, input: SceneInput): Part {
  const group = new Group();
  const floor = FLOOR;
  const dark = '#2a2c40';

  const solid = createPile();
  solid.base.makeTranslation(X, floor, Z);
  solid.put(box(16, 2.6, 9), '#5f4e63', [0, -1, 0]);
  solid.put(box(16, 7.4, 0.4), '#7a6478', [0, 3.9, -4.3]);
  for (const x of [-7.8, 7.8]) solid.put(box(0.4, 7.4, 9), '#7a6478', [x, 3.9, 0]);
  solid.put(box(11.4, 0.3, 3), '#a5859a', [-0.6, 2.7, -2.3]);
  for (const x of [-6, 4.8]) solid.put(box(0.3, 2.5, 2.6), dark, [x, 1.4, -2.3]);
  solid.put(box(2.8, 0.16, 0.9), dark, [-0.9, 2.95, -1.5]);
  solid.put(box(0.45, 0.16, 0.65), TEXT, [1.2, 2.95, -1.5]);
  solid.put(box(1.5, 3.2, 3), dark, [6, 1.9, -2.2]);
  solid.put(new CylinderGeometry(0.9, 0.9, 0.3, 14), dark, [-0.6, 1.8, 1.4]);
  solid.put(box(1.7, 2, 0.3), dark, [-0.6, 3, 2.2]);
  solid.put(tube(0.12, 1.5, 8), dark, [-0.6, 1, 1.4]);
  solid.put(tube(0.8, 0.12, 5), dark, [-0.6, 0.36, 1.4]);

  const rings = createPile();
  rings.base.copy(solid.base);
  for (const y of [1.1, 2, 2.9]) rings.put(new TorusGeometry(0.36, 0.07, 6, 18), '#fff', [6, y, -0.66]);
  k.add(group, rings.merge(), k.tint(k.glow('#94e2d5', { vertexColors: true }), 'teal'));

  const face = (width: number, height: number, draw: (g: CanvasRenderingContext2D, colors: Accents) => void) =>
    k.glow('#fff', {
      map: k.screen(width, height, (g, colors) => {
        g.fillStyle = '#1e1e2e';
        g.fillRect(0, 0, width, height);
        draw(g, colors);
      }),
    });
  const monitor = new Object3D();
  for (const [width, height, x, y, z, turn, material] of [
    [5.2, 2.25, -0.6, 4.7, -2.9, 0, face(900, 390, (g, colors) => drawTools(g, colors, input))],
    [2.7, 1.8, -4.8, 4.5, -2.5, 0.45, face(512, 340, drawBars)],
    [2.7, 1.8, 3.6, 4.5, -2.5, -0.45, face(512, 340, drawCode)],
  ] as const) {
    monitor.position.set(X + x, floor + y, Z + z);
    monitor.rotation.y = turn;
    monitor.updateMatrix();
    solid.base.copy(monitor.matrix);
    solid.put(box(width + 0.25, height + 0.25, 0.2), dark);
    solid.put(box(0.3, 1, 0.2), dark, [0, -height / 2 - 0.4, -0.1]);
    k.add(group, new PlaneGeometry(width, height).translate(0, 0, 0.12).applyMatrix4(monitor.matrix), material);
  }
  k.add(group, solid.merge(), k.matte('#fff', { vertexColors: true }));
  k.add(group, box(17.6, 0.5, 10.6), k.snowy(k.matte('#5b4a63')), X, floor + 8, Z).rotation.x = 0.1;

  const lamp = new PointLight('#ffd9a0', 110, 24);
  lamp.position.set(X + 1, floor + 6.7, Z + 1.5);
  group.add(lamp);
  const warmth = k.shine(group, '#ffd9a0', 24, 0, X, floor + 5, Z + 3);
  const shimmer = k.shine(group, '#94e2d5', 11, 0, X - 0.6, floor + 4.6, Z - 1.6);
  k.tint(shimmer.material, 'teal');

  const target = new Mesh(box(11.6, 2.9, 1.6));
  target.position.set(X - 0.6, floor + 4.6, Z - 2.4);
  target.visible = false;
  group.add(target);

  return {
    group,
    air(now) {
      const dark = darkness(now);
      warmth.material.opacity = 0.05 + 0.11 * dark;
      shimmer.material.opacity = 0.06 + 0.1 * dark;
    },
    hits: [{ object: target, hit: { kind: 'terminal' } }],
    spots: { terminal: new Vector3(X - 0.6, floor + 4.7, Z - 2.8) },
  };
}
