import {
  AdditiveBlending,
  ConeGeometry,
  DoubleSide,
  Group,
  Matrix4,
  MeshPhongMaterial,
  PointLight,
  Quaternion,
  ShaderChunk,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLACES } from '../../data/places';
import { box, createPile, darkness, height, mix, moveDots, noise, slab, tube, type Kit, type Part, type Triple, type Zone } from './kit';

/** The first place from which the yard is not in the picture. */
const BELOW = PLACES.indexOf('sidefacts') + 1;
const X = 71;
const Z = -6;
const CAR = { at: [-1.5, 0.15, 0], turn: -0.38, scale: 1.28 } as const;
const FIRE: Triple = [-9.2, 0.1, 1.6];
const FLAMES = ['#fab387', '#f9e2af', '#fab387', '#f38ba8'];
const FIRE_ON_CAR = 0.03;
const SPARKS = 26;
/** Under its roof nothing falls. */
export const BARN: Zone = { x: [X - 11, X + 5], y: [height(X, Z), height(X, Z) + 5.2], z: [Z - 13, Z - 3] };
const LYING = Math.PI / 2;
const BEVEL = { bevelSize: 0.08, bevelThickness: 0.12, bevelSegments: 2 };

export function buildYard(k: Kit): Part {
  const group = new Group();
  const ground = height(X, Z);
  const corner = new Matrix4().makeTranslation(X, ground, Z);

  const solid = createPile();
  solid.base.copy(corner);
  solid.put(box(13, 7, 7), '#5d4a5b', [-3, 1.8, -8]);
  solid.put(box(4, 4, 0.2), '#44384a', [-4.5, 2, -4.45]);
  for (let i = 0; i < 9; i++) solid.put(box(0.12, 5.4, 0.1), '#4d3d4d', [-9 + i * 1.5, 2.6, -4.46]);
  const [fireX, fireY, fireZ] = FIRE;
  for (let i = 0; i < 5; i++) {
    solid.put(tube(0.16, 1.7, 6), '#4d3d4d', [fireX, fireY + 0.2, fireZ], [LYING - 0.25, 0, (i / 5) * Math.PI]);
  }
  for (const [x, z] of [[2.1, 0.8], [-2, 0.6], [0.6, -2]]) {
    solid.put(tube(0.36, 1.6, 8), '#6f5a68', [fireX + x, fireY + 0.32, fireZ + z], [LYING, 0, Math.atan2(x, z) + LYING]);
  }

  const roof = slab([[-4.6, 0], [4.6, 0], [0, 3.6]], 15).rotateY(LYING);
  k.add(group, roof, k.snowy(k.matte('#5b4a63')), X - 3, ground + 5.1, Z - 8);

  const drive = new Matrix4()
    .compose(
      new Vector3(...CAR.at),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), CAR.turn),
      new Vector3(CAR.scale, CAR.scale, CAR.scale)
    )
    .premultiply(corner);
  const paint = createPile();
  const lights = createPile();
  const rear = createPile();
  for (const { base } of [solid, paint, lights, rear]) base.copy(drive);
  paint.put(slab([[-2.45, 0.38], [2.4, 0.38], [2.5, 0.72], [2.35, 0.98], [1.15, 1.1], [-2.1, 1.16], [-2.5, 1]], 1.75, BEVEL), '#fff');
  paint.put(slab([[0.42, 1.58], [0.28, 1.68], [-0.72, 1.72], [-1.05, 1.56]], 1.3, BEVEL), '#fff');
  solid.put(slab([[1.2, 1.08], [0.3, 1.62], [-0.75, 1.66], [-2.05, 1.14]], 1.35, BEVEL), '#10131f');
  for (const x of [1.55, -1.5]) {
    for (const z of [0.95, -0.95]) {
      solid.put(tube(0.42, 0.28, 16), '#0c0d15', [x, 0.42, z], [LYING, 0, 0]);
      solid.put(tube(0.25, 0.3, 8), '#8b95b5', [x, 0.42, z], [LYING, 0, 0]);
    }
  }

  const beams: BufferGeometry[] = [];
  const lamps = [-0.62, 0.62].map((z) => {
    lights.put(box(0.08, 0.13, 0.42), '#eaf6ff', [2.55, 0.8, z]);
    rear.put(box(0.08, 0.1, 0.5), '#fff', [-2.6, 0.95, z]);
    beams.push(new ConeGeometry(1.5, 9, 18, 1, true).rotateZ(LYING).translate(7.1, 0.75, z).applyMatrix4(drive));
    const { x, y, z: back } = new Vector3(2.7, 0.8, z).applyMatrix4(drive);
    return k.shine(group, '#d6ecff', 3.6, 0, x, y, back);
  });
  k.add(group, solid.merge(), k.matte('#fff', { vertexColors: true }));
  const lacquer = new MeshPhongMaterial({ color: '#10131f', specular: '#8fa6cc', shininess: 70, flatShading: true });
  // Its gloss would turn the black car golden in the light of the fire.
  lacquer.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      ShaderChunk.lights_fragment_begin.replace(/getPointLightInfo\(.*;/, `$& directLight.color *= ${FIRE_ON_CAR};`)
    );
  };
  k.add(group, paint.merge(), lacquer);
  k.add(group, lights.merge(), k.glow('#fff', { vertexColors: true }));
  k.add(group, rear.merge(), k.ember(k.glow('#f38ba8')));

  const fade = k.sheet(8, 128, (g) => {
    const away = g.createLinearGradient(0, 0, 0, 128);
    away.addColorStop(0, '#fff');
    away.addColorStop(0.5, '#444');
    away.addColorStop(0.95, '#000');
    g.fillStyle = away;
    g.fillRect(0, 0, 8, 128);
  });
  const beam = k.glow('#d6ecff', {
    alphaMap: fade,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  k.add(group, mergeGeometries(beams), beam);

  const hearth: Triple = [X + fireX, ground + fireY, Z + fireZ];
  const flames = FLAMES.map((color, i) => {
    const cone = new ConeGeometry(0.42 - i * 0.05, 1.6 - i * 0.15, 6).translate(0, 0.8, 0);
    const x = (i % 2 ? 0.24 : -0.24) * (i > 1 ? 1 : 0.5);
    const glow = k.glow(color);
    return k.add(group, cone, i % 2 ? k.ember(glow) : glow, hearth[0] + x, hearth[1] + 0.2, hearth[2] + (i - 1.5) * 0.14);
  });
  const blaze = k.shine(group, '#fab387', 10, 0.45, hearth[0], hearth[1] + 1, hearth[2] + 0.6);
  const light = new PointLight('#ff9d5c', 0, 22);
  light.position.set(hearth[0], hearth[1] + 2.3, hearth[2] + 0.8);
  group.add(light);

  let time = 1.7;
  let strength = 1;
  const shed = () => void (light.intensity = strength * (120 + noise(time * 7, 2) * 90));
  const seeds = Array.from({ length: SPARKS }, () => [k.random(), k.random() * 2 * Math.PI, k.random()]);
  const spark = (i: number, at: Vector3) => {
    const [start, angle, speed] = seeds[i];
    const life = (time * (0.16 + speed * 0.2) + start) % 1;
    const away = 0.3 + life;
    at.set(
      hearth[0] + Math.cos(angle + life * 3) * away,
      hearth[1] + 0.7 + life * 6,
      hearth[2] + Math.sin(angle + life * 2) * away
    );
  };
  const sparks = k.dots(SPARKS, spark, '#fab387', 0.7, 1);
  group.add(sparks);

  return {
    group,
    air(now) {
      const dark = darkness(now);
      for (const { material } of lamps) material.opacity = 0.15 + 0.55 * dark;
      beam.opacity = 0.16 * dark;
      blaze.material.opacity = 0.2 + 0.25 * dark;
      // Snow would turn plain white in the full light of the fire.
      strength = mix(0.08, 1, dark) * mix(1, 0.4, now.ground);
      shed();
    },
    tick(dt, position) {
      time += dt;
      if (position > BELOW) return;
      flames.forEach((flame, i) => {
        flame.scale.y = 0.75 + noise(time * 5 + i * 7, i) * 0.65;
        flame.rotation.y = time * (i + 1) * 0.6;
      });
      shed();
      moveDots(sparks, spark);
    },
    spots: {
      'pane:car': new Vector3(CAR.at[0], 1, CAR.at[2]).applyMatrix4(corner),
      'pane:pax': new Vector3(fireX, 1, fireZ).applyMatrix4(corner),
      'pane:cats': new Vector3(fireX, 1, fireZ).applyMatrix4(corner),
    },
  };
}
