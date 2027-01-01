import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Shape,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type ColorRepresentation,
  type ExtrudeGeometryOptions,
  type Group,
  type Material,
  type MeshBasicMaterialParameters,
  type MeshLambertMaterialParameters,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Air } from './air';
import type { Accents, Hit } from './index';
import type { SceneValues } from './mapping';

export interface Anchor {
  id: string;
  at: Vector3;
  /** The corners of what the label names. */
  corners?: Vector3[];
}

export interface Part {
  group: Group;
  apply?(v: SceneValues): void;
  /** Light and weather. Comes in every frame while they change. */
  air?(now: Readonly<Air>): void;
  /** With it the scene is drawn all the time, without it only after a change. */
  tick?(dt: number, position: number): void;
  /** Those in front come first. They change with `apply` only. */
  labels?: Anchor[];
  hits?: { object: Object3D; hit: Hit }[];
  /** What the camera can lean towards. */
  spots?: Partial<Record<Spot, Vector3>>;
}

export type Spot = `project:${string}` | `pane:${string}` | 'terminal';
export type Accent = Exclude<keyof Accents, 'palette' | 'ember'>;
export type Triple = [x: number, y: number, z: number];
/** A part of the space, from and to. */
export type Zone = Record<'x' | 'y' | 'z', [from: number, to: number]>;

export const SNOW = '#dfe7fb';

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export const noise = (x: number, y: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};

function ridged(x: number, y: number): number {
  let sum = 0;
  let strength = 0.55;
  for (let octave = 0; octave < 4; octave++) {
    sum += strength * (1 - Math.abs(2 * noise(x, y) - 1));
    x = x * 2.03 + 11;
    y = y * 2.03 + 5;
    strength *= 0.48;
  }
  return sum;
}

/** The ground: nearly flat in front, hills at the sides, mountains at the back. */
export function height(x: number, z: number): number {
  const far = smooth(70, 270, -z);
  const side = smooth(75, 190, Math.abs(x)) * smooth(10, 70, -z);
  return (
    (noise(x * 0.055, z * 0.055) - 0.5) * 1.8 +
    side * 16 * noise(x * 0.03, z * 0.03) +
    far * (ridged(x * 0.0085 + 3, z * 0.0085) - 0.28) * 125
  );
}

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much the lamps show: 0 in full daylight, 1 from dusk to dawn. */
export const darkness = ({ hemiPower }: Readonly<Air>) => 1 - smooth(1.6, 2.1, hemiPower);

export const box = (width: number, height: number, depth: number) => new BoxGeometry(width, height, depth);
export const tube = (radius: number, length: number, sides = 10) => new CylinderGeometry(radius, radius, length, sides);

/** A flat shape, pulled out along z around the middle. */
export const slab = (points: [x: number, y: number][], depth: number, bevel?: ExtrudeGeometryOptions) =>
  new ExtrudeGeometry(new Shape(points.map(([x, y]) => new Vector2(x, y))), {
    depth,
    bevelEnabled: !!bevel,
    ...bevel,
  }).translate(0, 0, -depth / 2);

/** Collects shapes for one geometry with a color per vertex, so that all of them take a single draw call. */
export function createPile() {
  const shapes: BufferGeometry[] = [];
  const local = new Object3D();
  const base = new Matrix4();
  let count = 0;
  return {
    /** Where the shapes stand that come next. */
    base,
    /** The number of vertices so far. */
    get count() {
      return count;
    },
    put(shape: BufferGeometry, color: ColorRepresentation, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0]): void {
      local.position.set(...at);
      local.rotation.set(...turn);
      local.updateMatrix();
      const own = shape.index ? shape.toNonIndexed() : shape.clone();
      own.applyMatrix4(local.matrix).applyMatrix4(base);
      own.deleteAttribute('uv');
      const vertices = own.attributes.position.count;
      const { r, g, b } = new Color(color);
      const colors = new Float32Array(vertices * 3);
      for (let i = 0; i < vertices; i++) colors.set([r, g, b], i * 3);
      shapes.push(own.setAttribute('color', new BufferAttribute(colors, 3)));
      count += vertices;
    },
    merge: () => mergeGeometries(shapes),
  };
}

/** Sets `at` to the place of a dot. */
type PlaceDot = (i: number, at: Vector3) => void;
const dot = new Vector3();

export function moveDots({ geometry }: Points, place: PlaceDot): void {
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    place(i, dot);
    position.setXYZ(i, dot.x, dot.y, dot.z);
  }
  position.needsUpdate = true;
}

export type Kit = ReturnType<typeof createKit>;

interface Screen {
  texture: CanvasTexture<HTMLCanvasElement>;
  draw(g: CanvasRenderingContext2D, colors: Accents): void;
}

export function createKit(small: boolean) {
  const tinted: { material: Material & { color: Color }; accent: Accent }[] = [];
  const embers: { material: Material & { color: Color }; own: Color }[] = [];
  const screens: Screen[] = [];
  const snow = { value: 0 };

  function sheet(width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d')!, width, height);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  const halo = sheet(128, 128, (g) => {
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.3, 'rgba(255,255,255,.35)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  });

  const light = { map: halo, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false };

  return {
    small,
    /** The same numbers on every visit. Another order of calls gives another landscape. */
    random: createRandom(7),
    sheet,

    matte: (color: ColorRepresentation, extra?: MeshLambertMaterialParameters) =>
      new MeshLambertMaterial({ color, flatShading: true, ...extra }),

    glow: (color: ColorRepresentation, extra?: MeshBasicMaterialParameters) =>
      new MeshBasicMaterial({ color, ...extra }),

    add(parent: Object3D, geometry: BufferGeometry, material: Material, ...at: [] | Triple): Mesh {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(at[0] ?? 0, at[1] ?? 0, at[2] ?? 0);
      mesh.castShadow = mesh.receiveShadow = !(material instanceof MeshBasicMaterial);
      parent.add(mesh);
      return mesh;
    },

    shine(parent: Object3D, color: ColorRepresentation, size: number, opacity: number, ...at: Triple): Sprite {
      const sprite = new Sprite(new SpriteMaterial({ ...light, color, opacity }));
      sprite.scale.setScalar(size);
      sprite.position.set(...at);
      parent.add(sprite);
      return sprite;
    },

    /** The same light as `shine`, for planes. */
    halo: (color: ColorRepresentation, opacity: number, extra?: MeshBasicMaterialParameters) =>
      new MeshBasicMaterial({ ...light, color, opacity, ...extra }),

    dots(count: number, place: PlaceDot, color: ColorRepresentation, size: number, opacity: number) {
      const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
      const points = new Points(geometry, new PointsMaterial({ ...light, color, size, opacity }));
      moveDots(points, place);
      points.frustumCulled = false;
      return points;
    },

    /** Lets a material follow an accent color of the flavor. */
    tint<M extends Material & { color: Color }>(material: M, accent: Accent): M {
      tinted.push({ material, accent });
      return material;
    },

    /** For fire whose own color is too pale to stay when the landscape is grey. */
    ember<M extends Material & { color: Color }>(material: M): M {
      embers.push({ material, own: material.color.clone() });
      return material;
    },

    /** A picture that follows the flavor. It is empty until the first `paint`. */
    screen(width: number, height: number, draw: Screen['draw']): CanvasTexture {
      const texture = sheet(width, height, () => {});
      screens.push({ texture, draw });
      return texture;
    },

    paint(colors: Accents): void {
      for (const { material, accent } of tinted) material.color.set(colors[accent]);
      for (const { material, own } of embers) material.color.set(colors.ember ?? own);
      for (const { texture, draw } of screens) {
        draw(texture.image.getContext('2d')!, colors);
        texture.needsUpdate = true;
      }
    },

    /** How much snow lies on the ground, from 0 to 1. */
    snow,
    /**
     * Lets snow lie on a material where it looks up: nothing where the sine of the angle to a wall is below `from`, all
     * of it above `to`.
     */
    snowy(material: MeshLambertMaterial, from = 0.5, to = 0.75): MeshLambertMaterial {
      const slope = { value: new Vector2(from, to) };
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { snow, slope, white: { value: new Color(SNOW) } });
        shader.fragmentShader =
          'uniform float snow;\nuniform vec2 slope;\nuniform vec3 white;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            /* glsl */ `
            float up = dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz));
            diffuseColor.rgb = mix(diffuseColor.rgb, white, .92 * snow * smoothstep(slope.x, slope.y, up));
            #include <emissivemap_fragment>`
          );
      };
      return material;
    },

    dispose: () => halo.dispose(),
  };
}
