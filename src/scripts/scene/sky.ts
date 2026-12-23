import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type CanvasTexture,
} from 'three';
import { moonPath } from '../wallpaper/moon';
import { elevation } from './camera';
import { clamp, mix, smooth, type Kit, type Part } from './kit';

/** Sine of the height above the horizon from which on the sky has its upper color. */
const FADE = 0.15;
const FOG = { near: 110, far: 440 };
const DISTANCE = -520;
const MOON = { x: 82, y: 126, size: 50 };
const CRATERS = [[-70, -60, 62], [40, -100, 38], [80, 10, 54], [-20, 70, 46], [-120, 60, 30], [60, 130, 34], [10, -10, 26]];

// Without the translation the sky stays around the camera.
const vertexShader = /* glsl */ `
varying vec3 direction;
void main() {
  direction = position;
  gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.);
}`;

// The noise hides the steps between the few dark tones of the night.
const fragmentShader = /* glsl */ `
uniform vec3 top;
uniform vec3 low;
varying vec3 direction;
void main() {
  gl_FragColor = vec4(mix(low, top, smoothstep(0., ${FADE}, normalize(direction).y)), 1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}`;

export interface Sky extends Part {
  fog: Fog;
  /** Moves the fog back by the distance the camera does, or the mountains would vanish in it. */
  haze(back: number): void;
  /** 0 = top edge of the first screen, 1 = bottom edge. */
  luminance(y: number): number;
}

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

  const stars = k.dots(900, () => {
    const around = k.random() * Math.PI;
    const up = 0.08 + k.random() * 1.1;
    return [Math.cos(around) * Math.cos(up) * 800, Math.sin(up) * 800, -Math.sin(around) * Math.cos(up) * 800];
  }, '#cdd6f4', 5.5, 1);
  // Before the moon, which would let them shine through its dark side.
  stars.renderOrder = -1;
  group.add(stars);

  const moon = new Group();
  moon.position.set(MOON.x, MOON.y, DISTANCE);
  const moonGlow = k.shine(moon, '#94e2d5', 190, 0.2, 0, 0, 0);
  const face = new Sprite(new SpriteMaterial({ fog: false, transparent: true, depthWrite: false }));
  face.scale.setScalar(MOON.size);
  moon.add(face);
  group.add(moon);

  const sun = new Group();
  k.shine(sun, '#f9e2af', 280, 0.5, 0, 0, 0);
  const sunDisc = k.shine(sun, '#fff4d8', 74, 1, 0, 0, 1);
  group.add(sun);

  const key = new DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.setScalar(k.small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -105, right: 105, top: 70, bottom: -70, near: 10, far: 420 });
  key.shadow.normalBias = 0.4;
  key.target.position.set(0, 0, -25);
  const hemi = new HemisphereLight('#fff', '#1b1c2b');
  group.add(key, key.target, hemi);

  let phase: number | null = null;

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

      const day = light.sun;
      sun.visible = day !== null;
      moon.visible = day === null;
      if (day !== null) {
        const up = Math.sin(day * Math.PI);
        sun.position.set(mix(-75, 255, day), 34 + up * 88, DISTANCE);
        sunDisc.material.color.set(day < 0.2 || day > 0.8 ? '#ffc49a' : '#fff4d8');
        key.position.set(mix(-150, 170, day), 60 + up * 90, 60);
        return;
      }
      key.position.set(120, 105, 60);
      const shown = clamp((light.stars - 0.5) / 0.4);
      moonGlow.material.opacity = 0.2 * shown;
      face.material.opacity = shown;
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
    luminance(y) {
      const t = smooth(0, FADE, elevation(y));
      return 0.2126 * mix(low.r, top.r, t) + 0.7152 * mix(low.g, top.g, t) + 0.0722 * mix(low.b, top.b, t);
    },
  };
}
