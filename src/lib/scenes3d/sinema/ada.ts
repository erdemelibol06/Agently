/**
 * Floating islands for the realistic journeys (gercek-ada): a lawn on top, a band of soil and a
 * rock underside that narrows to a point, all from photographed textures; plus a sea of soft
 * clouds far below. Island tops are flat at y = 0 (local), so real models stand on them.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
} from 'three';
import { rng } from './kit';
import { loadTexture } from './real';

/* ------------------------------------------------------------------ noise */

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth 3D value noise in -1..1. */
function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  const n = l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
  return n * 2 - 1;
}

/** Fractal noise: a few octaves of value noise. */
export function fbm(x: number, y: number, z: number, octaves = 4): number {
  let a = 0.5;
  let f = 1;
  let s = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise(x * f, y * f, z * f);
    a *= 0.5;
    f *= 2.03;
  }
  return s;
}

/* ---------------------------------------------------------------- islands */

export interface IslandOptions {
  /** Radius of the lawn along x and z (an oval when they differ). */
  rx: number;
  rz: number;
  /** How far the rock hangs below the lawn, in metres. */
  depth: number;
  seed: number;
  /** Shadows on large screens. */
  shadows: boolean;
  /** Loose rocks hanging under the island (default 3; phones may want none). */
  loose?: number;
}

export interface Island {
  /** Place and turn this; the lawn is at y = 0. */
  group: Group;
  /** Distance from the centre to the lawn's edge in direction `a` (radians, from +x to +z). */
  edge: (a: number) => number;
  /** True when (x, z) lies on the lawn with `margin` metres to spare. */
  inside: (x: number, z: number, margin?: number) => boolean;
}

let mats: {
  grass: MeshStandardMaterial;
  soil: MeshStandardMaterial;
  rock: MeshStandardMaterial;
} | null = null;

/** The three photographed materials, shared by every island (UVs are in metres). */
function islandMaterials(base: string) {
  if (mats) return mats;
  const tex = (f: string, tile: number, color: boolean) =>
    loadTexture(`${base}/${f}.webp`, 1 / tile, color);
  const grass = new MeshStandardMaterial({
    map: tex('cim', 3, true),
    normalMap: tex('cim-n', 3, false),
    normalScale: new Vector2(0.8, 0.8),
    color: 0xb2d686,
    roughness: 0.95,
    vertexColors: true,
  });
  const soil = new MeshStandardMaterial({
    map: tex('toprak', 2.4, true),
    normalMap: tex('toprak-n', 2.4, false),
    roughness: 0.95,
    vertexColors: true,
  });
  const rock = new MeshStandardMaterial({
    map: tex('kaya', 7, true),
    normalMap: tex('kaya-n', 7, false),
    normalScale: new Vector2(1.2, 1.2),
    roughness: 0.9,
    vertexColors: true,
  });
  mats = { grass, soil, rock };
  return mats;
}

/** One floating island: lawn, soil band and a rocky cone underneath. */
export function floatingIsland(base: string, o: IslandOptions): Island {
  const group = new Group();
  const m = islandMaterials(base);
  const s = o.seed;
  const edge = (a: number) => {
    const wob =
      1 +
      0.06 * Math.sin(3 * a + s) +
      0.04 * Math.sin(5 * a + s * 2.3) +
      0.025 * Math.sin(9 * a + s * 0.7);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    // ellipse radius in direction a, then the wobble
    const r = (o.rx * o.rz) / Math.sqrt((o.rz * c) ** 2 + (o.rx * sn) ** 2);
    return r * wob;
  };
  const N = 96;

  /* lawn: polar grid, flat, the outer ring rolls down a little at the rim */
  {
    const K = 10;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= K; k++) {
      const f = k / K;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = edge(a) * f;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = f > 0.94 ? -(((f - 0.94) / 0.06) ** 2) * 0.22 : 0;
        pos.push(x, y, z);
        uv.push(x, z);
        // patches of sun-dried and lush grass
        const v = 0.86 + 0.14 * fbm(x * 0.12 + s, z * 0.12, s * 3, 3) + 0.05 * Math.random();
        col.push(v, v * (1 + 0.04 * fbm(x * 0.3, z * 0.3, s, 2)), v * 0.95);
      }
    }
    for (let k = 0; k < K; k++)
      for (let i = 0; i < N; i++) {
        const a = k * (N + 1) + i;
        const b = a + N + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const lawn = new Mesh(g, m.grass);
    lawn.receiveShadow = true;
    group.add(lawn);
  }

  /* soil band and rock: one lathe-like surface from the rim down to the tip */
  {
    const rows = 30;
    const soilRows = 4;
    const top = -0.22;
    const soilBottom = -1.5;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const ring: number[] = [];
    const R = Math.max(o.rx, o.rz);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      let y: number;
      let k: number;
      if (j <= soilRows) {
        const u = j / soilRows;
        y = top + (soilBottom - top) * u;
        k = 1 - 0.03 * u;
      } else {
        const u = (j - soilRows) / (rows - soilRows);
        y = soilBottom - o.depth * u;
        // bulging shoulders, then a long taper to a blunt point
        k = 0.97 * Math.pow(1 - u, 0.85) * (1 + 0.12 * Math.sin(u * Math.PI));
      }
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const e = edge(a);
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        // rough rock: the deeper, the more it juts in and out
        const amp = j <= soilRows ? 0.18 : 0.12 * R * Math.min(1, (j - soilRows) / 6);
        const n = fbm(cx * 2.2 + s, y * 0.18, cz * 2.2, 4);
        const ledge = j > soilRows ? 0.35 * Math.max(0, fbm(a * 3 + s, y * 0.9, 1, 2)) : 0;
        const r = Math.max(0.2, e * k + amp * n + ledge);
        pos.push(cx * r, y, cz * r);
        uv.push((a * R) / 1, y);
        // darker towards the tip, where little light reaches
        const dark = j <= soilRows ? 0.9 - 0.25 * (j / soilRows) : 0.95 - 0.5 * t ** 1.4;
        col.push(dark, dark * 0.97, dark * 0.92);
      }
      ring.push(j);
    }
    const idx: number[] = [];
    const soilIdx: number[] = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + N + 1;
        (j < soilRows ? soilIdx : idx).push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setIndex([...soilIdx, ...idx]);
    g.addGroup(0, soilIdx.length, 0);
    g.addGroup(soilIdx.length, idx.length, 1);
    g.computeVertexNormals();
    const body = new Mesh(g, [m.soil, m.rock]);
    if (o.shadows) body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
  }

  /* a few loose rocks hanging under the island */
  const r = rng(s * 13 + 1);
  for (let i = 0; i < (o.loose ?? 3); i++) {
    const g = new IcosahedronGeometry(0.8 + r() * 1.4, 2);
    const p = g.getAttribute('position');
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v);
      const y = p.getY(v);
      const z = p.getZ(v);
      const k = 1 + 0.35 * fbm(x * 1.3 + i, y * 1.3, z * 1.3 + s, 3);
      p.setXYZ(v, x * k, y * k * 1.3, z * k);
    }
    g.computeVertexNormals();
    const cg = new Float32Array(p.count * 3).fill(0.8);
    g.setAttribute('color', new BufferAttribute(cg, 3));
    const uvA = g.getAttribute('uv');
    for (let v = 0; v < uvA.count; v++) uvA.setXY(v, uvA.getX(v) * 6, uvA.getY(v) * 3);
    const rock = new Mesh(g, m.rock);
    const a = r() * Math.PI * 2;
    const d = edge(a) * (0.55 + r() * 0.35);
    rock.position.set(Math.cos(a) * d, -o.depth * (0.45 + r() * 0.5) - 3, Math.sin(a) * d);
    rock.rotation.set(r() * 3, r() * 3, r() * 3);
    group.add(rock);
  }

  return {
    group,
    edge,
    inside(x, z, margin = 0) {
      return Math.hypot(x, z) < edge(Math.atan2(z, x)) - margin;
    },
  };
}

/* ----------------------------------------------------------------- clouds */

/** A soft, lumpy cloud drawn on a canvas: many overlapping puffs, lit from above. */
function cloudTexture(seed: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(seed);
    for (let i = 0; i < 70; i++) {
      const t = r();
      const x = 40 + r() * 176;
      const y = 70 - Math.sin(((x - 40) / 176) * Math.PI) * 30 * r() + r() * 20;
      const rad = 10 + r() * 26 * Math.sin(((x - 40) / 176) * Math.PI);
      const grad = g.createRadialGradient(x, y - rad * 0.3, 0, x, y, rad);
      const lit = 0.75 + 0.25 * t;
      grad.addColorStop(0, `rgba(255,255,255,${0.35 * lit})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 128);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A tileable layer of thin cloud seen from above (alpha from fractal noise). */
function cloudLayerTexture(): CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(N, N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // tileable: noise on a torus
        const ax = (x / N) * Math.PI * 2;
        const ay = (y / N) * Math.PI * 2;
        const v = fbm(
          Math.cos(ax) * 1.6 + 5,
          Math.sin(ax) * 1.6 + Math.cos(ay) * 1.6,
          Math.sin(ay) * 1.6,
          5,
        );
        const a = Math.min(1, Math.max(0, (v + 0.08) * 2.2));
        const i = (y * N + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(a * 255);
      }
    g.putImageData(img, 0, 0);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export interface CloudSea {
  group: Group;
  /** Drifts the clouds; `tint` is the sunlit colour of their tops. */
  update: (t: number, tint?: Color) => void;
}

/**
 * Clouds far below the islands: a wide thin layer that drifts, and soft puffs near the islands
 * for depth. `count` puffs within `spread` metres of the centre.
 */
export function cloudSea(y: number, spread: number, count: number): CloudSea {
  const group = new Group();
  const layerTex = cloudLayerTexture();
  layerTex.repeat.set(6, 6);
  const layerMat = new MeshBasicMaterial({
    map: layerTex,
    color: 0xf3d6b8,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: DoubleSide,
  });
  const layer = new Mesh(new PlaneGeometry(spread * 6, spread * 6), layerMat);
  layer.rotation.x = -Math.PI / 2;
  layer.position.y = y;
  group.add(layer);
  const layer2Mat = layerMat.clone();
  layer2Mat.opacity = 0.55;
  const layer2 = new Mesh(layer.geometry, layer2Mat);
  layer2.rotation.x = -Math.PI / 2;
  layer2.rotation.z = 0.7;
  layer2.position.y = y - 14;
  group.add(layer2);

  const textures = [cloudTexture(3), cloudTexture(7), cloudTexture(11)];
  const r = rng(42);
  const puffs: { s: Sprite; x: number; z: number; v: number }[] = [];
  for (let i = 0; i < count; i++) {
    const mat = new SpriteMaterial({
      map: textures[i % 3] ?? null,
      color: 0xffe2c4,
      transparent: true,
      opacity: 0.75 + r() * 0.2,
      depthWrite: false,
    });
    const s = new Sprite(mat);
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * spread;
    const w = 40 + r() * 70;
    s.scale.set(w, w * 0.45, 1);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    s.position.set(x, y + 6 + r() * 14, z);
    group.add(s);
    puffs.push({ s, x, z, v: 0.4 + r() * 0.6 });
  }
  const tmp = new Color();
  return {
    group,
    update(t, tint) {
      layerTex.offset.set(t * 0.0015, t * 0.0008);
      for (const p of puffs) p.s.position.x = p.x + Math.sin(t * 0.01 * p.v) * 6;
      if (tint) {
        layerMat.color.copy(tint);
        layer2Mat.color.copy(tmp.copy(tint).multiplyScalar(0.85));
        for (const p of puffs) p.s.material.color.copy(tint);
      }
    },
  };
}

/** The sun's direction for an equirectangular sky photo: `u`, `v` of the sun in the image. */
export function sunFromPhoto(u: number, v: number, turn = 0): Vector3 {
  const phi = (u - 0.5) * Math.PI * 2;
  const el = (v - 0.5) * Math.PI;
  return new Vector3(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el))
    .applyAxisAngle(new Vector3(0, 1, 0), -turn)
    .normalize();
}
