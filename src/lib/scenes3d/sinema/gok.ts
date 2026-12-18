/**
 * Sky and air for the realistic flying journeys (gercek-*): a photographed sky panorama that
 * also lights the scene, a sea of clouds seen from above (layered, noise-shaped, lit by a low
 * sun) and runways with their lights.
 */
import type { Vector3 } from 'three';
import {
  Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from 'three';
import { box, type World } from './kit';
import { glow, loadTexture } from './real';

/**
 * A photographed sky (equirectangular WebP) as background and as the light on paint and glass.
 * `turn` rotates the panorama about the vertical axis (radians) to put the sun where wanted.
 */
export function skyPanorama(world: World, url: string, turn: number, light = 0.7, bright = 1) {
  const { scene, renderer } = world;
  new TextureLoader().load(url, (tex) => {
    tex.mapping = EquirectangularReflectionMapping;
    tex.colorSpace = SRGBColorSpace;
    scene.background = tex;
    scene.backgroundIntensity = bright;
    scene.backgroundRotation.set(0, turn, 0);
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(tex).texture;
    scene.environmentRotation.set(0, turn, 0);
    scene.environmentIntensity = light;
    pmrem.dispose();
  });
}

/* ----------------------------------------------------------------- cloud sea */

const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
`;

export interface CloudSeaOptions {
  /** Height of the middle layer. */
  y: number;
  /** Area covered: x0, x1, z0, z1; the edges fade over `fade` metres. */
  area: [number, number, number, number];
  fade: number;
  /** Unit vector toward the sun. */
  sun: Vector3;
  /** Colour of the sunlit tops, the shaded sides and the far haze. */
  lit: number;
  shade: number;
  haze: number;
  /** Haze from … to (metres from the camera). */
  hazeNear: number;
  hazeFar: number;
  /** Number of layers (thickness and parallax); phones use fewer. */
  layers: number;
}

/**
 * A sea of clouds: a few stacked sheets whose shape comes from fractal noise; the tops catch the
 * low sun, the hollows stay blue-grey. Seen from below, the sheets read as a darker overcast.
 */
export function cloudSea(o: CloudSeaOptions): Group {
  const g = new Group();
  const [x0, x1, z0, z1] = o.area;
  const geo = new PlaneGeometry(x1 - x0, z1 - z0, 1, 1);
  geo.rotateX(-Math.PI / 2);
  for (let i = 0; i < o.layers; i++) {
    const k = o.layers === 1 ? 0.5 : i / (o.layers - 1);
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uSun: { value: o.sun.clone().normalize() },
        uLit: { value: new Color(o.lit) },
        uShade: { value: new Color(o.shade) },
        uHaze: { value: new Color(o.haze) },
        uHazeRange: { value: new Vector2(o.hazeNear, o.hazeFar) },
        uArea: { value: [x0, x1, z0, z1] },
        uFade: { value: o.fade },
        // lower sheets are denser, upper ones break up into separate heaps
        uCover: { value: 0.38 + k * 0.14 },
        uSeed: { value: new Vector2(3.1 + i * 7.3, 5.7 - i * 4.1) },
        uLevel: { value: k },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSun; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHaze;
        uniform vec2 uHazeRange; uniform float uArea[4]; uniform float uFade;
        uniform float uCover; uniform vec2 uSeed; uniform float uLevel;
        varying vec3 vW;
        ${NOISE}
        void main() {
          vec2 p = vW.xz * 0.0016 + uSeed;
          float n = fbm(p);
          float d = smoothstep(uCover, uCover + 0.2, n);
          float edge = smoothstep(uArea[0], uArea[0] + uFade, vW.x)
            * (1.0 - smoothstep(uArea[1] - uFade, uArea[1], vW.x))
            * smoothstep(uArea[2], uArea[2] + uFade, vW.z)
            * (1.0 - smoothstep(uArea[3] - uFade, uArea[3], vW.z));
          float a = d * edge;
          if (a < 0.01) discard;
          float e = 0.02;
          float gx = fbm(p + vec2(e, 0.0)) - n;
          float gz = fbm(p + vec2(0.0, e)) - n;
          vec3 N = normalize(vec3(-gx * 9.0, 1.0, -gz * 9.0));
          float lit = clamp(dot(N, uSun) * 0.8 + 0.25, 0.0, 1.0);
          float top = clamp((n - uCover) * 2.6, 0.0, 1.0);
          vec3 col = mix(uShade, uLit, clamp(lit * 0.65 + top * 0.45 + uLevel * 0.15, 0.0, 1.0));
          // seen from below: the underside of an overcast
          if (cameraPosition.y < vW.y) col = uShade * (0.55 + 0.25 * top);
          float dist = length(vW - cameraPosition);
          float h = smoothstep(uHazeRange.x, uHazeRange.y, dist);
          col = mix(col, uHaze, h);
          gl_FragColor = vec4(col, a * (0.72 + 0.28 * d));
          #include <colorspace_fragment>
        }`,
    });
    const sheet = new Mesh(geo, m);
    sheet.position.set((x0 + x1) / 2, o.y - 30 + k * 60, (z0 + z1) / 2);
    sheet.renderOrder = 1 + i;
    g.add(sheet);
  }
  return g;
}

/* ----------------------------------------------------------------- runways */

export interface RunwayOptions {
  length: number;
  width: number;
  /** Photographed asphalt in the design's m/ folder (asfalt.webp, asfalt-n.webp). */
  base: string;
  /** Edge and centre lights (glow); phones use fewer. */
  lights: boolean;
  small: boolean;
}

/** A runway along +x centred on the origin: asphalt, markings, threshold bars and lights. */
export function runway(o: RunwayOptions): Group {
  const g = new Group();
  const L = o.length;
  const W = o.width;
  const rep = 0.08;
  const map = loadTexture(`${o.base}/asfalt.webp`, 1);
  const nrm = loadTexture(`${o.base}/asfalt-n.webp`, 1, false);
  map.repeat.set(L * rep, W * rep);
  nrm.repeat.set(L * rep, W * rep);
  const asphalt = new MeshStandardMaterial({
    map,
    normalMap: nrm,
    normalScale: new Vector2(0.5, 0.5),
    color: 0x7c7e84,
    roughness: 0.82,
  });
  const strip = new Mesh(new PlaneGeometry(L, W), asphalt);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.06;
  g.add(strip);
  const paint = new MeshStandardMaterial({
    color: 0xdedbd2,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const flat = (w: number, d: number, x: number, z: number) => {
    const m = new Mesh(new PlaneGeometry(w, d), paint);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.08, z);
    g.add(m);
  };
  for (let x = -L / 2 + 120; x < L / 2 - 120; x += 60) flat(30, 0.9, x, 0);
  flat(L - 20, 0.9, 0, W / 2 - 1.5);
  flat(L - 20, 0.9, 0, -W / 2 + 1.5);
  for (const end of [-1, 1])
    for (let k = -7; k <= 7; k++) {
      if (k === 0) continue;
      flat(40, 1.6, end * (L / 2 - 36), k * 2.7);
    }
  if (!o.lights) return g;
  const step = o.small ? 90 : 60;
  for (let x = -L / 2; x <= L / 2; x += step)
    for (const z of [-W / 2 - 1, W / 2 + 1]) {
      const l = glow(0xffe2b0, 3.2, 2.2);
      l.position.set(x, 0.5, z);
      g.add(l);
    }
  for (let x = -L / 2 + 30; x < L / 2; x += step * 1.5) {
    const l = glow(0xf4f6ff, 2.2, 1.6);
    l.position.set(x, 0.25, 0);
    g.add(l);
  }
  for (const end of [-1, 1])
    for (let z = -W / 2; z <= W / 2; z += 4) {
      const l = glow(end < 0 ? 0x7dffb0 : 0xff5a3c, 2.4, 2.2);
      l.position.set(end * (L / 2 + 2), 0.5, z);
      g.add(l);
    }
  return g;
}

/** A mast with a cluster of apron floodlights at the top. */
export function floodMast(height = 24): Group {
  const g = new Group();
  const steel = new MeshStandardMaterial({ color: 0x5a5e66, roughness: 0.5, metalness: 0.6 });
  g.add(box(0.5, height, 0.5, steel, 0, height / 2, 0));
  g.add(box(3.4, 0.5, 0.9, steel, 0, height, 0));
  for (const x of [-1.1, 0, 1.1]) {
    const l = glow(0xffe8c4, 7, 1.6);
    l.position.set(x, height - 0.3, 0.6);
    g.add(l);
  }
  return g;
}
