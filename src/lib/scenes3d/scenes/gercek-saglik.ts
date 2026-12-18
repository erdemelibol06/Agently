/**
 * Tamamlayıcı sağlık, realistic take at dawn ("Gerçek Hastane"): the Şafak Hastanesi story
 * with a photographed sky, stone and plaster surfaces, real furniture and medical equipment.
 * A walkway to a modern private hospital has a gap that its pavers close (the price
 * difference) → through the glass into the ground floor (reception, MR room) → a patient room
 * upstairs → the maternity room on the top floor → the camera pulls back as the sun comes up.
 * Stations: 0 opening, 1 the gap, 2 outpatient, 3 inpatient, 4 maternity, 5 closing.
 */
import {
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  type Object3D,
  Shape,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Texture,
  TorusGeometry,
} from 'three';
import type { SceneInit } from '../core';
import { box, bump, glowMat, Journey, type Key, lerp, PointLight, rng, seg } from '../sinema/kit';
import { type BuildingSpec, city } from '../sinema/kent';
import {
  contactShadow,
  lettering,
  photoSky,
  prop,
  slab,
  surface,
  vary,
  walker,
} from '../sinema/klinik';
import { addBloom, modelBase, type RealCar, realCar, realPerson, streetLamp } from '../sinema/real';
import { cinema } from '../sinema/run';

const W = 24;
const D = 12;
const FH = 4.2;
/** Outer face of the glass front. */
const FRONT = D / 2 + 0.3;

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

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-saglik');
  return cinema(env, { bg: 0xe8b8a8, fog: [90, 330], exposure: 1.15, fov: 40 }, (world) => {
    const { scene, camera, renderer, small } = world;
    photoSky(world, `${BASE}/gok.webp`, 0.45, 0.7);
    addBloom(world, small ? 0.18 : 0.22, 0.35, 0.97);
    const shadows = !small;
    if (shadows) renderer.shadowMap.enabled = true;

    const hemi = new HemisphereLight(0xd9d2ff, 0x6b5a50, 0.35);
    const sun = new DirectionalLight(0xffc29a, 1.2);
    sun.position.set(70, 18, 38);
    if (shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera;
      c.left = -38;
      c.right = 38;
      c.top = 40;
      c.bottom = -30;
      c.near = 10;
      c.far = 160;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.04;
      sun.target.position.set(0, 0, 14);
      scene.add(sun.target);
    }
    scene.add(hemi, sun);

    /* --------------------------------------------------------- surfaces */
    const S = (o: Parameters<typeof surface>[1]) => surface(BASE, o);
    const lawn = S({ map: 'cim', tile: 5.5, color: 0x9fb58a, roughness: 0.95 });
    vary(lawn, 0.045, 0.24);
    const paver = S({ map: 'parke', normal: 'parke-n', tile: 1.6, roughness: 0.85 });
    const stone = S({ map: 'siva', normal: 'siva-n', tile: 2.5, color: 0xf3f0ea, roughness: 0.75 });
    const stoneFloor = S({
      map: 'tas',
      normal: 'tas-n',
      tile: 2.4,
      color: 0xfffaf2,
      roughness: 0.6,
    });
    const plaster = S({ map: 'siva', normal: 'siva-n', tile: 3, roughness: 0.9 });
    const ceiling = S({ map: 'siva', tile: 4, color: 0xfaf7f2, roughness: 0.95 });
    const wood = S({ map: 'laminat', normal: 'laminat-n', tile: 2.2, roughness: 0.85 });
    const oak = S({ map: 'mese', tile: 1.2, roughness: 0.72, turn: true });
    const road = S({ map: 'asfalt', normal: 'asfalt-n', tile: 6, color: 0x8a8a8e, roughness: 0.8 });
    const alu = new MeshStandardMaterial({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 });
    const darkAlu = new MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.4, metalness: 0.8 });
    const solid = new MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.55 });

    const add = (...o: Object3D[]) => {
      for (const x of o) {
        x.traverse((c) => {
          if (c instanceof Mesh && shadows) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
        scene.add(x);
      }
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

    /* ----------------------------------------------------------- grounds */
    const ground = slab(520, 0.1, 520, lawn, 0, -0.05, 0);
    ground.receiveShadow = true;
    scene.add(ground);
    // forecourt and the walkway to the street
    add(slab(W + 22, 0.12, 12, paver, 0, 0.0, FRONT + 6));
    const street = slab(300, 0.06, 9, road, 0, 0.0, 54);
    street.receiveShadow = true;
    scene.add(street);
    const paint = new MeshStandardMaterial({ color: 0xe9e5da, roughness: 0.6 });
    for (let x = -140; x < 140; x += 7) scene.add(box(3, 0.02, 0.16, paint, x, 0.04, 54));
    const kerb = S({ map: 'tas', tile: 2, color: 0xc9c4bc, roughness: 0.8 });
    add(slab(300, 0.18, 0.3, kerb, 0, 0.06, 49.35), slab(300, 0.18, 0.3, kerb, 0, 0.06, 58.65));
    add(slab(300, 0.14, 2.4, paver, 0, 0.0, 48.1));

    /* the car park on the right: asphalt, painted bays, parked cars */
    const lot = slab(25, 0.08, 29, road, 22.5, 0.01, 31.5);
    lot.receiveShadow = shadows;
    scene.add(lot);
    add(slab(0.3, 0.16, 29, kerb, 9.85, 0.05, 31.5));
    const ROWS = [20.5, 28.5, 33.5, 41.5];
    for (const z of ROWS) {
      for (let x = 11.2; x <= 34; x += 2.6) scene.add(box(0.12, 0.02, 4.8, paint, x, 0.065, z));
    }
    for (const z of [24.5, 37.5]) scene.add(box(23, 0.02, 0.12, paint, 22.5, 0.065, z + 0.5));
    const cars: { car: RealCar; color: number; done: boolean }[] = [];
    let grey: Texture | null = null;
    const greyPaint = (map: Texture): Texture => {
      if (grey) return grey;
      const img = map.image as CanvasImageSource & { width: number; height: number };
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      if (!g) return map;
      g.filter = 'grayscale(1) brightness(1.25)';
      g.drawImage(img, 0, 0);
      grey = map.clone();
      grey.image = c;
      grey.needsUpdate = true;
      return grey;
    };
    const parked: [number, number, number][] = [
      [12.5, 20.5, 0x2b2f36],
      [17.7, 20.5, 0xd9dadc],
      [20.3, 20.5, 0x7d2a2a],
      [25.5, 28.5, 0x9aa0a6],
      [15.1, 33.5, 0xe9e6df],
      [22.9, 33.5, 0x1f3550],
      [28.1, 28.5, 0x5b5f63],
      [30.7, 41.5, 0xc9b99a],
      [17.7, 41.5, 0x3a3d40],
    ];
    for (const [i, [x, z, color]] of parked.entries()) {
      if (small && i % 2) continue;
      const c = realCar(BASE, 'hatchback');
      c.group.position.set(x, 0.05, z);
      // nose into the bay, towards the aisle the other way on odd rows
      c.group.rotation.y = (ROWS.indexOf(z) % 2 ? -1 : 1) * (Math.PI / 2) + (i % 3) * 0.02;
      scene.add(c.group);
      cars.push({ car: c, color, done: false });
    }
    // two cars on the street, driving each way
    const traffic = [
      { car: realCar(BASE, 'hatchback'), lane: 52, dir: 1, off: 0, color: 0xf2f2ef, done: false },
      { car: realCar(BASE, 'hatchback'), lane: 56, dir: -1, off: 70, color: 0x45627a, done: false },
    ];
    for (const tr of traffic) {
      tr.car.group.rotation.y = tr.dir > 0 ? 0 : Math.PI;
      scene.add(tr.car.group);
      cars.push(tr);
    }

    /* the neighbourhood: streets and apartment blocks around the hospital's plot */
    add(slab(9, 0.06, 240, road, -31, 0.0, 0), slab(240, 0.06, 9, road, 0, 0.0, -27));
    for (let z = -110; z < 110; z += 7) scene.add(box(0.16, 0.02, 3, paint, -31, 0.04, z));
    for (let x = -110; x < 110; x += 7) scene.add(box(3, 0.02, 0.16, paint, x, 0.04, -27));
    const near: BuildingSpec[] = [];
    const farB: BuildingSpec[] = [];
    let style = 0;
    const rb = rng(5);
    for (const z of [-44, -27, -10, 7, 24, 41])
      near.push({ x: -42, z, nx: 4, nz: 5, floors: 5 + Math.floor(rb() * 3), style: style++ });
    for (const x of [-24, -7, 10, 27, 44])
      near.push({ x, z: -38, nx: 5, nz: 4, floors: 6 + Math.floor(rb() * 3), style: style++ });
    for (const z of [-27, -10, 7, 24])
      near.push({ x: 50, z, nx: 4, nz: 5, floors: 5 + Math.floor(rb() * 3), style: style++ });
    for (let x = -120; x <= 120; x += small ? 40 : 26)
      farB.push({ x, z: -82, nx: 6, nz: 6, floors: 9 + Math.floor(rb() * 6), style: style++ });
    for (let z = -50; z <= 70; z += small ? 40 : 26) {
      farB.push({ x: -96, z, nx: 6, nz: 6, floors: 8 + Math.floor(rb() * 6), style: style++ });
      farB.push({ x: 100, z, nx: 6, nz: 6, floors: 8 + Math.floor(rb() * 6), style: style++ });
    }

    /* walkway: pavers in 1.3 m courses; a stretch is missing until the policy fills it */
    const gap: { m: Mesh; mat: MeshStandardMaterial }[] = [];
    for (let i = 0; i < 22; i++) {
      const z = 18.7 + i * 1.3;
      const missing = i >= 6 && i <= 13;
      const m = missing ? paver.clone() : paver;
      const t = slab(3.2, 0.14, 1.26, m, 0, 0, z);
      t.receiveShadow = shadows;
      scene.add(t);
      if (missing) {
        m.emissive.setHex(0xffd9b0);
        m.emissiveIntensity = 0;
        gap.push({ m: t, mat: m });
      }
    }
    // the bare soil bed under the missing pavers
    scene.add(
      box(
        3.3,
        0.04,
        10.5,
        new MeshStandardMaterial({ color: 0x4a3d33, roughness: 1 }),
        0,
        0.02,
        31.1,
      ),
    );
    const edge = S({ map: 'tas', tile: 2, color: 0xd8d2c8, roughness: 0.8 });
    for (const x of [-1.72, 1.72]) add(slab(0.16, 0.16, 30, edge, x, 0.02, 33));

    /* trees and lamps along the walkway, more trees around the lawn */
    const r = rng(11);
    const trees: [number, number][] = [];
    for (let i = 0; i < 5; i++) for (const x of [-7.4, 7.4]) trees.push([x, 21 + i * 6.4]);
    const far = small ? 8 : 16;
    for (let i = 0; i < far; i++) {
      if (i % 2) trees.push([36 + r() * 6, 4 + r() * 42]);
      else trees.push([-(15 + r() * 11), 8 + r() * 38]);
    }
    // a row along the car park's edge
    for (let i = 0; i < (small ? 2 : 4); i++) trees.push([11.4 + i * 7.6, 46.2]);
    // keep the trees out of the camera's way
    const eyes = [
      [-21, 37],
      [-13, 48],
      [-4.4, 42.5],
      [-1.6, 20],
      [6, 14],
      [-5, 14],
    ];
    for (const [x, z] of trees) {
      if (eyes.some(([ex = 0, ez = 0]) => Math.hypot(ex - x, ez - z) < 7.5)) continue;
      const t = prop(BASE, 'agac', { h: 5.4 + r() * 2 }, undefined, shadows);
      put(t, x, 0, z, r() * Math.PI * 2);
    }
    // young hedges in stone planters along the building front
    const lamps: MeshStandardMaterial[] = [];
    const lampGlow: Object3D[] = [];
    for (let i = 0; i < 3; i++)
      for (const side of [-1, 1]) {
        const l = streetLamp();
        l.scale.setScalar(0.62);
        l.position.set(side * 2.4, 0.06, 22 + i * 6.5);
        l.rotation.y = side < 0 ? 0 : Math.PI;
        l.traverse((c) => {
          if (c instanceof Mesh) {
            const m = c.material as MeshStandardMaterial;
            if (m.emissiveIntensity > 1) lamps.push(m);
          }
          if (c.type === 'Sprite') lampGlow.push(c);
        });
        scene.add(l);
      }

    /* ---------------------------------------------------------- hospital */
    // slabs: stone edge outside, floor finish on top, plaster ceiling underneath
    const floors = [stoneFloor, wood, wood, stone];
    for (let f = 0; f <= 3; f++) {
      const top = floors[f] ?? stone;
      const under = f === 0 ? stone : ceiling;
      const s = slab(
        W + 0.8,
        0.36,
        D + 0.8,
        [stone, stone, top, under, stone, stone],
        0,
        f * FH,
        0,
      );
      s.receiveShadow = shadows;
      s.castShadow = shadows;
      scene.add(s);
    }
    // side and back walls: stone outside, plaster inside
    const H = 3 * FH;
    add(
      slab(0.4, H, D + 0.8, [plaster, stone, stone, stone, stone, stone], -W / 2 - 0.2, H / 2, 0),
    );
    add(slab(0.4, H, D + 0.8, [stone, plaster, stone, stone, stone, stone], W / 2 + 0.2, H / 2, 0));
    add(slab(W, H, 0.3, [stone, stone, stone, stone, plaster, stone], 0, H / 2, -D / 2));
    // parapet, plant room and roof units; the hospital sign: a blue square with a white H
    add(slab(W + 0.8, 1.1, 0.25, stone, 0, H + 0.55, FRONT - 0.1));
    add(slab(0.25, 1.1, D + 0.6, stone, -W / 2 - 0.27, H + 0.55, 0.1));
    add(slab(0.25, 1.1, D + 0.6, stone, W / 2 + 0.27, H + 0.55, 0.1));
    add(slab(9, 2.6, 6, stone, 4, H + 1.3, -1.5));
    const unitM = new MeshStandardMaterial({ color: 0x9a9ea3, roughness: 0.6, metalness: 0.3 });
    for (const [x, z] of [
      [-6, -2.5],
      [-3.4, -2.5],
      [-6, 0.4],
      [10, 1.5],
    ] as const) {
      add(box(1.9, 1.1, 1.3, unitM, x, H + 0.55, z));
      scene.add(box(1.0, 0.04, 1.0, darkAlu, x, H + 1.12, z));
    }
    const signM = glowMat(0x1c5cc8, 0.45);
    const hM = glowMat(0xffffff, 0.9);
    const sign = new Group();
    sign.add(slab(3.5, 3.5, 0.35, stone, 0, 0, -0.05));
    sign.add(box(3.1, 3.1, 0.06, signM, 0, 0, 0.15));
    sign.add(
      box(0.5, 2.2, 0.05, hM, -0.68, 0, 0.2),
      box(0.5, 2.2, 0.05, hM, 0.68, 0, 0.2),
      box(0.9, 0.46, 0.05, hM, 0, 0, 0.2),
    );
    sign.position.set(-8, H + 1.95, FRONT - 0.1);
    scene.add(sign);
    // lit letters on the parapet (a plane facing the street: it is never seen from behind)
    const name = lettering('HASTANE', 0.78, '#1c5cc8', 800);
    name.mesh.position.set(3.2, H + 0.56, FRONT + 0.045);
    scene.add(name.mesh);

    // the older ward block behind, seen in the wide shots
    const ward = new Group();
    const ribbon = new MeshStandardMaterial({
      color: 0x2c3642,
      roughness: 0.08,
      metalness: 0.7,
      emissive: 0xffe2bf,
      emissiveIntensity: 0.06,
    });
    ward.add(slab(15, 22, 14, stone, 0, 11, 0));
    for (let f = 0; f < 6; f++) {
      ward.add(box(15.1, 1.6, 14.1, ribbon, 0, 2.2 + f * 3.6, 0));
    }
    ward.add(slab(15.4, 0.6, 14.4, stone, 0, 22.2, 0));
    ward.position.set(26, 0, -9);
    add(ward);
    // ribbon windows on the side walls of the new building
    for (let f = 0; f < 3; f++)
      for (const x of [-W / 2 - 0.43, W / 2 + 0.43])
        scene.add(box(0.06, 1.7, D - 1.6, ribbon, x, f * FH + 2.05, 0));

    // glass front: one pane per floor and bay, aluminium mullions, stone bands at the slabs
    const glass: MeshStandardMaterial[] = [];
    for (let f = 0; f < 3; f++) {
      const g = new MeshStandardMaterial({
        color: 0xbfd3dc,
        transparent: true,
        opacity: 0.32,
        roughness: 0.04,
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
    // spandrel panels at the foot of the upper floors and deep aluminium fins
    const spandrel = new MeshStandardMaterial({ color: 0x55606b, roughness: 0.35, metalness: 0.4 });
    for (const f of [1, 2]) scene.add(box(W, 0.72, 0.04, spandrel, 0, f * FH + 0.66, FRONT));
    for (let x = -W / 2 + 4.8; x < W / 2; x += 4.8)
      add(box(0.12, 3 * FH - 0.2, 0.55, alu, x, (3 * FH) / 2 + 0.1, FRONT + 0.3));

    // covered entrance: a deep canopy on slim columns, an aluminium fascia, and sliding doors
    add(slab(10.4, 0.45, 5.2, stone, 0, 3.8, FRONT + 2.6));
    add(box(10.5, 0.2, 0.06, darkAlu, 0, 3.72, FRONT + 5.23));
    for (const x of [-4.8, -1.8, 1.8, 4.8]) add(box(0.16, 3.6, 0.16, darkAlu, x, 1.8, FRONT + 4.8));
    const downM = glowMat(0xfff0d8, 1.4);
    for (const x of [-3.6, -1.2, 1.2, 3.6])
      for (const z of [1.6, 3.6]) scene.add(box(0.35, 0.02, 0.35, downM, x, 3.57, FRONT + z));
    const doorM = new MeshStandardMaterial({
      color: 0xd6e4ea,
      transparent: true,
      opacity: 0.28,
      roughness: 0.05,
      metalness: 0.5,
      depthWrite: false,
    });
    const doors = [-1, 1].map((side) => {
      const d = new Group();
      const pane = new Mesh(new PlaneGeometry(1.5, 2.6), doorM);
      pane.position.y = 1.3;
      d.add(
        pane,
        box(1.5, 0.08, 0.06, darkAlu, 0, 2.62, 0),
        box(0.05, 2.6, 0.06, darkAlu, side * -0.73, 1.3, 0),
      );
      d.position.set(side * 0.76, 0.2, FRONT + 0.05);
      scene.add(d);
      return { d, side };
    });

    /* ---------------------------------------------- lights inside every floor */
    const panels: MeshStandardMaterial[] = [];
    const floorLights: PointLight[][] = [];
    for (let f = 0; f < 3; f++) {
      const warm = f === 2;
      const m = glowMat(warm ? 0xffe2c8 : 0xfff4e6, 0.6);
      panels.push(m);
      const zs = f === 0 ? [-3.6, 0.4, 3.6] : [0.9, 3.9];
      for (let x = -10.2; x <= 10.3; x += 3.4)
        for (const z of zs) scene.add(box(1.2, 0.03, 0.6, m, x, (f + 1) * FH - 0.2, z));
      const ls = [-7, 0, 7].map((x) => {
        const l = new PointLight(warm ? 0xffcfa8 : 0xffe6cc, 5, 11, 1.4);
        l.position.set(x, (f + 1) * FH - 0.8, f === 0 ? 0 : 2.2);
        scene.add(l);
        return l;
      });
      floorLights.push(ls);
    }

    const y0 = 0.18;
    const y1 = FH + 0.18;
    const y2 = 2 * FH + 0.18;
    const IH = FH - 0.36;
    /** Plaster partition across the depth of a floor, from the back to the glass. */
    const wall = (x: number, f: number, z0: number, z1 = FRONT - 0.2) => {
      add(slab(0.14, IH, z1 - z0, plaster, x, f * FH + 0.18 + IH / 2, (z0 + z1) / 2));
    };
    /** Plaster wall along the width of a floor (the corridor wall of the upper floors). */
    const back = (x0: number, x1: number, f: number, z: number, m = plaster) => {
      add(slab(x1 - x0, IH, 0.14, m, (x0 + x1) / 2, f * FH + 0.18 + IH / 2, z));
    };
    const pendant = (x: number, y: number, z: number) =>
      put(prop(BASE, 'lamba', { h: 0.95 }, glowing(/globe/, 0xfff0dc, 1.4)), x, y - 0.95, z);
    const BACK = -1.2;
    /** A moment of the walk cycle with both feet on the floor, for a stride held still. */
    const HOLD = 0.7;

    /* floor 0: the MR room on the left behind glass, reception in the middle, waiting right */
    const mrWall = S({ map: 'siva', normal: 'siva-n', tile: 3, color: 0xc6d0d8, roughness: 0.92 });
    back(-W / 2, -3.6, 0, -D / 2 + 0.2, mrWall);
    back(-3.6, W / 2, 0, -3.4, oak);
    wall(-3.6, 0, -D / 2, -3.4);
    const partM = new MeshStandardMaterial({
      color: 0xe8f0f2,
      transparent: true,
      opacity: 0.06,
      roughness: 0.08,
      metalness: 0,
      envMapIntensity: 0.3,
      depthWrite: false,
    });
    const part = new Mesh(new PlaneGeometry(FRONT - 0.2 + 3.4, IH), partM);
    part.rotation.y = Math.PI / 2;
    part.position.set(-3.6, y0 + IH / 2, (FRONT - 0.2 - 3.4) / 2);
    scene.add(part);
    // frosted band and a slim frame in the glass wall
    const frost = new MeshStandardMaterial({
      color: 0xf4f6f6,
      roughness: 0.6,
      transparent: true,
      opacity: 0.55,
    });
    add(box(0.04, 0.14, FRONT - 0.2 + 3.4, frost, -3.6, y0 + 1.45, part.position.z));
    add(box(0.06, 0.06, FRONT - 0.2 + 3.4, darkAlu, -3.6, y0 + IH - 0.03, part.position.z));
    put(prop(BASE, 'mr', { h: 2.0 }, undefined, shadows), -8.4, y0, -2.4, Math.PI / 2, 0);
    const mrShadow = contactShadow(2.4, 3.8, 0.5);
    mrShadow.position.set(-8.4, y0 + 0.012, -2.4);
    scene.add(mrShadow);
    const boreM = glowMat(0xc9f6ea, 0);
    const bore = new Mesh(new TorusGeometry(0.43, 0.02, 8, 48), boreM);
    bore.position.set(-8.4, y0 + 1.22, -3.0);
    scene.add(bore);
    add(
      slab(2.6, 0.9, 0.6, oak, -10.4, y0 + 0.45, 3.0),
      slab(2.64, 0.04, 0.64, solid, -10.4, y0 + 0.92, 3.0),
    );
    add(box(0.6, 0.38, 0.04, darkAlu, -10.4, y0 + 1.15, 2.9));
    put(prop(BASE, 'bitki', { h: 1.1 }, undefined, shadows), -4.4, y0, 5.0, 1, 0.8);
    put(prop(BASE, 'hemsire', { h: 1.66 }, undefined, shadows), -6.7, y0, -0.9, 0.2, 0.9);

    const desk = new Group();
    const arc = (r0: number, r1: number, a: number) => {
      const s = new Shape();
      s.absarc(0, 0, r1, -a, a, false);
      s.absarc(0, 0, r0, a, -a, true);
      return s;
    };
    const body = new Mesh(
      new ExtrudeGeometry(arc(1.95, 2.15, 0.7), {
        depth: 1.05,
        bevelEnabled: false,
        curveSegments: 40,
      }),
      oak,
    );
    body.rotation.x = -Math.PI / 2;
    const top = new Mesh(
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
    top.rotation.x = -Math.PI / 2;
    top.position.y = 1.06;
    desk.add(body, top);
    desk.rotation.y = -Math.PI / 2;
    desk.position.set(1.2, y0, -3.3);
    add(desk);
    const deskShadow = contactShadow(4.2, 1.4, 0.5);
    deskShadow.position.set(1.2, y0 + 0.012, -1.2);
    scene.add(deskShadow);
    put(prop(BASE, 'hemsire', { h: 1.66 }, undefined, shadows), 0.7, y0, -2.1, 0.1, 0.9);
    add(
      box(0.55, 0.36, 0.04, darkAlu, 2.0, y0 + 1.32, -1.75),
      box(0.05, 0.2, 0.05, darkAlu, 2.0, y0 + 1.14, -1.8),
    );
    for (const x of [-0.2, 1.2, 2.6]) pendant(x, FH - 0.18, -1.4);
    put(prop(BASE, 'saat', { w: 0.42 }), 1.2, y0 + 3.0, -3.32);
    for (const [x, z, ry] of [
      [6.2, 0.2, Math.PI / 2],
      [6.2, 1.4, Math.PI / 2],
      [8.8, 0.2, -Math.PI / 2],
      [8.8, 1.4, -Math.PI / 2],
    ] as const)
      put(prop(BASE, 'koltuk', { h: 0.95 }, undefined, shadows), x, y0, z, ry, 1.1);
    add(slab(0.9, 0.42, 1.6, oak, 7.5, y0 + 0.21, 0.8));
    for (const [x, z] of [
      [-3.0, -2.9],
      [4.4, -2.9],
      [11.2, -2.9],
      [11.2, 4.8],
    ] as const)
      put(prop(BASE, 'bitki', { h: 1.15 }, undefined, shadows), x, y0, z, r() * 6, 0.8);

    /* floors 1 and 2: rooms along the glass, the corridor wall behind them */
    for (const f of [1, 2]) back(-W / 2, W / 2, f, BACK);
    const readM = glowMat(0xffe6c4, 1.1);
    const unitPanel = new MeshStandardMaterial({ color: 0xf1efea, roughness: 0.7 });
    const outlet = new MeshStandardMaterial({ color: 0x9aa1a7, roughness: 0.6 });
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
    const hpl = new MeshStandardMaterial({ color: 0xdde0e2, roughness: 0.85 });
    const rail = new MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.5, metalness: 0.35 });
    const deck = new MeshStandardMaterial({ color: 0x8e9398, roughness: 0.8, metalness: 0.2 });
    const tube = (len: number, r: number) => new CylinderGeometry(r, r, len, 12);
    /** A thin laminate end panel with a round top rail and two posts. */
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
      put(prop(BASE, 'yatak', { w: 2.25 }, matte, shadows), x, y, BACK + 1.32, Math.PI / 2, 0);
      const s = contactShadow(1.4, 2.5, 0.45);
      s.position.set(x, y + 0.012, BACK + 1.32);
      scene.add(s);
      // thin head and foot panels, a slim deck under the mattress
      bedEnd(x + 0.04, y, BACK + 0.26, 0.78);
      bedEnd(x + 0.04, y, BACK + 2.39, 0.56);
      add(box(1.12, 0.04, 2.0, deck, x + 0.04, y + 0.42, BACK + 1.32));
      // an oak wall behind the bed and a bed-head unit: outlets, a light strip, a reading lamp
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

    /* floor 1: a patient room between two others */
    wall(-2.4, 1, BACK);
    wall(4.8, 1, BACK);
    wall(-9.6, 1, BACK);
    wall(12 - 4.8 + 2.4, 1, BACK);
    roomBed(1.6, y1);
    roomBed(-6, y1);
    roomBed(8.4, y1);
    put(prop(BASE, 'serum', { h: 1.95 }, undefined, shadows), 2.95, y1, BACK + 0.45, 0.4, 0.5);
    add(
      slab(0.5, 0.72, 0.46, oak, 0.05, y1 + 0.36, BACK + 0.35),
      slab(0.52, 0.03, 0.48, solid, 0.05, y1 + 0.735, BACK + 0.35),
    );
    put(prop(BASE, 'bitki', { h: 0.5 }), -0.05, y1 + 0.75, BACK + 0.3, 2);
    // a glass of water on the cabinet, a TV on the wall facing the bed
    const glassM = new MeshStandardMaterial({
      color: 0xe8f2f4,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
      depthWrite: false,
    });
    const waterM = new MeshStandardMaterial({
      color: 0xb9dbe2,
      transparent: true,
      opacity: 0.5,
      roughness: 0.1,
      depthWrite: false,
    });
    const cup = new Mesh(new CylinderGeometry(0.036, 0.03, 0.12, 20), glassM);
    cup.position.set(0.2, y1 + 0.81, BACK + 0.42);
    const water = new Mesh(new CylinderGeometry(0.032, 0.029, 0.08, 20), waterM);
    water.position.set(0.2, y1 + 0.79, BACK + 0.42);
    scene.add(water, cup);
    const tvM = new MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.35, metalness: 0.2 });
    const screenM = glowMat(0x22303c, 0.25);
    add(box(0.05, 0.66, 1.12, tvM, 4.7, y1 + 1.8, 1.3));
    scene.add(box(0.01, 0.6, 1.06, screenM, 4.672, y1 + 1.8, 1.3));
    put(
      prop(BASE, 'koltuk', { h: 0.95 }, undefined, shadows),
      -0.5,
      y1,
      1.7,
      Math.PI / 2 + 0.3,
      1.1,
    );
    put(prop(BASE, 'saat', { w: 0.34 }), 1.6, y1 + 2.95, BACK + 0.12);
    put(prop(BASE, 'hemsire', { h: 1.66 }, undefined, shadows), 3.4, y1, 2.0, -2.38, 0.9);

    /* floor 2: the maternity room */
    wall(-7.2, 2, BACK);
    wall(0.6, 2, BACK);
    wall(7.2, 2, BACK);
    roomBed(-4.9, y2);
    put(prop(BASE, 'besik', { w: 1.25 }, undefined, shadows), -2.1, y2, 0.3, Math.PI / 2, 1.2);
    put(prop(BASE, 'sallanan', { h: 1.05 }, undefined, shadows), 0.3, y2, 3.0, -2.3, 1.0);
    put(prop(BASE, 'bitki', { h: 1.1 }, undefined, shadows), -6.6, y2, 4.9, 0.5, 0.8);
    add(slab(0.5, 0.72, 0.46, oak, -6.65, y2 + 0.36, BACK + 0.35));
    put(prop(BASE, 'saat', { w: 0.34 }), -4.9, y2 + 2.95, BACK + 0.12);
    pendant(-3.4, 3 * FH - 0.18, 1.6);
    roomBed(3.9, y2);
    const father = walker(BASE, 'insan', 0.95);
    scene.add(father.group);
    const fShadow = contactShadow(0.9, 0.9, 0.4);
    scene.add(fShadow);

    /* the visitor walking in once the path is whole */
    const visitor = realPerson(BASE, 'insan');
    scene.add(visitor.group);
    const vShadow = contactShadow(0.9, 0.9, 0.4);
    scene.add(vShadow);

    const keys: Key[] = [
      { at: 0, pos: [-21, 3.4, 37], look: [1, 6.5, 0] },
      { at: 0.5, pos: [-13, 6, 48], look: [0, 1, 30] },
      { at: 1, pos: [-4.4, 2.5, 42.5], look: [-0.3, 0.2, 31] },
      { at: 1.5, pos: [-1.6, 2.4, 20], look: [-0.5, 1.8, 0] },
      { at: 2, pos: [-4.5, 1.7, 3.5], look: [-7.3, 1.0, -3.0] },
      { at: 2.5, pos: [6, 5.6, 14], look: [2, 5.5, 0] },
      { at: 3, pos: [0.2, 5.85, 5.3], look: [2.2, 5.05, BACK] },
      { at: 3.5, pos: [-5, 10, 14], look: [-2, 9.8, 0] },
      { at: 4, pos: [-0.6, 10.05, 5.3], look: [-3.6, 9.2, BACK] },
      { at: 4.5, pos: [8, 17, 34], look: [0, 8, 0] },
      { at: 5, pos: [-30, 17, 62], look: [3, 6, -4] },
    ];
    // tall phone screens: the caption sits under the subject, so look straight at it
    const TALL: Record<number, Key['look']> = {
      1: [-0.3, 0.2, 31],
      2: [-8.2, 1.0, -2.2],
      3: [1.6, 5.3, 2.5],
      4: [-3.1, 9.0, 0.9],
    };
    const path = new Journey(keys);
    const route = keys.map((k) => k.pos);
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, renderer, near, farB, sees);
    scene.add(blocks);
    let tuned = false;
    const TALL_POS: Record<number, Key['pos']> = { 3: [1.6, 7.4, 5.9] };
    const tall = new Journey(
      keys.map((k) => ({ ...k, pos: TALL_POS[k.at] ?? k.pos, look: TALL[k.at] ?? k.look })),
    );

    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tall : path).apply(camera, s);

      /* dawn turns into morning as the story goes on */
      const k = seg(s, 0, 5);
      scene.backgroundIntensity = lerp(0.95, 1.3, k);
      scene.environmentIntensity = lerp(0.6, 0.95, k);
      sun.intensity = lerp(1.6, 3.2, k);
      sun.position.set(70, lerp(14, 36, k), 38);
      hemi.intensity = lerp(0.45, 0.7, k);
      const night = 1 - seg(s, 0.8, 3.2);
      for (const m of lamps) m.emissiveIntensity = 6 * night;
      for (const g of lampGlow) g.visible = night > 0.05;

      /* 1: the missing pavers settle into the gap one by one, landed by the station */
      gap.forEach((g, i) => {
        const f = seg(s, 0.2 + i * 0.07, 0.42 + i * 0.07);
        const e = 1 - Math.pow(1 - f, 3);
        g.m.position.y = lerp(-0.2, 0, e);
        g.m.visible = f > 0;
        g.mat.emissiveIntensity = 0.14 * bump(s, 0.2 + i * 0.07, 0.4 + i * 0.07, 0.9, 1.4);
      });
      // the visitor walks the finished path, through the doors and on to the right
      const walkA = seg(s, 0.95, 1.65);
      const walkB = seg(s, 1.65, 1.95);
      const vx = lerp(-0.45, 4.5, walkB);
      const vz = walkB > 0 ? lerp(FRONT + 0.5, -0.5, walkB) : lerp(36, FRONT + 0.5, walkA);
      visitor.group.position.set(vx, walkB > 0 ? y0 : 0.07, vz);
      visitor.group.rotation.y = walkB > 0 ? 0.98 : Math.PI / 2;
      const going = (walkA > 0 && walkA < 1) || (walkB > 0 && walkB < 1);
      visitor.walk(dt, going ? 1 : 0);
      visitor.group.visible = s > 0.9 && s < 1.95;
      vShadow.position.set(vx, visitor.group.position.y + 0.015, vz);
      vShadow.visible = visitor.group.visible;
      const open = bump(s, 1.4, 1.58, 1.85, 2.05);
      for (const { d, side } of doors) d.position.x = side * (0.76 + 1.4 * open);

      /* the floor the camera visits brightens; its glass clears */
      for (let f = 0; f < 3; f++) {
        const on = bump(s, f + 1.4, f + 1.8, f + 2.3, f + 2.7);
        const m = panels[f];
        if (m) m.emissiveIntensity = 0.55 + on * 0.35;
        for (const l of floorLights[f] ?? []) l.intensity = 4 + on * 4;
        const g = glass[f];
        if (g) g.opacity = 0.32 - 0.28 * on;
      }

      /* 2: the MR room is in use */
      const scan = bump(s, 1.6, 1.9, 2.4, 2.7);
      boreM.emissiveIntensity = scan * (1.2 + Math.sin(t * 2.4) * 0.3);

      /* 4: the father walks to the cradle */
      const fw = seg(s, 3.15, 3.85);
      const fx = lerp(-1.0, -3.0, fw);
      const fz = lerp(4.6, 2.1, fw);
      father.group.position.set(fx, y2, fz);
      fShadow.position.set(fx, y2 + 0.012, fz);
      fShadow.visible = s > 3 && s < 4.6;
      father.group.rotation.y = lerp(2.24, -0.35, seg(s, 3.82, 3.98));
      if (fw > 0 && fw < 1) father.walk(dt, 1);
      else father.hold(HOLD);
      father.group.visible = s > 3 && s < 4.6;

      /* the sign: lit at dawn, a little brighter once the day has come */
      const lit = 1 + seg(s, 4.3, 4.9) * 0.5;
      signM.emissiveIntensity = 0.45 * lit;
      hM.emissiveIntensity = 0.9 * lit;
      name.material.emissiveIntensity = 0.55 * lit;

      /* cars: paint them once their models have arrived, and keep the street moving */
      for (const c of cars) {
        if (c.done) continue;
        c.car.group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const m = o.material as MeshStandardMaterial;
          if (/body/i.test(o.name) || m.name.includes('Body')) {
            // the paint is baked into the texture: tint a grey copy of it instead
            if (m.map) m.map = greyPaint(m.map);
            m.color.setHex(c.color);
            c.done = true;
          }
        });
      }
      for (const tr of traffic) {
        const x = ((((t * 7 + tr.off) % 180) + 180) % 180) - 90;
        tr.car.group.position.set(tr.dir * x, 0.03, tr.lane);
        tr.car.roll(dt * 7);
      }

      /* the far blocks: daylight, only a few windows still lit */
      if (!tuned && blocks.children.length > near.length) {
        tuned = true;
        blocks.traverse((o) => {
          if (
            o instanceof Mesh &&
            o.material instanceof MeshStandardMaterial &&
            o.material.emissiveMap
          )
            o.material.emissiveIntensity = 0.45;
        });
      }
    };
  });
};

export default init;
