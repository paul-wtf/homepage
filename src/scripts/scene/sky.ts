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
  type Camera,
  type CanvasTexture,
  type ShaderMaterialParameters,
} from 'three';
import { moonPath } from '../wallpaper/moon';
import type { Light } from './daylight';
import { clamp, mix, smooth, type Kit, type Part } from './kit';
import { createOrbit, distanceTo, RADIUS, type Body, type Orbit, type TextBox } from './orbit';

/** Sine of the height above the horizon from which on the sky has its upper color. */
const FADE = 0.15;
const FOG = { near: 110, far: 440 };
/** How far the shade reaches beyond the text, as shares of the screen. */
const FALL = { x: 0.35, y: 0.1 };
const STRENGTH = 0.8;
/** A little below the luminance at which the accent color of the name and the other lines still have a contrast of 4.5. */
const BRIGHTEST = { accent: 0.1, ink: 0.15 };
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

const fragmentShader = /* glsl */ `
uniform vec3 top;
uniform vec3 low;
varying vec3 direction;
void main() {
  gl_FragColor = vec4(mix(low, top, smoothstep(0., ${FADE}, normalize(direction).y)), 1.);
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
uniform vec2 gap;
uniform float strength;
varying vec2 at;
void main() {
  float behind = 1. - smoothstep(0., 1., length(max(at - end, 0.) / vec2(${FALL.x}, ${FALL.y})));
  float below = smoothstep(gap.x, gap.y, at.y);
  gl_FragColor = vec4(${color}, 1.);
  #include <colorspace_fragment>
  gl_FragColor = ${result};
}`;

export interface Sky extends Part {
  fog: Fog;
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

  const dome = new Mesh(
    new SphereGeometry(900, 32, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { top: { value: top }, low: { value: low } },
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

  const shade = {
    tone: { value: new Color() },
    limit: { value: new Color() },
    end: { value: new Vector2() },
    gap: { value: new Vector2() },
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
      `limit * mix(${BRIGHTEST.accent}, ${BRIGHTEST.ink}, below)`,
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
  let now: Light | null = null;
  let box: TextBox | null = null;
  let size = { width: 1, height: 1 };
  let body: Body | null = null;
  const spot = new Vector3();

  function place(): void {
    if (!orbit || !now) return;
    const day = now.sun;
    body = day === null ? orbit.moon : orbit.sun(day);
    (day === null ? moon : sun).position.copy(orbit.world(body));
  }

  /** The text can move over a disc. The more it has moved, the earlier the disc makes way. */
  function clearing(text: TextBox, { r }: Body, moved: number, camera: Camera): number {
    spot.copy(now!.sun === null ? moon.position : sun.position).project(camera);
    const x = (spot.x * 0.5 + 0.5) * size.width;
    const y = (0.5 - spot.y * 0.5) * size.height;
    return mix(1, smooth(0, 2 * r, distanceTo(text, moved, x, y) - r), smooth(0, 2 * r, moved));
  }

  return {
    group,
    fog,
    apply({ light, moon: next }) {
      top.set(light.top);
      low.set(light.low);
      fog.color.copy(low);
      key.color.set(light.key);
      key.intensity = light.keyPower;
      hemi.color.set(light.hemi);
      hemi.intensity = light.hemiPower;

      stars.material.opacity = light.stars;
      stars.visible = light.stars > 0.02;

      // The accent color of the name needs a little more than the sky at noon gives.
      shade.tone.value.copy(top).multiplyScalar(0.75);
      shade.limit.value.copy(top).multiplyScalar(1 / luminance(top));
      shade.strength.value = STRENGTH * smooth(0.03, 0.15, luminance(low));

      now = light;
      place();
      const day = light.sun;
      if (day !== null) {
        const up = Math.sin(day * Math.PI);
        sunDisc.material.color.set(day < 0.2 || day > 0.8 ? '#ffc49a' : '#fff4d8');
        key.position.set(mix(-150, 170, day), 60 + up * 90, 60);
        return;
      }
      key.position.set(120, 105, 60);
      if (phase === null || Math.abs(next - phase) > 0.002) {
        phase = next;
        face.material.map?.dispose();
        face.material.map = moonFace(k, next);
        face.material.needsUpdate = true;
      }
    },
    haze(back) {
      fog.near = FOG.near + back;
      fog.far = FOG.far + back;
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
      if (!box || !body || !now) return;
      const moved = position * box.travel;
      shade.end.value.y = (box.bottom - moved) / size.height;
      const next = box.name.bottom - moved;
      shade.gap.value.set(next - 14, next).divideScalar(size.height);
      const near = shade.end.value.y > -FALL.y;
      veil.visible = near && shade.strength.value > 0;
      cap.visible = near;

      const night = now.sun === null;
      const shown = body.opacity * clearing(box, body, moved, camera) * (night ? clamp((now.stars - 0.5) / 0.4) : 1);
      moon.visible = night && shown > 0;
      sun.visible = !night && shown > 0;
      moonGlow.material.opacity = 0.2 * shown;
      face.material.opacity = shown;
      sunGlow.material.opacity = 0.5 * shown;
      sunDisc.material.opacity = shown;
    },
  };
}
