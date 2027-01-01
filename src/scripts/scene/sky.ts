import {
  BackSide,
  Color,
  CustomBlending,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MinEquation,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type CanvasTexture,
  type ShaderMaterialParameters,
} from 'three';
import { moonPath } from '../wallpaper/moon';
import type { Air } from './air';
import { clamp, mix, smooth, type Kit, type Part } from './kit';
import { createOrbit, distanceTo, RADIUS, type Body, type Orbit, type TextBox } from './orbit';

/** Sine of the height above the horizon from which on the sky has its upper color. */
const FADE = 0.15;
const FOG = { near: 110, far: 440 };
/** The same in thick fog. The lower color then reaches over the mountains, or they would stand out against the sky. */
const THICK = { near: 45, far: 260, rise: 0.1, fade: 0.4 };
const MOONLIGHT = new Vector3(120, 105, 60);
/** How far the shade reaches beyond the text, as shares of the screen. Fog, clouds and snow would show the end of a short one. */
const FALL = { x: 0.35, y: 0.1, pale: 0.34 };
const STRENGTH = 0.8;
/** At grade 0 and at grade 1. */
const GRADED = {
  /** A little below the luminance at which the accent color of the name and the other lines still have a contrast of 4.5. */
  brightest: [new Vector2(0.1, 0.15), new Vector2(0.075, 0.075)],
  bolt: [new Vector3(0.045, 0.05, 0.08), new Vector3(0.05, 0.05, 0.05)],
  /** The tint of light that comes through clouds. */
  overcast: [new Vector3(0.86, 1, 1.32), new Vector3(1, 1, 1)],
} as const;
const CRATERS = [[-70, -60, 62], [40, -100, 38], [80, 10, 54], [-20, 70, 46], [-120, 60, 30], [60, 130, 34], [10, -10, 26]];

// Without the translation the sky stays around the camera.
const vertexShader = /* glsl */ `
varying vec3 direction;
void main() {
  direction = position;
  gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.);
}`;

// Hides the steps between the few tones of a dark or a wide gradient.
// Layers on top of each other need different seeds, or their noise adds up to new steps.
const dither = (seed: string) => `(fract(sin(dot(gl_FragCoord.xy, vec2(${seed}))) * 43758.5453) - .5) / 255.`;

/** `skyAt` is the color of the sky in a direction, `flashAt` the lightning in it. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 top;
uniform vec3 low;
uniform vec2 rise;
uniform vec4 flash;
uniform vec3 bolt;
vec3 flashAt(vec3 to) {
  return flash.w * smoothstep(.55, 1., dot(to, normalize(flash.xyz))) * bolt;
}
vec3 skyAt(vec3 to) {
  return mix(low, top, smoothstep(rise.x, rise.y, to.y)) + flashAt(to);
}`;

const fragmentShader = /* glsl */ `
${SKY_GLSL}
varying vec3 direction;
void main() {
  gl_FragColor = vec4(skyAt(normalize(direction)), 1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += ${dither('12.9898, 78.233')};
}`;

const shadeVertexShader = /* glsl */ `
varying vec2 at;
void main() {
  at = vec2(position.x, -position.y) * .5 + .5;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

/** `behind` is 1 behind the text and 0 far from it, `below` is 1 from the first line below the name on. */
const shadeFragmentShader = (color: string, result: string) => /* glsl */ `
uniform vec3 tone;
uniform vec3 limit;
uniform vec2 end;
uniform vec2 fall;
uniform vec2 gap;
uniform vec2 brightest;
uniform float strength;
varying vec2 at;
void main() {
  float behind = 1. - smoothstep(0., 1., length(max(at - end, 0.) / fall));
  float below = smoothstep(gap.x, gap.y, at.y);
  gl_FragColor = vec4(${color}, 1.);
  #include <colorspace_fragment>
  gl_FragColor = ${result};
}`;

/** In the grey landscape a soft light would stand in rings on the sky, as all three channels step at the same place. */
function soften({ material }: Sprite): void {
  // In the alpha, since the color is cut off at 0 and 1 before it is added.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <colorspace_fragment>',
      `$&\ngl_FragColor.a += toneMappingExposure * ${dither('53.1274, 31.871')} / max(gl_FragColor.g, .1);`
    );
  };
}

export interface SkyTones {
  top: { value: Color };
  low: { value: Color };
  /** Sines of the heights above the horizon between which the lower color gives way to the upper one. */
  rise: { value: Vector2 };
  /** The direction of the lightning, and its light in `w`. */
  flash: { value: Vector4 };
  /** The color of the lightning. */
  bolt: { value: Vector3 };
}

export interface Sky extends Part {
  tones: SkyTones;
  fog: Fog;
  /** Whether the shadows have moved since the last call. */
  turned(): boolean;
  /** Moves the fog back by the distance the camera does, or the mountains would vanish in it. */
  haze(back: number): void;
  arrange(width: number, height: number, slim: boolean, text: TextBox): void;
  /** The shade moves with the text, and sun and moon make way for it. `position` is that of the page. */
  scroll(position: number, camera: Camera): void;
}

const luminance = ({ r, g, b }: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function moonFace(k: Kit, phase: number): CanvasTexture {
  return k.sheet(512, 512, (g) => {
    const r = 236;
    g.translate(256, 256);
    g.fillStyle = 'rgba(148,226,213,.2)';
    g.beginPath();
    g.arc(0, 0, r, 0, 2 * Math.PI);
    g.fill();
    const lit = new Path2D(moonPath(phase, 0, 0, r));
    g.fillStyle = '#d9f5ee';
    g.fill(lit);
    g.clip(lit);
    g.fillStyle = 'rgba(120,175,172,.45)';
    for (const [x, y, size] of CRATERS) {
      g.beginPath();
      g.arc(x, y, size, 0, 2 * Math.PI);
      g.fill();
    }
  });
}

export function buildSky(k: Kit): Sky {
  const group = new Group();
  const top = new Color();
  const low = new Color();
  const fog = new Fog(0);
  const tones: SkyTones = {
    top: { value: top },
    low: { value: low },
    rise: { value: new Vector2() },
    flash: { value: new Vector4(0, 0, -1, 0) },
    bolt: { value: new Vector3() },
  };

  const dome = new Mesh(
    new SphereGeometry(900, 32, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { ...tones },
      vertexShader,
      fragmentShader,
    })
  );
  dome.frustumCulled = false;
  group.add(dome);

  const stars = k.dots(900, (_, at) => {
    const around = k.random() * Math.PI;
    const up = 0.08 + k.random() * 1.1;
    at.set(Math.cos(around) * Math.cos(up) * 800, Math.sin(up) * 800, -Math.sin(around) * Math.cos(up) * 800);
  }, '#cdd6f4', 5.5, 1);
  group.add(stars);

  const moon = new Group();
  const moonGlow = k.shine(moon, '#94e2d5', 190, 0.2, 0, 0, 0);
  const face = new Sprite(new SpriteMaterial({ fog: false, transparent: true, depthWrite: false }));
  face.scale.setScalar(2 * RADIUS - 2);
  moon.add(face);
  group.add(moon);

  const sun = new Group();
  const sunGlow = k.shine(sun, '#f9e2af', 280, 0.5, 0, 0, 0);
  const sunDisc = k.shine(sun, '#fff4d8', 74, 1, 0, 0, 1);
  group.add(sun);
  for (const glow of [moonGlow, sunGlow]) soften(glow);

  const shade = {
    tone: { value: new Color() },
    limit: { value: new Color() },
    end: { value: new Vector2() },
    fall: { value: new Vector2(FALL.x, FALL.y) },
    gap: { value: new Vector2() },
    /** For the name and for what is below it. */
    brightest: { value: new Vector2() },
    strength: { value: 0 },
  };
  const screen = new PlaneGeometry(2, 2);
  const cover = (fragmentShader: string, blending: ShaderMaterialParameters) => {
    const mesh = new Mesh(
      screen,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: shade,
        vertexShader: shadeVertexShader,
        fragmentShader,
        ...blending,
      })
    );
    mesh.frustumCulled = false;
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  };
  const veil = cover(
    shadeFragmentShader('tone', `vec4(gl_FragColor.rgb * strength * behind + ${dither('39.3461, 11.135')}, strength * behind)`),
    { premultipliedAlpha: true }
  );
  // Takes only what is still too bright, wherever the text stands and whatever is behind it.
  const cap = cover(
    shadeFragmentShader(
      'limit * mix(brightest.x, brightest.y, below)',
      `vec4(mix(vec3(1.), gl_FragColor.rgb, behind) + ${dither('26.6512, 47.913')}, 1.)`
    ),
    { blending: CustomBlending, blendEquation: MinEquation }
  );

  // The shade covers the glow and leaves the discs, and the dark side of the moon hides the stars.
  [[stars], [moonGlow, sunGlow], [veil], [cap]].forEach((objects, i, { length }) => {
    for (const object of objects) object.renderOrder = i - length;
  });

  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.setScalar(k.small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -105, right: 105, top: 70, bottom: -70, near: 10, far: 420 });
  key.shadow.normalBias = 0.4;
  key.target.position.set(0, 0, -25);
  const hemi = new HemisphereLight('#fff', '#1b1c2b');
  group.add(key, key.target, hemi);

  let phase: number | null = null;
  let orbit: Orbit | null = null;
  let now: Readonly<Air> | null = null;
  let box: TextBox | null = null;
  let size = { width: 1, height: 1 };
  /** Where the sun was placed for. */
  let placed = NaN;
  const bodies: { sun: Body | null; moon: Body | null } = { sun: null, moon: null };
  const spot = new Vector3();
  const daylight = new Vector3();
  const grey = new Color();
  const overcast = new Vector3();
  /** Where the light came from when the shadows were drawn. */
  const cast = new Vector3();

  function place(): void {
    if (!orbit || !now) return;
    placed = now.sun;
    bodies.sun = orbit.sun(now.sun);
    bodies.moon = orbit.moon;
    sun.position.copy(orbit.world(bodies.sun));
    moon.position.copy(orbit.world(bodies.moon));
  }

  /** Clouds take the color out of the light and some of its strength. */
  function dull(color: Color, share: number, strength: number): void {
    const gray = luminance(color);
    grey.setRGB(gray * overcast.x, gray * overcast.y, gray * overcast.z);
    color.lerp(grey, 0.72 * share).multiplyScalar(mix(1, strength, share));
  }

  /** The text can move over a disc. The more it has moved, the earlier the disc makes way. */
  function clearing(text: TextBox, { r }: Body, at: Vector3, moved: number, camera: Camera): number {
    spot.copy(at).project(camera);
    const x = (spot.x * 0.5 + 0.5) * size.width;
    const y = (0.5 - spot.y * 0.5) * size.height;
    return mix(1, smooth(0, 2 * r, distanceTo(text, moved, x, y) - r), smooth(0, 2 * r, moved));
  }

  return {
    group,
    tones,
    fog,
    apply({ light, moon: next }) {
      if (light.sun !== null || (phase !== null && Math.abs(next - phase) <= 0.002)) return;
      phase = next;
      face.material.map?.dispose();
      face.material.map = moonFace(k, next);
      face.material.needsUpdate = true;
    },
    air(air) {
      now = air;
      const { clouds, sun: way } = air;
      const strength = 1 - 0.16 * air.rain - 0.2 * air.storm;
      overcast.lerpVectors(...GRADED.overcast, air.grade);
      tones.bolt.value.lerpVectors(...GRADED.bolt, air.grade);
      // The ink fades faster than the landscape, and the darker limit suits both inks.
      shade.brightest.value.lerpVectors(...GRADED.brightest, Math.min(1, 4 * air.grade));
      dull(top.copy(air.top), clouds, 0.9 * strength);
      // Fog is behind the text too, and less bright it needs less shade there.
      dull(low.copy(air.low), clouds, mix(0.78, 0.6, air.fog) * strength);
      fog.color.copy(low);
      tones.rise.value.set(THICK.rise * air.fog, mix(FADE, THICK.fade, air.fog));
      dull(key.color.copy(air.key), clouds, 1);
      key.intensity = air.keyPower * mix(1, 0.28, clouds);
      dull(hemi.color.copy(air.hemi), clouds, strength);
      hemi.intensity = air.hemiPower * mix(1, 1.2, clouds);

      stars.material.opacity = air.stars;
      stars.visible = air.stars > 0.02;

      // The accent color of the name needs a little more than the sky at noon gives.
      shade.tone.value.copy(top).multiplyScalar(0.75);
      shade.limit.value.copy(top).multiplyScalar(1 / Math.max(luminance(top), 1e-4));
      shade.strength.value = STRENGTH * smooth(0.03, 0.15, luminance(low));
      shade.fall.value.y = mix(FALL.y, FALL.pale, Math.max(air.fog, clouds, air.ground));

      if (way !== placed) place();
      sunDisc.material.color.set(way < 0.2 || way > 0.8 ? '#ffc49a' : '#fff4d8');
      daylight.set(mix(-150, 170, way), 60 + Math.sin(way * Math.PI) * 90, 60);
      key.position.lerpVectors(MOONLIGHT, daylight, air.day);
    },
    turned() {
      if (cast.distanceToSquared(key.position) < 0.25) return false;
      cast.copy(key.position);
      return true;
    },
    haze(back) {
      const thick = now ? Math.max(now.fog, 0.45 * now.snow, 0.3 * now.rain) : 0;
      fog.near = mix(FOG.near, THICK.near, thick) + back;
      fog.far = mix(FOG.far, THICK.far, thick) + back;
    },
    arrange(width, height, slim, text) {
      orbit = createOrbit(width, height, slim, text);
      size = { width, height };
      box = text;
      // Cut off by the edge of the picture, the fall would leave a bright strip there.
      const end = text.right / width;
      shade.end.value.x = end + FALL.x > 1 ? 1 : end;
      place();
    },
    scroll(position, camera) {
      if (!box || !bodies.sun || !bodies.moon || !now) return;
      const moved = position * box.travel;
      shade.end.value.y = (box.bottom - moved) / size.height;
      const next = box.name.bottom - moved;
      shade.gap.value.set(next - 14, next).divideScalar(size.height);
      const near = shade.end.value.y > -shade.fall.value.y;
      veil.visible = near && shade.strength.value > 0;
      cap.visible = near;

      // One of them is gone before the other one comes.
      const night = clamp(1 - 2 * now.day) * clamp((now.stars - 0.5) / 0.4);
      const day = clamp(2 * now.day - 1);
      const moonlight = night && night * bodies.moon.opacity * clearing(box, bodies.moon, moon.position, moved, camera);
      const sunlight = day && day * bodies.sun.opacity * clearing(box, bodies.sun, sun.position, moved, camera);
      moon.visible = moonlight > 0;
      sun.visible = sunlight > 0;
      moonGlow.material.opacity = 0.2 * moonlight;
      face.material.opacity = moonlight;
      // Behind clouds only a pale spot of it is left.
      sunGlow.material.opacity = 0.5 * sunlight * (1 - 0.7 * now.clouds) * (1 - now.fog);
      sunDisc.material.opacity = sunlight * (1 - now.clouds);
    },
  };
}
