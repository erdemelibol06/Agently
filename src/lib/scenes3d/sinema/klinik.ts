/**
 * Interiors for the realistic journeys (gercek-*): real furniture models dropped in at a given
 * size, photographed surfaces measured in metres, soft contact shadows and a photographed sky
 * that also lights the scene. Used by gercek-saglik; nothing here changes the night scenes.
 */
import {
  AnimationMixer,
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  EquirectangularReflectionMapping,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { World } from './kit';
import { loadModel, type RealPerson } from './real';

/* ------------------------------------------------------------------ props */

export interface PropSize {
  /** Target height in metres … */
  h?: number;
  /** … or target length (largest horizontal side). */
  w?: number;
}

const prepared = new Set<string>();

/**
 * A real model scaled to `size`, standing on y = 0 and centred on x/z. The group exists at
 * once; the model drops in when its file arrives. `prep` runs once per file (material tweaks).
 */
export function prop(
  base: string,
  file: string,
  size: PropSize,
  prep?: (model: Object3D) => void,
  shadows = false,
): Group {
  const group = new Group();
  const url = `${base}/${file}.glb`;
  void loadModel(url).then((gltf) => {
    if (prep && !prepared.has(url)) {
      prepared.add(url);
      prep(gltf.scene);
    }
    const model = gltf.scene.clone(true);
    const box = new Box3().setFromObject(model, true);
    const s = box.getSize(new Vector3());
    const k = size.h ? size.h / (s.y || 1) : (size.w ?? 1) / (Math.max(s.x, s.z) || 1);
    model.scale.multiplyScalar(k);
    const c = box.getCenter(new Vector3());
    model.position.set(-c.x * k, -box.min.y * k, -c.z * k);
    if (shadows)
      model.traverse((o) => {
        if (o instanceof Mesh) o.castShadow = true;
      });
    group.add(model);
  });
  return group;
}

/* --------------------------------------------------------------- surfaces */

const loader = new TextureLoader();
const images = new Map<string, { tex: Texture; ready: boolean; copies: Texture[] }>();

/** One download per file; every copy keeps its own repeat and updates when the image lands. */
function tiled(url: string, color: boolean, repeat: number, turn: boolean): Texture {
  let e = images.get(url);
  if (!e) {
    const copies: Texture[] = [];
    const entry = {
      tex: loader.load(url, () => {
        entry.ready = true;
        for (const c of copies) c.needsUpdate = true;
      }),
      ready: false,
      copies,
    };
    images.set(url, entry);
    e = entry;
  }
  const c = e.tex.clone();
  c.wrapS = c.wrapT = RepeatWrapping;
  c.repeat.set(repeat, repeat);
  c.anisotropy = 8;
  if (turn) {
    c.center.set(0.5, 0.5);
    c.rotation = Math.PI / 2;
  }
  if (color) c.colorSpace = SRGBColorSpace;
  if (e.ready) c.needsUpdate = true;
  else e.copies.push(c);
  return c;
}

export interface SurfaceOptions {
  /** Colour map in the design's m/ folder, e.g. 'siva' for m/siva.webp. */
  map: string;
  /** Normal map, e.g. 'siva-n'. */
  normal?: string;
  /** Size of one image on the surface, in metres (geometry UVs are in metres). */
  tile: number;
  color?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  /** Turn the image a quarter: planks along the other axis. */
  turn?: boolean;
}

/** A photographed surface (plaster, stone, wood, grass) whose UVs are in metres. */
export function surface(base: string, o: SurfaceOptions): MeshStandardMaterial {
  const r = 1 / o.tile;
  const turn = o.turn ?? false;
  const m = new MeshStandardMaterial({
    map: tiled(`${base}/${o.map}.webp`, true, r, turn),
    color: o.color ?? 0xffffff,
    roughness: o.roughness ?? 0.8,
    metalness: o.metalness ?? 0,
  });
  if (o.normal) {
    m.normalMap = tiled(`${base}/${o.normal}.webp`, false, r, turn);
    const k = o.normalScale ?? 1;
    m.normalScale = new Vector2(k, k);
  }
  return m;
}

/** A box whose UVs are in metres on every face, so photographed surfaces keep their scale. */
export function slab(
  w: number,
  h: number,
  d: number,
  m: Material | Material[],
  x = 0,
  y = 0,
  z = 0,
): Mesh {
  const g = new BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  // faces: +x, -x, +y, -y, +z, -z (4 vertices each)
  const span = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su = 1, sv = 1] = span[f] ?? [];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  }
  uv.needsUpdate = true;
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  return mesh;
}

/* ---------------------------------------------------------------- shadows */

let blobM: MeshBasicMaterial | null = null;
/** A soft dark patch on the floor under furniture and people: they stand instead of float. */
export function contactShadow(w: number, d: number, strength = 0.55): Mesh {
  if (!blobM) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      r.addColorStop(0, 'rgba(0,0,0,1)');
      r.addColorStop(0.55, 'rgba(0,0,0,0.55)');
      r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    }
    blobM = new MeshBasicMaterial({
      map: new CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      opacity: 1,
    });
  }
  const m = blobM.clone();
  m.opacity = strength;
  const p = new Mesh(new PlaneGeometry(w, d), m);
  p.rotation.x = -Math.PI / 2;
  p.renderOrder = 1;
  return p;
}

/* -------------------------------------------------------------------- sky */

/**
 * A photographed sky as background and as the light that falls on every surface (reflections
 * on glass and steel included). `turn` spins it so the sun sits where the scene wants it.
 */
export function photoSky(world: World, url: string, turn: number, light = 0.6) {
  const { scene, renderer } = world;
  scene.backgroundRotation.y = turn;
  scene.environmentRotation.y = turn;
  scene.environmentIntensity = light;
  loader.load(url, (t) => {
    t.mapping = EquirectangularReflectionMapping;
    t.colorSpace = SRGBColorSpace;
    scene.background = t;
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(t).texture;
    pmrem.dispose();
  });
}

/* ----------------------------------------------------------------- people */

/**
 * A second walking person from the same file as realPerson: the skinned model is cloned, so
 * two people can share one download. About 1.78 m tall, facing +x; `shade` darkens clothes.
 */
export function walker(
  base: string,
  file: string,
  shade = 1,
): RealPerson & { hold: (t: number) => void } {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = cloneSkinned(gltf.scene);
    body.scale.setScalar(1);
    const box = new Box3().setFromObject(body);
    body.scale.setScalar(1.78 / (box.getSize(new Vector3()).y || 1));
    const inner = new Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        const m = (o.material as MeshStandardMaterial).clone();
        m.color.multiplyScalar(shade);
        o.material = m;
        o.frustumCulled = false;
      }
    });
    group.add(inner);
    const clip = gltf.animations[0];
    if (clip) {
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
    }
  });
  return {
    group,
    walk(dt, speed) {
      mixer?.update(dt * speed);
    },
    hold(t: number) {
      mixer?.setTime(t);
    },
  };
}

/**
 * Breaks the visible repeat of a tiled ground texture: a soft, large-scale patchwork of
 * lighter, darker and drier areas, computed from the world position in the shader.
 */
export function vary(m: MeshStandardMaterial, scale = 0.05, amount = 0.22, dry = 0x8a7c48): void {
  const tint = new Color(dry);
  const t = `vec3(${tint.r.toFixed(3)}, ${tint.g.toFixed(3)}, ${tint.b.toFixed(3)})`;
  m.customProgramCacheKey = () => `vary-${scale}-${amount}-${dry}`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWxz;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWxz = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vWxz;
float vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vh(i), vh(i + vec2(1.0, 0.0)), f.x), mix(vh(i + vec2(0.0, 1.0)), vh(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float n = vn(vWxz * ${scale.toFixed(4)}) * 0.6 + vn(vWxz * ${(scale * 3.7).toFixed(4)}) * 0.4;
  float d = smoothstep(0.55, 0.85, vn(vWxz * ${(scale * 1.6).toFixed(4)} + 17.0));
  diffuseColor.rgb *= mix(1.0 - ${amount.toFixed(3)}, 1.0 + ${(amount * 0.6).toFixed(3)}, n);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${t} * 1.6, d * 0.45);
}`,
      );
  };
}

/** Lettering drawn on a canvas, for lit signs. A plane facing +z, readable from the front only. */
export function lettering(
  text: string,
  height: number,
  color = '#ffffff',
  weight = 700,
): { mesh: Mesh; material: MeshStandardMaterial } {
  const c = document.createElement('canvas');
  const px = 128;
  const ctx = c.getContext('2d');
  const font = `${weight} ${px}px "Reddit Sans", "Helvetica Neue", Arial, sans-serif`;
  let w = px * text.length;
  if (ctx) {
    ctx.font = font;
    w = Math.ceil(ctx.measureText(text).width * 1.15 + px * 0.2);
  }
  c.width = w;
  c.height = Math.ceil(px * 1.25);
  const draw = () => {
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    g.font = font;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, c.height / 2 + px * 0.04, w * 0.96);
  };
  draw();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  // redraw in the page's own typeface once it has arrived
  void document.fonts.load(font).then(() => {
    draw();
    tex.needsUpdate = true;
  });
  const material = new MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    transparent: true,
    alphaTest: 0.3,
    roughness: 0.6,
  });
  const mesh = new Mesh(new PlaneGeometry((height * c.width) / c.height, height), material);
  return { mesh, material };
}
