/**
 * Seasons for the realistic daylight journeys (gercek-*): several photographed skies that fade
 * into one another, leaves that blossom, turn golden and fall, and a light snow that settles on
 * every surface facing up. Shader patches only add uniforms; they never change a material that a
 * scene did not hand in. Nothing here changes the night scenes or gunduz.ts.
 */
import {
  BackSide,
  BufferAttribute,
  type BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three';
import { rng, type World } from './kit';

/* ------------------------------------------------------------------ skies */

export interface SkyPhoto {
  url: string;
  /** Where the sun sits in the photo (0..1 across, 0 horizon … 1 zenith), as in daySky. */
  sunU: number;
  sunV: number;
}

export interface Skies {
  /** Direction towards each photo's sun (world space). */
  suns: Vector3[];
  /** Shows sky `a` faded into sky `b` by `f` (0..1); the nearer one lights the scene. */
  set: (a: number, b: number, f: number) => void;
}

/**
 * Photographed skies (upper half of an equirectangular photo, horizon at the bottom row) on
 * nested domes. Each dome also becomes an environment light once its photo has arrived; the
 * sky that dominates the frame lights the scene.
 */
export function skies(world: World, photos: SkyPhoto[], turn: number, ground = 0x6d6a5c): Skies {
  const loader = new TextureLoader();
  const envs: (Texture | null)[] = photos.map(() => null);
  const geo = new SphereGeometry(360, 48, 24);
  const domes = photos.map((p, i) => {
    const tex = loader.load(p.url, () => {
      const sc = new Scene();
      const d = new Mesh(geo, new MeshBasicMaterial({ map: tex, side: BackSide }));
      d.rotation.y = turn;
      sc.add(d);
      sc.add(
        new Mesh(
          new SphereGeometry(300, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
          new MeshBasicMaterial({ color: ground, side: BackSide }),
        ),
      );
      const pmrem = new PMREMGenerator(world.renderer);
      envs[i] = pmrem.fromScene(sc, 0.02).texture;
      pmrem.dispose();
      if (lit === i) world.scene.environment = envs[i];
    });
    tex.colorSpace = SRGBColorSpace;
    tex.wrapS = RepeatWrapping;
    tex.wrapT = ClampToEdgeWrapping;
    // sphere v runs 0 (bottom) … 1 (top); the photo covers the upper half only
    tex.repeat.set(1, 2);
    tex.offset.set(0, -1);
    const dome = new Mesh(
      geo,
      new MeshBasicMaterial({
        map: tex,
        side: BackSide,
        fog: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    dome.rotation.y = turn;
    dome.visible = i === 0;
    world.scene.add(dome);
    return dome;
  });
  const suns = photos.map((p) => {
    const el = p.sunV * (Math.PI / 2);
    return new Vector3(
      -Math.cos(p.sunU * Math.PI * 2) * Math.cos(el),
      Math.sin(el),
      Math.sin(p.sunU * Math.PI * 2) * Math.cos(el),
    ).applyAxisAngle(new Vector3(0, 1, 0), turn);
  });
  let lit = 0;
  return {
    suns,
    set(a, b, f) {
      domes.forEach((d, i) => {
        d.visible = i === a || (i === b && f > 0.001);
        // the first sky is drawn whole, the second fades in over it
        d.material.opacity = i === a ? 1 : f;
        d.renderOrder = i === a ? -3 : -2;
      });
      const want = f < 0.5 ? a : b;
      if (want !== lit) {
        lit = want;
        const e = envs[want];
        if (e) world.scene.environment = e;
      }
    },
  };
}

/* ----------------------------------------------------------------- leaves */

/**
 * Gives every leaf card of a foliage mesh one random number (attribute `aCard`, 0..1), so
 * the shader can pick which leaves blossom, turn red or fall. Cards are the connected parts of
 * the mesh. Runs once per geometry.
 */
export function cardIds(geo: BufferGeometry, seed = 5): void {
  if (geo.hasAttribute('aCard')) return;
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (x: number) => {
    let r = x;
    while (parent[r] !== r) r = parent[r] ?? r;
    while (parent[x] !== r) {
      const nx = parent[x] ?? r;
      parent[x] = r;
      x = nx;
    }
    return r;
  };
  const index = geo.getIndex();
  if (index) {
    for (let t = 0; t < index.count; t += 3) {
      const a = find(index.getX(t));
      parent[find(index.getX(t + 1))] = a;
      parent[find(index.getX(t + 2))] = a;
    }
  }
  const r = rng(seed);
  const value = new Map<number, number>();
  const card = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const root = find(i);
    let v = value.get(root);
    if (v === undefined) {
      v = r();
      value.set(root, v);
    }
    card[i] = v;
  }
  geo.setAttribute('aCard', new BufferAttribute(card, 1));
}

export interface FoliageUniforms {
  /** Share of leaves showing blossom (0..1). */
  bloom: { value: number };
  /** Young, light green (spring). */
  fresh: { value: number };
  /** Golden and red (autumn). */
  autumn: { value: number };
  /** Share of leaves already fallen (0..1). */
  loss: { value: number };
  /** Light let through the leaves (0..1). */
  lift: { value: number };
}

/**
 * Patches a leaf material (cards with `aCard`, see cardIds): blossom, spring green, autumn
 * gold and fallen leaves, all driven by the returned uniforms.
 */
export function foliage(m: MeshStandardMaterial): FoliageUniforms {
  const u: FoliageUniforms = {
    bloom: { value: 0 },
    fresh: { value: 0 },
    autumn: { value: 0 },
    loss: { value: 0 },
    lift: { value: 0.18 },
  };
  m.customProgramCacheKey = () => 'foliage';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBloom = u.bloom;
    sh.uniforms.uFresh = u.fresh;
    sh.uniforms.uAutumn = u.autumn;
    sh.uniforms.uLoss = u.loss;
    sh.uniforms.uLift = u.lift;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aCard;\nvarying float vCard;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCard = aCard;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vCard;
uniform float uBloom;
uniform float uFresh;
uniform float uAutumn;
uniform float uLoss;
uniform float uLift;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  if (vCard < uLoss) discard;
  vec3 leaf = diffuseColor.rgb;
  float l = dot(leaf, vec3(0.3, 0.55, 0.15));
  float k = fract(vCard * 7.13);
  vec3 gold = mix(vec3(1.0, 0.74, 0.2), vec3(0.96, 0.44, 0.1), k);
  gold = mix(gold, vec3(0.7, 0.34, 0.12), step(0.86, fract(vCard * 3.7)));
  leaf = mix(leaf, gold * l * 4.0, uAutumn);
  leaf = mix(leaf, leaf * vec3(1.06, 1.2, 0.72) + vec3(0.03, 0.05, 0.0), uFresh);
  diffuseColor.rgb = leaf;
  if (fract(vCard * 13.7) < uBloom) {
    // a blossom in the leaf's outline: white to pale pink, shaded like the leaf
    vec3 petal = mix(vec3(1.0, 0.95, 0.96), vec3(0.98, 0.76, 0.85), fract(vCard * 29.3));
    diffuseColor.rgb = petal * clamp(0.55 + l * 2.2, 0.6, 1.0);
  }
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        // light through the thin leaves: the shaded side of the crown does not go black
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLift;',
      );
  };
  m.needsUpdate = true;
  return u;
}

/* ------------------------------------------------------------------- snow */

export interface SnowUniforms {
  /** How much snow lies on surfaces facing up (0..1). */
  snow: { value: number };
}

/**
 * Snow on every part of `m` that faces the sky, by `u.snow`. `grain` (0..1) breaks it up into
 * patches, so a light snowfall leaves the edges and steep parts clear.
 */
export function snowy(m: MeshStandardMaterial, u: SnowUniforms, grain = 0.5, plaster?: Texture) {
  const key = `snowy-${grain}-${plaster ? 'p' : ''}`;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = u.snow;
    if (plaster) sh.uniforms.uPlaster = { value: plaster };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
vWn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWn = normalize(mat3(modelMatrix) * objectNormal);
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWp;
varying vec3 vWn;
uniform float uSnow;
${plaster ? 'uniform sampler2D uPlaster;' : ''}
float sh1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sh1(i), sh1(i + vec2(1.0, 0.0)), f.x), mix(sh1(i + vec2(0.0, 1.0)), sh1(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
${
  plaster
    ? `  vec3 w = pow(abs(normalize(vWn)), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec3 p = texture2D(uPlaster, vWp.zy * 0.45).rgb * w.x + texture2D(uPlaster, vWp.xz * 0.45).rgb * w.y + texture2D(uPlaster, vWp.xy * 0.45).rgb * w.z;
  diffuseColor.rgb *= 0.5 + 0.72 * p;`
    : ''
}
  float up = smoothstep(0.55, 0.9, normalize(vWn).y);
  float n = sn(vWp.xz * 1.7) * 0.6 + sn(vWp.xz * 6.3) * 0.4;
  float cover = up * smoothstep(0.0, 1.0, uSnow * 1.6 - n * ${grain.toFixed(2)});
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), clamp(cover, 0.0, 1.0));
}`,
      );
  };
  m.needsUpdate = true;
}

/** A plain colour helper for season tints. */
export const tint = (hex: number) => new Color(hex);
