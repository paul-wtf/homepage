import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { darkness, hash, height, mix, smooth, type Kit, type Part } from './kit';
import { SKY_GLSL, type SkyTones } from './sky';
import { WORKSHOP } from './workshop';
import { BARN } from './yard';

/** Nothing farther away is nearer to the camera than the clouds, so they always stand behind the mountains. */
const CLOUDS_AT = 800;
/** Clouds come and go at the ends of this arc, in radians. It is wider than any picture. */
const ARC = 2.7;
/** From the horizon up, and larger with every row. Angles in radians. */
const ROWS = [
  { clouds: 17, up: 0.13, width: 0.1, drift: 0.0011 },
  { clouds: 12, up: 0.23, width: 0.17, drift: 0.0017 },
  { clouds: 9, up: 0.38, width: 0.27, drift: 0.0026 },
];

const cloudVertexShader = /* glsl */ `
uniform float drift;
attribute vec3 place;
attribute float tone;
varying vec3 way;
varying float light;
varying float order;
void main() {
  float around = mod(place.x + drift * place.y, ${ARC}) - ${ARC / 2};
  way = vec3(cos(around) * position.x + sin(around) * position.z, position.y, cos(around) * position.z - sin(around) * position.x);
  light = tone;
  order = place.z;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * way, 1.);
}`;

// A cloud that has not come yet has the color of the sky behind it.
const cloudFragmentShader = /* glsl */ `
${SKY_GLSL}
uniform float cover;
varying vec3 way;
varying float light;
varying float order;
void main() {
  vec3 to = normalize(way);
  vec3 sky = skyAt(to);
  vec3 cloud = mix(mix(top, low, .2), mix(top, low, .75), light) + 2.2 * flashAt(to) * (.4 + light);
  float here = smoothstep(order * .5, order * .5 + .5, cover) * smoothstep(.03, .15, to.y);
  gl_FragColor = vec4(mix(sky, cloud, here), 1.);
  #include <colorspace_fragment>
}`;

function clouds(): BufferGeometry {
  const puffs: BufferGeometry[] = [];
  const normal = new Vector3();
  const sun = new Vector3(0.35, 0.85, 0.4).normalize();
  ROWS.forEach(({ clouds: count, up, width, drift }, row) => {
    for (let i = 0; i < count; i++) {
      const n = row * 40 + i;
      const around = ((i + 0.7 * hash(n, 1)) / count) * ARC;
      const rise = Math.sin(up + (hash(n, 2) - 0.5) * 0.4 * width) * CLOUDS_AT;
      const size = width * CLOUDS_AT * (0.75 + 0.5 * hash(n, 3));
      const parts = 5;
      for (let part = 0; part < parts; part++) {
        const side = part / (parts - 1) - 0.5;
        const radius = size * (0.34 - 0.42 * Math.abs(side) + 0.1 * hash(n, 10 + part));
        const puff = new SphereGeometry(1, 7, 5).rotateY(hash(n, 20 + part) * 6);
        const { position } = puff.attributes;
        // The lower side is flat.
        for (let v = 0; v < position.count; v++) position.setY(v, Math.max(-0.12, position.getY(v)));
        puff.scale(radius * 1.25, radius * 0.62, radius * 0.5).translate(side * size * 1.15, rise, (hash(n, 30 + part) - 0.5) * 30 - CLOUDS_AT);

        const faces = puff.toNonIndexed();
        faces.computeVertexNormals();
        const total = faces.attributes.position.count;
        const tone = new BufferAttribute(new Float32Array(total), 1);
        const place = new BufferAttribute(new Float32Array(total * 3), 3);
        for (let v = 0; v < total; v++) {
          normal.fromBufferAttribute(faces.attributes.normal, v);
          tone.setX(v, smooth(-0.7, 1, normal.dot(sun)) * 0.9 + 0.1 * hash(n, 50 + v - (v % 3)));
          place.setXYZ(v, around, drift / ROWS[0].drift, hash(n, 4));
        }
        for (const name of ['normal', 'uv']) faces.deleteAttribute(name);
        puffs.push(faces.setAttribute('tone', tone).setAttribute('place', place));
      }
    }
  });
  return mergeGeometries(puffs);
}

/** Where rain and snow begin, and the part of the land they fall on. */
const TOP = 75;
const FIELD = { half: 130, front: 14, depth: 150 };
const DROPS = { full: 2600, small: 1100 };

const inside = ({ x, z }: { x: readonly number[]; z: readonly number[] }, atX: number, atZ: number) =>
  atX > x[0] && atX < x[1] && atZ > z[0] && atZ < z[1];

/** The height at which something that falls ends: the ground, the roof of an open building, or in front of the land early enough not to cover the earth. */
export function landing(x: number, z: number): number {
  const open = [WORKSHOP, BARN].find((roof) => inside(roof, x, z));
  return Math.max(open?.top ?? -Infinity, z > 0 ? height(x, 0) + 1.5 + 0.4 * z : height(x, z));
}

/** A quad per drop or flake that looks at the camera. All of them come back to where they were after a `round`. */
const fallVertexShader = /* glsl */ `
uniform float round;
uniform vec2 size;
uniform vec2 sway;
attribute vec4 spot;
attribute float laps;
varying vec2 at;
varying float strength;
void main() {
  float fall = fract(spot.w + laps * round);
  float y = mix(${TOP}., spot.z, fall);
  float x = spot.x + sway.x * (y - spot.z) + sway.y * sin(6.28 * (2. * fall + 7. * spot.w));
  vec4 view = viewMatrix * vec4(x, y, spot.y, 1.);
  // Not thinner than a pixel of a picture 800 pixels high.
  vec2 area = max(size, -view.z * .0009);
  view.xy += vec2(position.x * area.x + sway.x * (position.y + .5) * area.y, (position.y + .5) * area.y);
  at = position.xy * 2.;
  strength = smoothstep(0., .2, fall) * max(.45, size.x / area.x) * (1. - .7 * smoothstep(60., 260., -view.z));
  gl_Position = projectionMatrix * view;
}`;

const fallFragmentShader = (shape: string) => /* glsl */ `
uniform vec3 tint;
uniform float opacity;
varying vec2 at;
varying float strength;
void main() {
  gl_FragColor = vec4(tint, opacity * strength * ${shape});
  #include <colorspace_fragment>
}`;

const FALLS = {
  rain: { size: [0.045, 2.1], sway: [0.1, 0], seconds: 40, laps: [20, 27], opacity: 0.42, shape: '(.65 - .35 * at.y)' },
  snow: { size: [0.3, 0.3], sway: [0.05, 0.9], seconds: 120, laps: [5, 9], opacity: 0.95, shape: 'smoothstep(1., .7, length(at))' },
} as const;

const FLASH = { first: 2, pause: 5, more: 9, rise: 0.12, fall: 1.1 };

/** Sheet lightning: one soft light at a time, and a rest of several seconds after it. */
export function createLightning(random: () => number) {
  const first = () => FLASH.first + random() * FLASH.pause;
  let wait = first();
  let age = Infinity;
  let side = 0;
  return {
    /** Where the light is, from -1 to 1. */
    get side() {
      return side;
    },
    /** The light after `dt` seconds, from 0 to 1. */
    next(dt: number, storm: boolean): number {
      if (!storm) {
        age = Infinity;
        wait = first();
        return 0;
      }
      age += dt;
      wait -= dt;
      if (wait <= 0) {
        age = 0;
        wait = FLASH.pause + random() * FLASH.more;
        side = random() * 2 - 1;
      }
      return age < FLASH.rise ? age / FLASH.rise : Math.max(0, 1 - (age - FLASH.rise) / FLASH.fall) ** 2;
    },
  };
}

/** Clouds, rain, snowfall and lightning. The sky and the fog around them belong to `sky`. */
export function buildWeather(k: Kit, tones: SkyTones): Part {
  const group = new Group();

  const drift = { value: 0 };
  const cover = { value: 0 };
  const cloudbank = new Mesh(
    clouds(),
    new ShaderMaterial({
      uniforms: { ...tones, drift, cover },
      vertexShader: cloudVertexShader,
      fragmentShader: cloudFragmentShader,
    })
  );
  cloudbank.frustumCulled = false;
  group.add(cloudbank);

  const count = k.small ? DROPS.small : DROPS.full;
  const spots = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i++) {
    const x = (hash(i, 61) * 2 - 1) * FIELD.half;
    const z = FIELD.front - hash(i, 62) ** 1.6 * FIELD.depth;
    spots.setXYZW(i, x, z, landing(x, z), hash(i, 63));
  }
  const quad = new PlaneGeometry(1, 1);

  const falls = (['rain', 'snow'] as const).map((kind) => {
    const { size, sway, seconds, laps, opacity, shape } = FALLS[kind];
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('spot', spots);
    // Whole numbers, or everything would jump at the end of a round.
    const speeds = Float32Array.from({ length: count }, (_, i) => Math.round(mix(laps[0], laps[1], hash(i, 64))));
    geometry.setAttribute('laps', new InstancedBufferAttribute(speeds, 1));
    const round = { value: 0 };
    const tint = { value: new Color() };
    const mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { round, tint, size: { value: size }, sway: { value: sway }, opacity: { value: opacity } },
        vertexShader: fallVertexShader,
        fragmentShader: fallFragmentShader(shape),
      })
    );
    mesh.frustumCulled = false;
    group.add(mesh);
    return { kind, geometry, mesh, round, seconds, tint: tint.value };
  });

  const lightning = createLightning(Math.random);
  const white = new Color('#fff');
  let storm = 0;

  return {
    group,
    air(now) {
      storm = now.storm;
      cover.value = now.clouds * (1 - now.fog);
      cloudbank.visible = cover.value > 0;
      const day = 1 - darkness(now);
      for (const { kind, geometry, mesh, tint } of falls) {
        mesh.visible = now[kind] > 0;
        geometry.instanceCount = Math.ceil(count * now[kind]);
        tint.copy(tones.low.value).lerp(white, kind === 'rain' ? 0.12 + 0.3 * day : 0.22 + 0.6 * day);
      }
    },
    tick(dt) {
      drift.value += dt * ROWS[0].drift;
      for (const { round, seconds } of falls) round.value = (round.value + dt / seconds) % 1;
      const flash = tones.flash.value;
      flash.w = storm * lightning.next(dt, storm > 0);
      if (flash.w) flash.set(Math.sin(lightning.side * 0.6), 0.2, -Math.cos(lightning.side * 0.6), flash.w);
    },
  };
}
