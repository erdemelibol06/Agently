/**
 * Özel sağlık, realistic take at blue hour ("Gerçek Ağ"): the Işık Ağı story over a real city.
 * A night flight over a street grid of apartment blocks with green courtyards and hills of
 * lights on the horizon → thin lines of blue light link private hospitals and clinics into one
 * network → the camera comes down to a modern private hospital and looks in floor by floor:
 * a patient room (inpatient), a consultation room with a doctor (outpatient), the lobby with
 * its check-up desk → it rises again over the whole network.
 * Stations: 0 opening, 1 network, 2 inpatient, 3 outpatient, 4 check-up, 5 closing.
 */
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  Quaternion,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import { box, bump, glowMat, Journey, type Key, lerp, PointLight, rng, seg } from '../sinema/kit';
import { type BuildingSpec, city } from '../sinema/kent';
import { contactShadow, lettering, photoSky, prop, slab, surface } from '../sinema/klinik';
import { bookRows } from '../sinema/esya';
import { addBloom, glow, loadModel, modelBase, type RealCar, realCar } from '../sinema/real';
import { cinema } from '../sinema/run';

/** Main hospital: a three-storey glass front (x ±12, z ±6), the ward tower behind it. */
const W = 24;
const D = 12;
const FH = 4.2;
const FRONT = D / 2 + 0.3;
/** Street grid: one block every 56 m, roads on the lines between blocks. */
const P = 56;
const HALF = 21.5;

/**
 * Light plaster colours of Turkish apartment blocks (cream, off-white, peach, pale yellow, pale
 * grey, sand). The kit's own plaster is a terracotta render, so the factors lift green and blue.
 */
const TINTS = [
  [1.6, 3.1, 4.3],
  [1.7, 3.5, 5.8],
  [1.7, 2.75, 3.9],
  [1.68, 3.2, 3.5],
  [1.42, 3.1, 5.65],
  [1.55, 2.75, 3.7],
] as const;

/** Makes a model's lamp shade glow (pendant globes). */
const glowing = (pattern: RegExp, color: number, strength: number) => (o: Object3D) => {
  o.traverse((c) => {
    if (!(c instanceof Mesh)) return;
    const m = c.material as MeshStandardMaterial;
    if (pattern.test(m.name)) {
      m.emissive.setHex(color);
      m.emissiveIntensity = strength;
    }
  });
};

/** Satin, not glossy: the bed's plastic and painted metal. */
const matte = (o: Object3D) => {
  o.traverse((c) => {
    if (!(c instanceof Mesh)) return;
    const m = c.material as MeshStandardMaterial;
    m.roughness = Math.max(m.roughness, 0.68);
    m.metalness = Math.min(m.metalness, 0.15);
    m.roughnessMap = null;
    m.metalnessMap = null;
    m.normalMap = null;
    m.envMapIntensity = 0.4;
    if (m instanceof MeshPhysicalMaterial) {
      m.clearcoat = 0;
      m.sheen = 0;
      m.specularIntensity = 0.3;
    }
    m.needsUpdate = true;
    // the moulded beige shell with its bulky ends goes; thin panels are built below
    if (m.name === 'Material.007') c.visible = false;
  });
};

/* -------------------------------------------------------------- glass */

/**
 * A night curtain wall: 8 bays × 8 floors of glass, aluminium mullions and floor bands; some
 * offices and wards still lit (warm or cool white), others dark. Colour and light maps.
 */
function curtainWall(seed: number, lit: number): { map: CanvasTexture; glow: CanvasTexture } {
  const r = rng(seed);
  const S = 512;
  const bay = S / 16;
  const fl = S / 8;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c;
  };
  const a = mk();
  const b = mk();
  const g = a.getContext('2d');
  const e = b.getContext('2d');
  if (g && e) {
    e.fillStyle = '#000';
    e.fillRect(0, 0, S, S);
    // rooms of two to four bays share one light
    let left = 0;
    let on = false;
    let warm = true;
    let k = 1;
    for (let f = 0; f < 8; f++)
      for (let i = 0; i < 16; i++) {
        const x = i * bay;
        const y = f * fl;
        if (left <= 0 || i === 0) {
          left = 2 + Math.floor(r() * 3);
          on = r() < lit;
          warm = r() < 0.55;
          k = 0.55 + r() * 0.45;
        }
        left--;
        // dark tinted glass reflecting the dusk sky, lighter at the top of each pane
        const grad = g.createLinearGradient(0, y, 0, y + fl);
        grad.addColorStop(0, '#3b4a66');
        grad.addColorStop(1, '#1a2233');
        g.fillStyle = grad;
        g.fillRect(x, y, bay, fl);
        if (on) {
          const col = warm ? '255,226,184' : '226,238,255';
          const lg = e.createLinearGradient(0, y + fl * 0.18, 0, y + fl);
          lg.addColorStop(0, `rgba(${col},${k})`);
          lg.addColorStop(1, `rgba(${col},${k * 0.45})`);
          e.fillStyle = lg;
          e.fillRect(x + 2, y + fl * 0.18, bay - 4, fl * 0.82 - 2);
          // ceiling light strip and a desk or bed silhouette
          e.fillStyle = 'rgba(255,255,255,1)';
          e.fillRect(x + bay * 0.2, y + fl * 0.2, bay * 0.6, 2);
          e.fillStyle = 'rgba(0,0,0,0.55)';
          e.fillRect(x + bay * (0.15 + r() * 0.3), y + fl * 0.72, bay * 0.35, fl * 0.2);
          g.fillStyle = `rgba(${col},0.35)`;
          g.fillRect(x + 2, y + fl * 0.18, bay - 4, fl * 0.82 - 2);
        }
      }
    // spandrels at the floor lines and mullions
    g.fillStyle = '#2a2f37';
    e.fillStyle = '#000';
    for (let f = 0; f < 8; f++) {
      g.fillRect(0, f * fl, S, fl * 0.16);
      e.fillRect(0, f * fl, S, fl * 0.16);
    }
    g.fillStyle = '#8c939b';
    for (let i = 0; i <= 16; i++) g.fillRect(i * bay - 1, 0, i % 2 ? 1.5 : 3, S);
  }
  const t = (c: HTMLCanvasElement, color: boolean) => {
    const x = new CanvasTexture(c);
    x.wrapS = x.wrapT = RepeatWrapping;
    x.anisotropy = 4;
    if (color) x.colorSpace = SRGBColorSpace;
    return x;
  };
  return { map: t(a, true), glow: t(b, true) };
}

/** A box whose side UVs repeat the curtain wall: one image is 12 m wide and 8 storeys high. */
function glassBox(w: number, h: number, d: number, m: Material, top: Material, storey = 3.6): Mesh {
  const geo = new BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv');
  const span = [
    [d, h],
    [d, h],
    [0, 0],
    [0, 0],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su = 1, sv = 1] = span[f] ?? [];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * su) / 12, (uv.getY(i) * sv) / (8 * storey));
    }
  }
  uv.needsUpdate = true;
  return new Mesh(geo, [m, m, top, top, m, m]);
}

/** The hospital sign: a blue square with a white H, facing +z. */
function hSign(size: number, frame: Material): { group: Group; mats: MeshStandardMaterial[] } {
  const g = new Group();
  const blue = glowMat(0x1c5cc8, 0.9);
  const white = glowMat(0xffffff, 1.3);
  const k = size / 3.1;
  g.add(box(size + 0.4 * k, size + 0.4 * k, 0.35 * k, frame, 0, 0, -0.05 * k));
  g.add(box(size, size, 0.06 * k, blue, 0, 0, 0.15 * k));
  g.add(
    box(0.5 * k, 2.2 * k, 0.05 * k, white, -0.68 * k, 0, 0.2 * k),
    box(0.5 * k, 2.2 * k, 0.05 * k, white, 0.68 * k, 0, 0.2 * k),
    box(0.9 * k, 0.46 * k, 0.05 * k, white, 0, 0, 0.2 * k),
  );
  return { group: g, mats: [blue, white] };
}

/* -------------------------------------------------------------- roofs */

/** Clay roof tiles in rows, for the hipped roofs of the apartment blocks. */
function tileTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = rng(31);
  if (g) {
    g.fillStyle = '#a4563c';
    g.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 8; row++) {
      const y = row * 16;
      for (let i = 0; i < 6; i++) {
        const x = i * 22 + (row % 2) * 11;
        const k = 0.85 + r() * 0.3;
        g.fillStyle = `rgb(${Math.round(168 * k)},${Math.round(88 * k)},${Math.round(60 * k)})`;
        g.fillRect(x + 1, y + 1, 20, 13);
        g.fillRect(x - 131, y + 1, 20, 13);
      }
      // the shadow under each row of tiles
      g.fillStyle = 'rgba(40,14,8,0.55)';
      g.fillRect(0, y + 13, 128, 3);
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Hipped clay-tile roofs on most of the apartment blocks (some keep a flat roof), all in one
 * mesh: the roof line of a Turkish neighbourhood seen from above.
 */
function hipRoofs(list: BuildingSpec[], seed: number): Mesh {
  const r = rng(seed);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const tints = [
    [1, 1, 1],
    [0.86, 0.8, 0.78],
    [1.05, 0.92, 0.82],
    [0.72, 0.7, 0.7],
  ];
  let flip = false;
  const tri = (
    a: number[],
    b: number[],
    c: number[],
    ua: number[],
    ub: number[],
    uc: number[],
    t: number[],
  ) => {
    // swapping x and z mirrors the roof: keep the faces turned outwards
    if (flip) {
      pos.push(...a, ...c, ...b);
      uv.push(...ua, ...uc, ...ub);
    } else {
      pos.push(...a, ...b, ...c);
      uv.push(...ua, ...ub, ...uc);
    }
    for (let k = 0; k < 3; k++) col.push(...t);
  };
  for (const b of list) {
    if (r() < 0.18) continue;
    const t = tints[Math.floor(r() * tints.length)] ?? [1, 1, 1];
    const o = 0.35;
    const along = b.nx >= b.nz;
    flip = !along;
    const L = (along ? b.nx : b.nz) * 3 + 2 * o;
    const S = (along ? b.nz : b.nx) * 3 + 2 * o;
    const y = b.floors * 3 + 0.4;
    const rise = (S / 2) * 0.55;
    const ridge = Math.max(0, L / 2 - S / 2);
    const slope = Math.hypot(S / 2, rise);
    // local frame: a along the ridge, c across; turned into x/z
    const P3 = (a: number, h: number, c: number) =>
      along ? [b.x + a, y + h, b.z + c] : [b.x + c, y + h, b.z + a];
    const e0 = P3(-L / 2, 0, -S / 2);
    const e1 = P3(L / 2, 0, -S / 2);
    const e2 = P3(L / 2, 0, S / 2);
    const e3 = P3(-L / 2, 0, S / 2);
    const r0 = P3(-ridge, rise, 0);
    const r1 = P3(ridge, rise, 0);
    const U = 2.4;
    const V = 2.8;
    // the two long slopes
    tri(e3, e2, r1, [0, 0], [L / U, 0], [(L / 2 + ridge) / U, slope / V], t);
    tri(e3, r1, r0, [0, 0], [(L / 2 + ridge) / U, slope / V], [(L / 2 - ridge) / U, slope / V], t);
    tri(e1, e0, r0, [0, 0], [L / U, 0], [(L / 2 + ridge) / U, slope / V], t);
    tri(e1, r0, r1, [0, 0], [(L / 2 + ridge) / U, slope / V], [(L / 2 - ridge) / U, slope / V], t);
    // the hipped ends
    const end = Math.hypot(L / 2 - ridge, rise);
    tri(e0, e3, r0, [0, 0], [S / U, 0], [S / 2 / U, end / V], t);
    tri(e2, e1, r1, [0, 0], [S / U, 0], [S / 2 / U, end / V], t);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return new Mesh(
    geo,
    new MeshStandardMaterial({ map: tileTexture(), vertexColors: true, roughness: 0.85 }),
  );
}

/* -------------------------------------------------------------- hills */

/** Smooth 1D noise around a circle. */
function ringNoise(seed: number) {
  const r = rng(seed);
  const F = [2, 3, 5, 7, 11, 17, 23, 37, 53, 71, 97];
  const A = [1, 0.7, 0.5, 0.35, 0.22, 0.12, 0.07, 0.05, 0.035, 0.025, 0.018];
  const waves = F.map((f, i) => ({ f, a: A[i] ?? 0.02, p: r() * Math.PI * 2 }));
  const total = waves.reduce((s, w) => s + w.a, 0);
  return (t: number) =>
    0.5 + waves.reduce((s, w) => s + w.a * Math.sin(w.f * t + w.p), 0) / (2 * total);
}

/** A ring of hills around the city: inner foot, crest, outer foot. */
function ridge(r0: number, r1: number, hMax: number, color: number, seed: number) {
  const n = ringNoise(seed);
  const N = 720;
  const pos: number[] = [];
  const idx: number[] = [];
  const crest: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const h = hMax * (0.35 + 0.65 * n(t));
    crest.push(h);
    const c = Math.cos(t);
    const s = Math.sin(t);
    const rc = lerp(r0, r1, 0.45);
    pos.push(c * r0, -2, s * r0, c * rc, h, s * rc, c * r1, h * 0.55, s * r1);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    idx.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, new MeshStandardMaterial({ color, roughness: 1 }));
  return { mesh, height: (t: number) => hMax * (0.35 + 0.65 * n(t)), r0, r1 };
}

let dotTex: CanvasTexture | null = null;
/** A small round light for Points. */
function dot(): CanvasTexture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.8)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  }
  dotTex = new CanvasTexture(c);
  return dotTex;
}

/** Many small lights in one draw call (street lamps, houses on the hills). */
function lights(pts: number[], cols: number[], size: number, strength = 1): Points {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  const m = new PointsMaterial({
    size,
    map: dot(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    sizeAttenuation: true,
    color: new Color(strength, strength, strength),
  });
  return new Points(geo, m);
}

/* ------------------------------------------------------------- forest */

/** Instanced copies of one tree model: [x, z, height, turn]. Two draw calls for any number. */
function forest(url: string, spots: [number, number, number, number][], shadows: boolean): Group {
  const group = new Group();
  void loadModel(url).then((gltf) => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const bb = new Box3().setFromObject(root, true);
    const size = bb.getSize(new Vector3());
    const c = bb.getCenter(new Vector3());
    const norm = new Matrix4().makeTranslation(-c.x, -bb.min.y, -c.z);
    const parts: { geo: Mesh['geometry']; mat: Material; m: Matrix4 }[] = [];
    root.traverse((o) => {
      if (o instanceof Mesh)
        parts.push({
          geo: o.geometry as Mesh['geometry'],
          mat: o.material as Material,
          m: o.matrixWorld.clone(),
        });
    });
    const up = new Vector3(0, 1, 0);
    const m = new Matrix4();
    for (const p of parts) {
      const im = new InstancedMesh(p.geo, p.mat, spots.length);
      spots.forEach(([x, z, h, turn], i) => {
        const k = h / (size.y || 1);
        m.compose(
          new Vector3(x, 0, z),
          new Quaternion().setFromAxisAngle(up, turn),
          new Vector3(k, k, k),
        )
          .multiply(norm)
          .multiply(p.m);
        im.setMatrixAt(i, m);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = shadows;
      group.add(im);
    }
  });
  return group;
}

/** One slab per block, instanced; UVs in metres so the texture keeps its scale. */
function blockSlabs(
  w: number,
  h: number,
  centres: [number, number][],
  y: number,
  m: Material,
  tile: number,
): InstancedMesh {
  const geo = new BoxGeometry(w, h, w);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * w) / tile);
  uv.needsUpdate = true;
  const im = new InstancedMesh(geo, m, centres.length);
  const t = new Matrix4();
  centres.forEach(([x, z], i) => im.setMatrixAt(i, t.makeTranslation(x, y, z)));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.receiveShadow = true;
  return im;
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-ozel-saglik');
  return cinema(env, { bg: 0x2a2f48, fog: [160, 1100], exposure: 1.12, fov: 40 }, (world) => {
    const { scene, camera, renderer, small } = world;
    camera.far = 2400;
    camera.updateProjectionMatrix();
    photoSky(world, `${BASE}/gok.webp`, 1.2, 1.1);
    scene.fog = new Fog(0x4a4866, 200, 1250);
    addBloom(world, small ? 0.28 : 0.34, 0.4, 0.95);
    const shadows = false;

    const hemi = new HemisphereLight(0x93a3d6, 0x3a3440, 1.5);
    const dusk = new DirectionalLight(0xffc2a8, 0.35);
    dusk.position.set(-40, 60, -200);
    const moon = new DirectionalLight(0x9fb2ff, 0.55);
    moon.position.set(120, 140, 160);
    scene.add(hemi, dusk, moon);

    /* --------------------------------------------------------- surfaces */
    const S = (o: Parameters<typeof surface>[1]) => surface(BASE, o);
    const lawn = S({ map: 'cim', tile: 4, color: 0x8ea27c, roughness: 0.95 });
    const paver = S({
      map: 'parke',
      normal: 'parke-n',
      tile: 1.6,
      color: 0xb9b6b0,
      roughness: 0.85,
    });
    const stone = S({ map: 'siva', normal: 'siva-n', tile: 2.5, color: 0xf3f0ea, roughness: 0.75 });
    const stoneFloor = S({
      map: 'tas',
      normal: 'tas-n',
      tile: 2.4,
      color: 0xfffaf2,
      roughness: 0.5,
    });
    const plaster = S({ map: 'siva', normal: 'siva-n', tile: 3, roughness: 0.9 });
    const ceiling = S({ map: 'siva', tile: 4, color: 0xfaf7f2, roughness: 0.95 });
    // light bounced off the floors: ceilings are never black in a lit room
    ceiling.emissive.setHex(0x4a4640);
    ceiling.emissiveIntensity = 0.6;
    const wood = S({ map: 'laminat', normal: 'laminat-n', tile: 2.2, roughness: 0.8 });
    const oak = S({ map: 'mese', tile: 1.2, roughness: 0.72, turn: true });
    const road = S({ map: 'asfalt', normal: 'asfalt-n', tile: 7, color: 0x7a7c82, roughness: 0.7 });
    const alu = new MeshStandardMaterial({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 });
    const darkAlu = new MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.4, metalness: 0.8 });
    const solid = new MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.55 });
    const roof = new MeshStandardMaterial({ color: 0x3a3b3e, roughness: 0.95 });

    const add = (...o: Object3D[]) => {
      for (const x of o) scene.add(x);
    };
    const put = (o: Object3D, x: number, y: number, z: number, ry = 0, shadow = 0) => {
      o.position.set(x, y, z);
      o.rotation.y = ry;
      scene.add(o);
      if (shadow > 0) {
        const s = contactShadow(shadow, shadow, 0.45);
        s.position.set(x, y + 0.012, z);
        scene.add(s);
      }
      return o;
    };

    /* ------------------------------------------------------------ the grid */
    const NI = small ? 4 : 6;
    const NJ0 = small ? -7 : -9;
    const NJ1 = 2;
    // the ground under the whole city is asphalt; blocks sit on it as kerbed islands
    const cityW = (NI * 2 + 1) * P;
    const cityD = (NJ1 - NJ0 + 1) * P;
    const cz0 = ((NJ0 + NJ1) / 2) * P;
    add(slab(cityW, 0.1, cityD, road, 0, -0.05, cz0));
    // beyond the grid: dark built-up land up to the hills
    const outer = new Mesh(
      new PlaneGeometry(3000, 3000),
      new MeshStandardMaterial({ color: 0x1c1f26, roughness: 1 }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.12;
    scene.add(outer);

    /** Blocks that hold a hospital or clinic of the network, instead of flats. */
    interface Node {
      i: number;
      j: number;
      kind: 'hastane' | 'klinik';
      floors: number;
    }
    const NODES: Node[] = [
      { i: 2, j: -1, kind: 'hastane', floors: 9 },
      { i: -2, j: -2, kind: 'hastane', floors: 11 },
      { i: 1, j: -4, kind: 'hastane', floors: 10 },
      { i: 4, j: -3, kind: 'hastane', floors: 8 },
      { i: -1, j: -1, kind: 'klinik', floors: 4 },
      { i: -4, j: -4, kind: 'klinik', floors: 4 },
      { i: 3, j: -6, kind: 'klinik', floors: 5 },
      { i: -3, j: 1, kind: 'klinik', floors: 3 },
      { i: -1, j: -7, kind: 'hastane', floors: 12 },
    ];
    const nodeAt = (i: number, j: number) => NODES.find((n) => n.i === i && n.j === j);

    const blocks: [number, number][] = [];
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    const trees: [number, number, number, number][] = [];
    const tr = rng(17);
    let style = 0;
    const NEAR = small ? 1 : 2;
    for (let i = -NI; i <= NI; i++)
      for (let j = NJ0; j <= NJ1; j++) {
        const cx = i * P;
        const cz = j * P;
        blocks.push([cx, cz]);
        if (i === 0 && j === 0) continue;
        if (i === 0 && j === 1) {
          // a small park in front of the hospital: open sky for the camera's descent
          for (let k = 0; k < (small ? 6 : 14); k++)
            trees.push([cx - 17 + tr() * 34, cz - 17 + tr() * 34, 7 + tr() * 4, tr() * 6]);
          continue;
        }
        if (nodeAt(i, j)) {
          // a few trees around the hospital's own grounds
          for (let k = 0; k < 6; k++)
            trees.push([cx + (tr() - 0.5) * 36, cz + (k % 2 ? 17 : -17), 7 + tr() * 3, tr() * 6]);
          continue;
        }
        const isNear = Math.abs(i) <= NEAR && j >= -NEAR - 1 && j <= 1;
        const list = isNear ? near : far;
        // flats in two rows along the streets, set back behind front gardens, one more on a side
        const fl = () => 5 + Math.floor(tr() * 4);
        const wa = 4 + Math.floor(tr() * 2);
        const wb = 4 + Math.floor(tr() * 2);
        for (const sz of [1, -1]) {
          list.push({
            x: cx - 10.5,
            z: cz + sz * 14,
            nx: wa,
            nz: 4,
            floors: fl(),
            style: style++,
            homes: true,
          });
          list.push({
            x: cx + 10.5,
            z: cz + sz * 14,
            nx: wb,
            nz: 4,
            floors: fl(),
            style: style++,
            homes: true,
          });
        }
        if (tr() < 0.5)
          list.push({ x: cx + 15, z: cz, nx: 4, nz: 4, floors: fl(), style: style++, homes: true });
        // the green courtyard between the rows
        const n = small ? 2 : 4;
        for (let k = 0; k < n; k++)
          trees.push([cx - 14 + tr() * 20, cz - 4 + tr() * 8, 7 + tr() * 4, tr() * 6]);
        // and street trees in the front gardens
        if (!small && isNear)
          for (const x of [-18, -2.5, 2.5, 18])
            trees.push([cx + x, cz + 20.2, 6 + tr() * 2, tr() * 6]);
      }
    // kerbed blocks: paver pavement around a lawn
    add(blockSlabs(P - 9, 0.16, blocks, 0.08, paver, 1.6));
    add(blockSlabs(HALF * 2 - 3, 0.1, blocks, 0.12, lawn, 4));
    // lane markings: dashed centre lines on every street
    const dash = new MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.7 });
    const dashes: Matrix4[] = [];
    for (let i = -NI; i < NI; i++)
      for (let z = NJ0 * P - P / 2; z < NJ1 * P + P / 2; z += 7)
        dashes.push(
          new Matrix4().compose(
            new Vector3(i * P + P / 2, 0.02, z),
            new Quaternion(),
            new Vector3(0.15, 0.02, 3),
          ),
        );
    for (let j = NJ0; j < NJ1; j++)
      for (let x = -NI * P - P / 2; x < NI * P + P / 2; x += 7)
        dashes.push(
          new Matrix4().compose(
            new Vector3(x, 0.02, j * P + P / 2),
            new Quaternion(),
            new Vector3(3, 0.02, 0.15),
          ),
        );
    const dm = new InstancedMesh(new BoxGeometry(1, 1, 1), dash, dashes.length);
    dashes.forEach((m, k) => dm.setMatrixAt(k, m));
    dm.instanceMatrix.needsUpdate = true;
    dm.computeBoundingSphere();
    scene.add(dm);

    // street lamps along every pavement: their light pools are what the city looks like at night
    const lampPts: number[] = [];
    const lampCol: number[] = [];
    const warm = [1, 0.72, 0.42];
    const cool = [0.85, 0.9, 1];
    for (let i = -NI; i < NI; i++)
      for (let z = NJ0 * P - P / 2; z < NJ1 * P + P / 2; z += 24)
        for (const side of [-1, 1]) {
          lampPts.push(i * P + P / 2 + side * 5.3, 7.4, z + (side > 0 ? 12 : 0));
          lampCol.push(...(Math.abs(i) < 3 ? cool : warm));
        }
    for (let j = NJ0; j < NJ1; j++)
      for (let x = -NI * P - P / 2; x < NI * P + P / 2; x += 24)
        for (const side of [-1, 1]) {
          lampPts.push(x + (side > 0 ? 12 : 0), 7.4, j * P + P / 2 + side * 5.3);
          lampCol.push(...(j > -3 ? cool : warm));
        }
    scene.add(lights(lampPts, lampCol, 1.15, 0.8));
    // the poles under the lamp heads, so the lights do not float
    {
      const n = lampPts.length / 3;
      const pole = new InstancedMesh(
        new CylinderGeometry(0.09, 0.13, 7.4, 6),
        new MeshStandardMaterial({ color: 0x3a3c42, roughness: 0.6, metalness: 0.4 }),
        n,
      );
      for (let k = 0; k < n; k++)
        pole.setMatrixAt(
          k,
          new Matrix4().makeTranslation(lampPts[k * 3] ?? 0, 3.7, lampPts[k * 3 + 2] ?? 0),
        );
      pole.instanceMatrix.needsUpdate = true;
      pole.computeBoundingSphere();
      scene.add(pole);
    }
    // pools of light on the road under the lamps
    const poolM = new MeshBasicMaterial({
      map: dot(),
      color: new Color(0.17, 0.12, 0.07),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pools = new InstancedMesh(new PlaneGeometry(1, 1), poolM, lampPts.length / 3);
    for (let k = 0; k < lampPts.length / 3; k++) {
      const x = lampPts[k * 3] ?? 0;
      const z = lampPts[k * 3 + 2] ?? 0;
      pools.setMatrixAt(
        k,
        new Matrix4().compose(
          new Vector3(x, 0.05, z),
          new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2),
          new Vector3(12, 12, 1),
        ),
      );
    }
    pools.instanceMatrix.needsUpdate = true;
    pools.computeBoundingSphere();
    scene.add(pools);

    /* the hills around the city, with the lights of the neighbourhoods on their slopes */
    const hillA = ridge(small ? 620 : 560, 900, 95, 0x1e2230, 3);
    const hillB = ridge(1050, 1500, 210, 0x3a3a52, 8);
    scene.add(hillA.mesh, hillB.mesh);
    {
      const hr = rng(23);
      const pts: number[] = [];
      const cols: number[] = [];
      const n = small ? 1400 : 3200;
      for (let k = 0; k < n; k++) {
        const t = hr() * Math.PI * 2;
        const u = Math.pow(hr(), 1.6) * 0.92;
        const rc = lerp(hillA.r0, hillA.r1, 0.45);
        const rr = lerp(hillA.r0, rc, u);
        const y = lerp(-2, hillA.height(t), u) + 1.5;
        pts.push(Math.cos(t) * rr, y, Math.sin(t) * rr);
        const c = hr() < 0.8 ? [1, 0.66, 0.36] : [0.9, 0.94, 1];
        const k2 = 0.5 + hr() * 0.6;
        cols.push((c[0] ?? 1) * k2, (c[1] ?? 1) * k2, (c[2] ?? 1) * k2);
      }
      // the built-up plain between the grid and the hills
      for (let k = 0; k < (small ? 1600 : 3600); k++) {
        const t = hr() * Math.PI * 2;
        const rr = lerp(380, hillA.r0, hr());
        pts.push(Math.cos(t) * rr, 3 + hr() * 14, Math.sin(t) * rr);
        const k2 = 0.4 + hr() * 0.5;
        cols.push(k2, k2 * 0.78, k2 * 0.55);
      }
      scene.add(lights(pts, cols, 2.4, 0.85));
    }

    /* ------------------------------------------------- hospitals and clinics */
    const tops: Vector3[] = [];
    const towerTop = new MeshStandardMaterial({ color: 0x4a4c50, roughness: 0.9 });
    for (const [k, nd] of NODES.entries()) {
      const cx = nd.i * P;
      const cz = nd.j * P;
      const cw = curtainWall(40 + k, nd.kind === 'hastane' ? 0.62 : 0.75);
      const glassM = new MeshStandardMaterial({
        map: cw.map,
        emissiveMap: cw.glow,
        emissive: 0xffffff,
        emissiveIntensity: 1.15,
        roughness: 0.18,
        metalness: 0.55,
      });
      const g = new Group();
      if (nd.kind === 'hastane') {
        // a two-storey podium with the entrance, a slim ward tower above it
        const pod = glassBox(34, 8, 24, glassM, towerTop, 4);
        pod.position.y = 4;
        const tw = glassBox(20, nd.floors * 3.6, 14, glassM, towerTop);
        tw.position.set(0, 8 + (nd.floors * 3.6) / 2, -3);
        g.add(pod, tw);
        g.add(slab(34.6, 0.6, 24.6, stone, 0, 8.1, 0));
        g.add(slab(20.6, 1.2, 14.6, stone, 0, 8 + nd.floors * 3.6 + 0.6, -3));
        const top = 8 + nd.floors * 3.6;
        const s = hSign(4.2, stone);
        s.group.position.set(-5, top - 3.2, 4.3);
        g.add(s.group);
        tops.push(new Vector3(cx, top + 2, cz - 3));
        // a canopy over the entrance
        g.add(slab(14, 0.5, 5, stone, 0, 4.2, 14));
      } else {
        const h = nd.floors * 3.6;
        const cl = glassBox(26, h, 16, glassM, towerTop);
        cl.position.y = h / 2;
        g.add(cl, slab(26.6, 0.8, 16.6, stone, 0, h + 0.4, 0));
        const s = hSign(2.6, stone);
        s.group.position.set(-9, h - 1.9, 8.3);
        g.add(s.group);
        tops.push(new Vector3(cx, h + 1.5, cz));
      }
      g.position.set(cx, 0.1, cz);
      scene.add(g);
    }

    /* ----------------------------------------------------------- the network */
    const HUB = new Vector3(0, 41.5, -13);
    const links: [Vector3, Vector3][] = tops.map((t) => [HUB, t]);
    // a few cross links between the other hospitals: a mesh, not a star
    const cross: [number, number][] = [
      [0, 2],
      [1, 4],
      [2, 6],
      [1, 5],
      [3, 6],
      [8, 2],
      [7, 1],
    ];
    for (const [a, b] of cross) {
      const ta = tops[a];
      const tb = tops[b];
      if (ta && tb) links.push([ta, tb]);
    }
    const lineM = new MeshBasicMaterial({
      color: new Color(0.16, 0.42, 1.25),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      opacity: 0.9,
    });
    const lines = links.map(([a, b], k) => {
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y += a.distanceTo(b) * 0.22 + 8;
      const curve = new QuadraticBezierCurve3(a, mid, b);
      const geo = new TubeGeometry(curve, 96, small ? 0.34 : 0.22, 6, false);
      const count = geo.index ? geo.index.count : 0;
      geo.setDrawRange(0, 0);
      const mesh = new Mesh(geo, lineM);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const pulse = glow(0x7fb4ff, small ? 3.2 : 2.4, 1.6);
      pulse.visible = false;
      scene.add(pulse);
      return { curve, geo, count, pulse, at: 0.15 + k * 0.045, speed: 0.18 + (k % 3) * 0.05 };
    });
    // a soft blue halo where each line lands on a roof
    const halos = [HUB, ...tops].map((p) => {
      const h = glow(0x6fa8ff, 7, 1.1);
      h.position.copy(p);
      h.visible = false;
      scene.add(h);
      return h;
    });

    /* ------------------------------------------------------------- flats */
    const route: Key['pos'][] = [];
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const cityG = city(BASE, renderer, near, far, sees, { tints: TINTS });
    scene.add(cityG);
    scene.add(hipRoofs([...near, ...far], 29));
    scene.add(forest(`${BASE}/agac.glb`, trees, shadows));

    /* ------------------------------------------------- the main hospital site */
    // forecourt: pavers from the glass front to the street, lawns and trees at the sides
    add(slab(W + 10, 0.06, 15, paver, 0, 0.2, FRONT + 7.5));
    const site: [number, number, number, number][] = [];
    for (const x of [-16, -19, 16, 19]) site.push([x, 12 + (x > 0 ? 3 : 0), 7.5, x]);
    for (const x of [-18, -9, 9, 18]) site.push([x, -19.5, 8, x * 0.3]);
    scene.add(forest(`${BASE}/agac.glb`, site, shadows));

    // slabs: stone edge outside, floor finish on top, plaster ceiling underneath
    const floorsM = [stoneFloor, wood, wood, stone];
    for (let f = 0; f <= 3; f++) {
      const top = floorsM[f] ?? stone;
      const under = f === 0 ? stone : ceiling;
      add(slab(W + 0.8, 0.36, D + 0.8, [stone, stone, top, under, stone, stone], 0, f * FH, 0));
    }
    const H = 3 * FH;
    add(
      slab(0.4, H, D + 0.8, [plaster, stone, stone, stone, stone, stone], -W / 2 - 0.2, H / 2, 0),
    );
    add(slab(0.4, H, D + 0.8, [stone, plaster, stone, stone, stone, stone], W / 2 + 0.2, H / 2, 0));
    add(slab(W, H, 0.3, [stone, stone, stone, stone, plaster, stone], 0, H / 2, -D / 2));
    add(slab(W + 0.8, 1.1, 0.25, stone, 0, H + 0.55, FRONT - 0.1));
    add(slab(0.25, 1.1, D + 0.6, stone, -W / 2 - 0.27, H + 0.55, 0.1));
    add(slab(0.25, 1.1, D + 0.6, stone, W / 2 + 0.27, H + 0.55, 0.1));
    scene.add(box(W, 0.05, D, roof, 0, H + 0.2, 0));

    // the ward tower behind the glass front: eight storeys of curtain wall, the sign on top
    const wardCw = curtainWall(7, 0.7);
    const wardM = new MeshStandardMaterial({
      map: wardCw.map,
      emissiveMap: wardCw.glow,
      emissive: 0xffffff,
      emissiveIntensity: 1.1,
      roughness: 0.18,
      metalness: 0.55,
    });
    const TH = 9 * 3.6;
    const tower = glassBox(20, TH, 12, wardM, towerTop);
    tower.position.set(0, TH / 2, -13);
    scene.add(tower);
    add(slab(20.6, 1.2, 12.6, stone, 0, TH + 0.6, -13));
    const mainSign = hSign(4.6, stone);
    mainSign.group.position.set(-5.2, TH - 3.4, -6.6);
    scene.add(mainSign.group);
    const name = lettering('HASTANE', 0.78, '#1c5cc8', 800);
    name.mesh.position.set(3.2, H + 0.56, FRONT + 0.045);
    scene.add(name.mesh);
    // a band of light under the parapet so the stone front reads at night
    const wash = glowMat(0xfff1dc, 0.9);
    scene.add(box(W, 0.06, 0.06, wash, 0, H - 0.05, FRONT + 0.22));

    // glass front: one pane per floor and bay, aluminium mullions, stone bands at the slabs
    const glass: MeshStandardMaterial[] = [];
    for (let f = 0; f < 3; f++) {
      const g = new MeshStandardMaterial({
        color: 0x9fb4c4,
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        metalness: 0.6,
        depthWrite: false,
      });
      glass.push(g);
      const pane = new Mesh(new PlaneGeometry(W, FH - 0.36), g);
      pane.position.set(0, f * FH + FH / 2, FRONT - 0.05);
      pane.renderOrder = 2;
      scene.add(pane);
      for (let x = -W / 2; x <= W / 2 + 0.01; x += 2.4)
        add(box(0.08, FH - 0.36, 0.16, alu, x, f * FH + FH / 2, FRONT - 0.05));
      add(box(W, 0.08, 0.16, alu, 0, f * FH + FH - 0.62, FRONT - 0.05));
    }
    for (let f = 0; f <= 3; f++) add(slab(W + 0.8, 0.5, 0.3, stone, 0, f * FH + 0.07, FRONT + 0.1));
    const spandrel = new MeshStandardMaterial({ color: 0x55606b, roughness: 0.35, metalness: 0.4 });
    for (const f of [1, 2]) scene.add(box(W, 0.72, 0.04, spandrel, 0, f * FH + 0.66, FRONT));
    for (let x = -W / 2 + 4.8; x < W / 2; x += 4.8)
      add(box(0.12, 3 * FH - 0.2, 0.55, alu, x, (3 * FH) / 2 + 0.1, FRONT + 0.3));

    // covered entrance: a canopy on slim columns, downlights, sliding doors
    add(slab(10.4, 0.45, 5.2, stone, 0, 3.8, FRONT + 2.6));
    for (const x of [-4.8, -1.8, 1.8, 4.8]) add(box(0.16, 3.6, 0.16, darkAlu, x, 1.8, FRONT + 4.8));
    const downM = glowMat(0xfff0d8, 2.2);
    for (const x of [-3.6, -1.2, 1.2, 3.6])
      for (const z of [1.6, 3.6]) scene.add(box(0.35, 0.02, 0.35, downM, x, 3.57, FRONT + z));
    const canopyLight = new PointLight(0xffe4c4, 18, 14, 1.6);
    canopyLight.position.set(0, 3.2, FRONT + 3);
    scene.add(canopyLight);
    const doorM = new MeshStandardMaterial({
      color: 0xd6e4ea,
      transparent: true,
      opacity: 0.2,
      roughness: 0.05,
      metalness: 0.5,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const d = new Group();
      const pane = new Mesh(new PlaneGeometry(1.5, 2.6), doorM);
      pane.position.y = 1.3;
      d.add(
        pane,
        box(1.5, 0.08, 0.06, darkAlu, 0, 2.62, 0),
        box(0.05, 2.6, 0.06, darkAlu, side * -0.73, 1.3, 0),
      );
      d.position.set(side * 2.2, 0.2, FRONT + 0.05);
      scene.add(d);
    }

    /* ------------------------------------------------- lights inside every floor */
    const panels: MeshStandardMaterial[] = [];
    const floorLights: PointLight[][] = [];
    for (let f = 0; f < 3; f++) {
      const m = glowMat(0xfff4e6, 0.45);
      panels.push(m);
      const zs = f === 0 ? [-2.2, 1.0, 4.2] : [0.9, 3.9];
      for (let x = -10.2; x <= 10.3; x += 3.4)
        for (const z of zs) scene.add(box(1.2, 0.03, 0.6, m, x, (f + 1) * FH - 0.2, z));
      const ls = [-7, 0, 7].map((x) => {
        const l = new PointLight(0xffe8d0, 6, 11, 1.4);
        l.position.set(x, (f + 1) * FH - 0.8, f === 0 ? 1 : 2.4);
        scene.add(l);
        return l;
      });
      floorLights.push(ls);
    }

    const y0 = 0.18;
    const y1 = FH + 0.18;
    const y2 = 2 * FH + 0.18;
    const IH = FH - 0.36;
    const BACK = -1.2;
    const wall = (x: number, f: number, z0: number, z1 = FRONT - 0.2, m: Material = plaster) => {
      add(slab(0.14, IH, z1 - z0, m, x, f * FH + 0.18 + IH / 2, (z0 + z1) / 2));
    };
    const back = (x0: number, x1: number, f: number, z: number, m: Material = plaster) => {
      add(slab(x1 - x0, IH, 0.14, m, (x0 + x1) / 2, f * FH + 0.18 + IH / 2, z));
    };
    const pendant = (x: number, y: number, z: number) =>
      put(prop(BASE, 'lamba', { h: 0.95 }, glowing(/globe/, 0xfff0dc, 1.4)), x, y - 0.95, z);

    /* floor 2: patient rooms; the camera visits the one in the middle */
    back(-W / 2, W / 2, 2, BACK);
    for (const x of [-9.6, -2.4, 4.8]) wall(x, 2, BACK);
    const readM = glowMat(0xffe6c4, 1.1);
    const unitPanel = new MeshStandardMaterial({ color: 0xf1efea, roughness: 0.7 });
    const outlet = new MeshStandardMaterial({ color: 0x9aa1a7, roughness: 0.6 });
    const hpl = new MeshStandardMaterial({ color: 0xdde0e2, roughness: 0.85 });
    const rail = new MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.5, metalness: 0.35 });
    const deck = new MeshStandardMaterial({ color: 0x8e9398, roughness: 0.8, metalness: 0.2 });
    const tube = (len: number, r: number) => new CylinderGeometry(r, r, len, 12);
    const bedEnd = (x: number, y: number, z: number, h: number) => {
      const g = new Group();
      g.add(box(1.16, h - 0.08, 0.035, hpl, 0, 0.3 + (h - 0.08) / 2, 0));
      const top = new Mesh(tube(1.24, 0.024), rail);
      top.rotation.z = Math.PI / 2;
      top.position.y = 0.3 + h - 0.06;
      g.add(top);
      for (const dx of [-0.6, 0.6]) {
        const post = new Mesh(tube(h + 0.05, 0.02), rail);
        post.position.set(dx, 0.27 + h / 2, 0);
        g.add(post);
      }
      g.position.set(x, y, z);
      add(g);
    };
    const roomBed = (x: number, y: number) => {
      put(prop(BASE, 'yatak', { w: 2.25 }, matte), x, y, BACK + 1.32, Math.PI / 2);
      const s = contactShadow(1.4, 2.5, 0.45);
      s.position.set(x, y + 0.012, BACK + 1.32);
      scene.add(s);
      bedEnd(x + 0.04, y, BACK + 0.26, 0.78);
      bedEnd(x + 0.04, y, BACK + 2.39, 0.56);
      add(box(1.12, 0.04, 2.0, deck, x + 0.04, y + 0.42, BACK + 1.32));
      add(slab(3.2, IH, 0.04, oak, x, y + IH / 2, BACK + 0.09));
      add(slab(2.6, 0.3, 0.07, unitPanel, x, y + 1.5, BACK + 0.145));
      for (const dx of [-1.05, -0.9, 0.9, 1.05])
        scene.add(box(0.09, 0.09, 0.015, outlet, x + dx, y + 1.5, BACK + 0.187));
      scene.add(box(1.6, 0.025, 0.03, readM, x, y + 1.36, BACK + 0.16));
      add(box(0.03, 0.03, 0.32, rail, x + 0.62, y + 1.67, BACK + 0.32));
      const lamp = new Mesh(tube(0.05, 0.065), rail);
      lamp.position.set(x + 0.62, y + 1.64, BACK + 0.48);
      scene.add(lamp);
      scene.add(box(0.1, 0.01, 0.1, readM, x + 0.62, y + 1.612, BACK + 0.48));
    };
    const XR = 1.2;
    roomBed(XR, y2);
    roomBed(-6, y2);
    roomBed(8.4, y2);
    put(prop(BASE, 'serum', { h: 1.95 }), XR + 1.35, y2, BACK + 0.45, 0.4, 0.5);
    add(
      slab(0.5, 0.72, 0.46, oak, XR - 1.55, y2 + 0.36, BACK + 0.35),
      slab(0.52, 0.03, 0.48, solid, XR - 1.55, y2 + 0.735, BACK + 0.35),
    );
    put(prop(BASE, 'bitki', { h: 0.5 }), XR - 1.65, y2 + 0.75, BACK + 0.3, 2);
    const glassCup = new MeshStandardMaterial({
      color: 0xe8f2f4,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
      depthWrite: false,
    });
    const cup = new Mesh(new CylinderGeometry(0.036, 0.03, 0.12, 20), glassCup);
    cup.position.set(XR - 1.4, y2 + 0.81, BACK + 0.42);
    scene.add(cup);
    const tvM = new MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.35, metalness: 0.2 });
    add(box(0.05, 0.66, 1.12, tvM, 4.7, y2 + 1.8, 1.3));
    scene.add(box(0.01, 0.6, 1.06, glowMat(0x22303c, 0.25), 4.672, y2 + 1.8, 1.3));
    put(prop(BASE, 'koltuk', { h: 0.95 }), XR - 2.1, y2, 1.9, Math.PI / 2 + 0.3, 1.1);
    put(prop(BASE, 'hemsire', { h: 1.66 }), XR - 1.0, y2, BACK + 1.9, Math.PI / 2 - 0.2, 0.9);

    /* floor 1: consultation rooms; the doctor's room in the middle */
    back(-W / 2, W / 2, 1, BACK);
    for (const x of [-9.6, -2.4, 4.8]) wall(x, 1, BACK);
    const XC = 1.2;
    /** The laptop's screen: a dim document on a dark panel, not a white lamp. */
    const screen = (o: Object3D) => {
      o.traverse((c) => {
        if (!(c instanceof Mesh) || !/screen/i.test(c.name)) return;
        c.material = new MeshStandardMaterial({
          color: 0x10161f,
          emissive: 0x6d86a6,
          emissiveIntensity: 0.35,
          roughness: 0.25,
        });
      });
    };
    /** White coats under strong lights: a touch less bright, matte. */
    const calm = (o: Object3D) => {
      o.traverse((c) => {
        if (!(c instanceof Mesh)) return;
        const m = c.material as MeshStandardMaterial;
        m.color.multiplyScalar(0.7);
        m.roughness = Math.max(m.roughness, 0.8);
        m.envMapIntensity = 0.5;
      });
    };
    // an oak wall behind the desk, shelves with files and books
    add(slab(3.0, IH, 0.04, oak, XC, y1 + IH / 2, BACK + 0.09));
    for (const y of [1.45, 1.85]) add(slab(1.6, 0.03, 0.26, solid, XC - 2.1, y1 + y, BACK + 0.24));
    scene.add(
      bookRows(
        [
          [XC - 2.85, XC - 1.4, y1 + 1.465, BACK + 0.35, 1],
          [XC - 2.85, XC - 1.75, y1 + 1.865, BACK + 0.35, 1],
        ],
        12,
      ),
    );
    put(prop(BASE, 'masa', { w: 1.6 }), XC, y1, BACK + 1.5, 0, 0);
    const deskShadow = contactShadow(2.0, 1.1, 0.45);
    deskShadow.position.set(XC, y1 + 0.012, BACK + 1.5);
    scene.add(deskShadow);
    put(prop(BASE, 'laptop', { w: 0.34 }, screen), XC - 0.2, y1 + 0.78, BACK + 1.4, Math.PI + 0.25);
    put(prop(BASE, 'sandalye', { h: 1.2 }), XC + 0.1, y1, BACK + 0.7, Math.PI, 0.9);
    for (const dx of [-0.55, 0.55])
      put(prop(BASE, 'koltuk', { h: 0.9 }), XC + dx, y1, BACK + 2.9, Math.PI + dx * 0.4, 1.0);
    put(prop(BASE, 'doktor', { h: 1.78 }, calm), XC + 1.05, y1, BACK + 1.15, -0.5, 0.8);
    put(prop(BASE, 'muayene', { w: 1.9 }), 4.25, y1, 0.9, Math.PI / 2, 0);
    const couchShadow = contactShadow(0.9, 2.2, 0.4);
    couchShadow.position.set(4.25, y1 + 0.012, 0.9);
    scene.add(couchShadow);
    put(prop(BASE, 'bitki', { h: 1.1 }), XC - 2.9, y1, 4.8, 0.7, 0.8);

    /* floor 0: the lobby, the reception and check-up desk, waiting seats */
    back(-W / 2, W / 2, 0, -3.4, stone);
    add(slab(8.4, IH, 0.05, oak, 1.2, y0 + IH / 2, -3.3));
    const desk = new Group();
    const arc = (r0: number, r1: number, a: number) => {
      const s = new Shape();
      s.absarc(0, 0, r1, -a, a, false);
      s.absarc(0, 0, r0, a, -a, true);
      return s;
    };
    const deskBody = new Mesh(
      new ExtrudeGeometry(arc(1.95, 2.15, 0.7), {
        depth: 1.05,
        bevelEnabled: false,
        curveSegments: 40,
      }),
      oak,
    );
    deskBody.rotation.x = -Math.PI / 2;
    const deskTop = new Mesh(
      new ExtrudeGeometry(arc(1.7, 2.24, 0.74), {
        depth: 0.04,
        bevelEnabled: true,
        bevelSize: 0.012,
        bevelThickness: 0.012,
        bevelSegments: 2,
        curveSegments: 40,
      }),
      solid,
    );
    deskTop.rotation.x = -Math.PI / 2;
    deskTop.position.y = 1.06;
    desk.add(deskBody, deskTop);
    desk.rotation.y = -Math.PI / 2;
    desk.position.set(1.2, y0, -3.3);
    scene.add(desk);
    const deskSh = contactShadow(4.2, 1.4, 0.5);
    deskSh.position.set(1.2, y0 + 0.012, -1.2);
    scene.add(deskSh);
    put(prop(BASE, 'hemsire', { h: 1.66 }), 0.7, y0, -2.1, 0.1, 0.9);
    add(
      box(0.55, 0.36, 0.04, darkAlu, 2.0, y0 + 1.32, -1.75),
      box(0.05, 0.2, 0.05, darkAlu, 2.0, y0 + 1.14, -1.8),
    );
    for (const x of [-0.2, 1.2, 2.6]) pendant(x, FH - 0.18, -1.4);
    // the wayfinding sign on the oak wall: check-up, dental and eye clinics
    const wayfind = lettering('CHECK-UP  ·  DİŞ  ·  GÖZ', 0.28, '#1c5cc8', 800);
    wayfind.mesh.position.set(0.9, y0 + 2.75, -3.27);
    wayfind.material.emissiveIntensity = 0.12;
    scene.add(wayfind.mesh);
    const lobbySign = hSign(0.62, darkAlu);
    // indoors, a few metres away: a lit sign, not a lamp
    for (const m of lobbySign.mats) m.emissiveIntensity *= 0.3;
    lobbySign.group.position.set(-1.75, y0 + 2.75, -3.18);
    scene.add(lobbySign.group);
    for (const [x, z, ry] of [
      [-6.4, 0.6, Math.PI / 2],
      [-6.4, 1.8, Math.PI / 2],
      [-3.8, 0.6, -Math.PI / 2],
      [-3.8, 1.8, -Math.PI / 2],
      [6.2, 0.2, Math.PI / 2],
      [6.2, 1.4, Math.PI / 2],
      [8.8, 0.2, -Math.PI / 2],
      [8.8, 1.4, -Math.PI / 2],
    ] as const)
      put(prop(BASE, 'koltuk', { h: 0.95 }), x, y0, z, ry, 1.1);
    add(
      slab(0.9, 0.42, 1.6, oak, 7.5, y0 + 0.21, 0.8),
      slab(0.9, 0.42, 1.6, oak, -5.1, y0 + 0.21, 1.2),
    );
    for (const [x, z] of [
      [-3.0, -2.9],
      [4.4, -2.9],
      [11.2, -2.9],
      [-11.2, -2.9],
      [11.2, 4.8],
    ] as const)
      put(prop(BASE, 'bitki', { h: 1.15 }), x, y0, z, x, 0.8);

    /* ----------------------------------------------------------------- cars */
    interface Traffic {
      car: RealCar;
      axis: 'x' | 'z';
      lane: number;
      dir: number;
      off: number;
      color: number;
      done: boolean;
    }
    const COLORS = [0xf2f2ef, 0x45627a, 0x2b2f36, 0xd9dadc, 0x7d2a2a, 0x9aa0a6, 0x1f3550, 0xc9b99a];
    const traffic: Traffic[] = [];
    const lanes: [Traffic['axis'], number][] = [
      ['x', P / 2 - 2],
      ['x', P / 2 + 2],
      ['z', -P / 2 - 2],
      ['z', -P / 2 + 2],
      ['z', P / 2 + 2],
      ['x', -P / 2 - 2],
      ['z', (3 * P) / 2 - 2],
      ['x', -(3 * P) / 2 + 2],
    ];
    const nCars = small ? 6 : 12;
    for (let k = 0; k < nCars; k++) {
      const [axis, lane] = lanes[k % lanes.length] ?? ['x', P / 2];
      const dir = lane % P > 0 && Math.round(lane / 2) % 2 ? 1 : -1;
      const car = realCar(BASE, 'hatchback');
      car.lights(true);
      scene.add(car.group);
      traffic.push({
        car,
        axis,
        lane,
        dir: k % 2 ? dir : -dir,
        off: k * 47,
        color: COLORS[k % COLORS.length] ?? 0xffffff,
        done: false,
      });
    }

    /* ----------------------------------------------------------- the camera */
    const keys: Key[] = [
      { at: 0, pos: [-95, 58, 170], look: [30, 14, -70] },
      { at: 0.5, pos: [-120, 95, 175], look: [30, 4, -100] },
      { at: 1, pos: [-150, 135, 150], look: [40, 0, -130] },
      { at: 1.5, pos: [-26, 28, 62], look: [1, 9, 0] },
      { at: 2, pos: [XR - 1.9, y2 + 1.7, 5.3], look: [XR + 0.4, y2 + 0.85, BACK + 0.6] },
      { at: 2.5, pos: [9, 8.2, 19], look: [2, 6.5, 0] },
      { at: 3, pos: [XC - 1.4, y1 + 1.75, 5.7], look: [XC + 1.6, y1 + 0.95, BACK + 0.8] },
      { at: 3.5, pos: [-7, 2.8, 20], look: [0, 2.2, 0] },
      { at: 4, pos: [-2.6, y0 + 2.3, 5.8], look: [2.6, y0 + 1.2, -3.0] },
      { at: 4.5, pos: [6, 22, 40], look: [0, 10, 0] },
      { at: 5, pos: [130, 150, 230], look: [-10, 0, -110] },
    ];
    // tall phone screens: the caption sits under the subject, so look straight at it
    const TALL: Record<number, Key['look']> = {
      0: [0, 10, -40],
      1: [10, 0, -90],
      2: [XR - 0.1, y2 + 0.62, BACK + 2.9],
      3: [XC + 0.5, y1 + 0.55, BACK + 2.4],
      4: [1.0, y0 + 0.2, -0.6],
      5: [0, 0, -100],
    };
    const TALL_POS: Record<number, Key['pos']> = {
      0: [-70, 70, 190],
      2: [XR - 0.4, y2 + 2.55, 6.05],
      3: [XC + 0.2, y1 + 2.2, 5.8],
      4: [0.4, y0 + 2.0, 5.8],
    };
    for (const k of keys) route.push(k.pos);
    const path = new Journey(keys);
    const tall = new Journey(
      keys.map((k) => ({ ...k, pos: TALL_POS[k.at] ?? k.pos, look: TALL[k.at] ?? k.look })),
    );
    let tuned = false;
    let grey: CanvasTexture | null = null;

    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tall : path).apply(camera, s);

      /* 1: the network draws itself from the hospital to the others, then pulses run */
      for (const l of lines) {
        const f = seg(s, l.at, l.at + 0.55);
        l.geo.setDrawRange(0, Math.floor((l.count * f) / 6) * 6);
        const on = f >= 1;
        l.pulse.visible = on;
        if (on) l.pulse.position.copy(l.curve.getPoint((t * l.speed + l.at * 3) % 1));
      }
      const lit = seg(s, 0.1, 0.5);
      lineM.opacity = 0.9 * lit;
      for (const [k, h] of halos.entries()) h.visible = s > 0.15 + k * 0.04;

      /* the floor the camera visits brightens; its glass clears */
      for (let f = 0; f < 3; f++) {
        const st = 4 - f;
        const on = bump(s, st - 0.6, st - 0.2, st + 0.3, st + 0.7);
        const m = panels[f];
        if (m) m.emissiveIntensity = 0.4 + on * 0.15;
        for (const l of floorLights[f] ?? []) l.intensity = 4 + on * 2;
        const g = glass[f];
        if (g) g.opacity = 0.16 - 0.12 * on;
      }

      /* cars: paint them once their models have arrived, and keep the streets moving */
      for (const c of traffic) {
        if (!c.done)
          c.car.group.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            const m = o.material as MeshStandardMaterial;
            if (/body/i.test(o.name) || m.name.includes('Body')) {
              if (m.map) {
                if (!grey) {
                  const img = m.map.image as CanvasImageSource & { width: number; height: number };
                  const cv = document.createElement('canvas');
                  cv.width = img.width;
                  cv.height = img.height;
                  const g = cv.getContext('2d');
                  if (g) {
                    g.filter = 'grayscale(1) brightness(1.25)';
                    g.drawImage(img, 0, 0);
                    grey = new CanvasTexture(cv);
                    grey.colorSpace = SRGBColorSpace;
                    grey.flipY = m.map.flipY;
                  }
                }
                if (grey) m.map = grey;
              }
              m.color.setHex(c.color);
              m.needsUpdate = true;
              c.done = true;
            }
          });
        const span = 2 * NI * P;
        const d = ((((t * 9 + c.off) % span) + span) % span) - span / 2;
        if (c.axis === 'x') {
          c.car.group.position.set(c.dir * d, 0.03, c.lane);
          c.car.group.rotation.y = c.dir > 0 ? 0 : Math.PI;
        } else {
          c.car.group.position.set(c.lane, 0.03, c.dir * d + cz0 / 2);
          c.car.group.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
        c.car.roll(dt * 9);
      }

      /* the far blocks: blue hour, most windows lit */
      if (!tuned && cityG.children.length > near.length) {
        tuned = true;
        cityG.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) {
            if (!(m instanceof MeshStandardMaterial)) continue;
            if (m.emissiveMap) m.emissiveIntensity = 1.1;
            // flat roofs: light grey membrane, not black
            if (m.color.getHex() === 0x2b2a28) m.color.setHex(0x6e6a66);
          }
        });
      }
    };
  });
};

export default init;
