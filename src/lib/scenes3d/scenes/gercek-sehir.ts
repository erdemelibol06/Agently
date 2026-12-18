/**
 * Gerçek Şehir: the Maket Şehir story over a real city at golden hour, seen from a drone.
 * The camera comes down district by district while the sun sets and the windows light up: the
 * motorway with real cars (and a small bump on the hard shoulder), the housing estate, the
 * hospital with an ambulance pulling in, the market street with stalls and shoppers, the park
 * with a dog walk and the glass towers of the business district. Each district gets a thin line
 * of light round it as its chapter arrives; the closing shot pulls back until the whole city
 * sits under one shield.
 * Stations: 0 opening, 1 motorway, 2 homes, 3 hospital, 4 market, 5 park and towers, 6 closing.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Fog,
  type Object3D,
  type PerspectiveCamera,
  PCFShadowMap,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import { box, clamp, DoubleSide, Journey, lerp, rng, seg } from '../sinema/kit';
import { addBloom, glow, modelBase, realCar, type RealCar, streetLamp } from '../sinema/real';
import { type BuildingSpec, city } from '../sinema/kent';
import { prop, surface } from '../sinema/esya';
import {
  cityShield,
  footShadows,
  groundStrip,
  grove,
  photoSky,
  repaint,
  scatter,
  sunOf,
  walkers,
} from '../sinema/sehir';
import { cinema } from '../sinema/run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  /** What the shot is about. */
  subj: P3;
  /** Screen side for the subject on wide screens (+1 right, -1 left), away from the caption. */
  side?: number;
  /** How far the subject is raised above centre on tall screens (default 0.12). */
  lift?: number;
  /** Distance factor on tall screens (default 1.2: a little farther than on wide ones). */
  mpull?: number;
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away and higher up, above the caption at the bottom.
 */
function framed(shots: Shot[], amount = 0.22) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number) =>
    shots.map((sh) => {
      const q = new Vector3(...sh.subj);
      const p = new Vector3(...sh.pos)
        .sub(q)
        .multiplyScalar(pull < 0 ? (sh.mpull ?? 1.2) : pull)
        .add(q);
      const d = q.clone().sub(p);
      const right = d.clone().normalize().cross(up).normalize();
      const look = q
        .clone()
        .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
        .addScaledVector(up, -d.length() * (lift < 0 ? (sh.lift ?? 0.12) : lift));
      return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
    });
  const wide = new Journey(make(amount, 1, 0));
  const tall = new Journey(make(0, -1, -1));
  return {
    apply(camera: PerspectiveCamera, s: number) {
      (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
    },
  };
}

/** A lit board with plain words (no brand), readable from its front (+z) only. */
function sign(text: string, color: string, bg: string, w: number, h: number, glowK = 0.9): Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.max(32, Math.round((512 * h) / w));
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.font = `800 ${Math.round(c.height * 0.64)}px "Public Sans", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height * 0.55);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return new Mesh(
    new PlaneGeometry(w, h),
    new MeshStandardMaterial({
      map: t,
      emissive: 0xffffff,
      emissiveMap: t,
      emissiveIntensity: glowK,
      roughness: 0.6,
    }),
  );
}

/** Canvas stripes for market awnings: colour and white. */
function stripes(color: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#f1ede4';
    g.fillRect(0, 0, 64, 8);
    g.fillStyle = color;
    for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 8, 8);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A painted helipad: white circle and an H, on a dark square. */
function helipad(size: number): Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#3d4248';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#f2f2ee';
    g.lineWidth = 12;
    g.beginPath();
    g.arc(128, 128, 96, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#f2f2ee';
    g.fillRect(84, 70, 22, 116);
    g.fillRect(150, 70, 22, 116);
    g.fillRect(84, 117, 88, 22);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const m = new Mesh(
    new PlaneGeometry(size, size),
    new MeshStandardMaterial({ map: t, roughness: 0.8 }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** A thin line of light round a district (a rounded rectangle on the ground). */
function outline(cx: number, cz: number, w: number, d: number, color: number) {
  const mat = new MeshBasicMaterial({
    // kept under the bloom threshold: a crisp line, not a glare over the district
    color: new Color(color).multiplyScalar(0.75),
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const g = new Group();
  const t = 0.9;
  const sides: [number, number, number, number][] = [
    [cx, cz - d / 2, w, t],
    [cx, cz + d / 2, w, t],
    [cx - w / 2, cz, t, d],
    [cx + w / 2, cz, t, d],
  ];
  const parts = sides.map(([x, z, sw, sd]) => {
    const m = new Mesh(new PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.25, z);
    m.scale.set(sw, sd, 1);
    g.add(m);
    return { m, sw, sd };
  });
  return {
    group: g,
    /** k 0..1 draws the line in, from the middle of each side outwards. */
    set(k: number) {
      mat.opacity = 0.9 * clamp(k * 1.4);
      for (const p of parts) p.m.scale.set(Math.max(0.01, p.sw * k), Math.max(0.01, p.sd * k), 1);
      g.visible = k > 0.001;
    },
  };
}

const ease = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};

/* --------------------------------------------------------------- layout (m) */

/** Sky photo: where its sun is (image u, v) and how far the sky is turned. */
const SUN_U = 0.594;
const SUN_V = 0.459;
const TURN = 3.4;
const HAZE = 0xa19f9c;

const MOTORWAY_Z = 150; // median line; eastbound (+x) lanes at z > 150
const LANES_E = [152.3, 156.0, 159.7, 163.4];
const LANES_W = [147.7, 144.0, 140.3, 136.6];
const SHOULDER = 166.3;
const BUMP_X = -30; // the two stopped cars on the hard shoulder

/** Districts: centre and size (x, z, w, d). */
const ESTATE = [-145, 25, 160, 160] as const;
const HOSPITAL = [28, 25, 140, 160] as const;
const MARKET = [185, 25, 130, 160] as const;
const PARK = [-145, -170, 160, 170] as const;
const TOWERS = [105, -170, 290, 170] as const;
const AMB_STOP = new Vector3(-4, 0, 66);
/** Extra colour per far block on top of its baked plaster: white, cream, grey, ochre, salmon. */
const FAR_TINTS = [
  [1.05, 1.05, 1.03],
  [1.04, 0.99, 0.88],
  [0.94, 0.96, 1.0],
  [1.04, 0.93, 0.76],
  [1.04, 0.92, 0.86],
] as const;

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-sehir');
  return cinema(env, { bg: HAZE, fog: [900, 3600], exposure: 1.1, fov: 38 }, (world) => {
    const { scene, camera, small, renderer } = world;
    // a drone keeps its distance: a far near plane keeps the depth exact on thin ground layers
    camera.near = 2;
    camera.far = 8000;
    camera.updateProjectionMatrix();
    photoSky(world, `${BASE}/gok.webp`, TURN, 0.85);
    addBloom(world, small ? 0.32 : 0.42, 0.5, 0.9);

    /* ---------------------------------------------------------- light */
    const sunDir = sunOf(SUN_U, SUN_V, TURN, 0.32);
    const sun = new DirectionalLight(0xffcf9c, 4);
    scene.add(sun, sun.target);
    const hemi = new HemisphereLight(0xa8bfd8, 0x50463a, 0.35);
    scene.add(hemi);
    if (!small) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera;
      c.left = -190;
      c.right = 190;
      c.top = 190;
      c.bottom = -190;
      c.near = 10;
      c.far = 900;
      c.updateProjectionMatrix();
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.6;
    }

    /* ---------------------------------------------------------- camera route */
    const move = framed([
      { at: 0, pos: [-560, 250, 470], subj: [-40, 10, -20] },
      { at: 0.5, pos: [-230, 90, 300], subj: [-60, 0, 150] },
      { at: 1, pos: [-92, 26, 214], subj: [-34, 1, 162], side: 1, mpull: 1.5, lift: 0.16 },
      { at: 1.5, pos: [-130, 95, 205], subj: [-140, 10, 90] },
      { at: 2, pos: [-250, 78, 120], subj: [-145, 18, 30], side: 1, mpull: 1.35, lift: 0.16 },
      { at: 2.5, pos: [-120, 110, 150], subj: [-10, 10, 50] },
      { at: 3, pos: [-60, 52, 130], subj: [18, 10, 45], side: 1, mpull: 1.5, lift: 0.16 },
      { at: 3.5, pos: [130, 60, 170], subj: [182, 6, 80] },
      { at: 4, pos: [182, 8, 96], subj: [185, 2, 58], side: 1, mpull: 1.3, lift: 0.1 },
      { at: 4.5, pos: [40, 150, 40], subj: [-60, 10, -130] },
      { at: 5, pos: [-275, 70, -50], subj: [-110, 30, -175], side: 1 },
      { at: 5.5, pos: [-420, 190, 120], subj: [-60, 20, -80] },
      { at: 6, pos: [-760, 430, 640], subj: [0, 0, -30], mpull: 1.6, lift: 0.02 },
    ]);

    /* ---------------------------------------------------------- materials */
    const lawn = surface(BASE, { map: 'cim', repeat: [1, 1], color: 0x8fb56a, roughness: 1 });
    const road = surface(BASE, {
      map: 'asfalt',
      normal: 'asfalt-n',
      repeat: [1, 1],
      color: 0x5c5f66,
      roughness: 0.9,
      normalScale: 0.5,
    });
    const paved = surface(BASE, {
      map: 'parke',
      normal: 'parke-n',
      repeat: [1, 1],
      color: 0xb5b1aa,
      roughness: 0.85,
    });
    const roof = surface(BASE, { map: 'cati', repeat: [1, 1], color: 0xe2ddd4, roughness: 0.95 });
    const paint = new MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.6 });
    const concrete = new MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.85 });
    const metal = new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.8 });
    const water = new MeshStandardMaterial({
      color: 0x2e4b58,
      roughness: 0.04,
      metalness: 0.4,
      envMapIntensity: 1.2,
    });
    const pool = new MeshStandardMaterial({
      color: 0x3fa6c4,
      roughness: 0.05,
      metalness: 0.2,
      envMapIntensity: 1,
    });

    /* ---------------------------------------------------------- ground and roads */
    const earth = groundStrip((small ? 680 : 900) * 2 + 20, (small ? 680 : 900) * 2 + 20, road, 7);
    scene.add(earth);
    const roads: [number, number, number, number][] = [
      // x, z, w (along x), d (along z)
      [0, MOTORWAY_Z, 3000, 36],
      [0, 120, 1600, 13],
      [-55, -280, 19, 800],
      [105, -280, 14, 800],
      [-232, -280, 14, 800],
      [262, -280, 14, 800],
      [0, -72, 1600, 16],
      [0, -265, 1600, 14],
      [0, -480, 1600, 14],
      [-420, -280, 14, 800],
      [430, -280, 14, 800],
      [0, 300, 3000, 14],
      [-150, 500, 14, 700],
      [180, 500, 14, 700],
    ];
    for (const [x, z, w, d] of roads) {
      const m = groundStrip(w, d, road, 7);
      m.position.set(x, 0.04, z);
      scene.add(m);
    }
    // lane lines: dashes on the motorway and the avenues, solid edge lines
    const dash = new BoxGeometry(1, 0.02, 1);
    const dashes: Matrix4[] = [];
    const addDash = (x: number, z: number, w: number, d: number) =>
      dashes.push(new Matrix4().makeScale(w, 1, d).setPosition(x, 0.07, z));
    for (let x = -1400; x < 1400; x += 12) {
      for (const z of [154.15, 157.85, 161.55, 145.85, 142.15, 138.45]) addDash(x, z, 6, 0.16);
    }
    for (const z of [165.0, 135.0]) addDash(0, z, 2800, 0.2);
    for (let z = -660; z < 112; z += 9) addDash(-55, z, 0.16, 4.5);
    for (let x = -780; x < 780; x += 9) addDash(x, -72, 4.5, 0.16);
    const marks = new InstancedMesh(dash, paint, dashes.length);
    dashes.forEach((m, i) => marks.setMatrixAt(i, m));
    marks.instanceMatrix.needsUpdate = true;
    marks.receiveShadow = true;
    scene.add(marks);
    // the motorway median: a concrete barrier; guard rails on both edges
    scene.add(box(2800, 0.9, 0.7, concrete, 0, 0.45, MOTORWAY_Z));
    for (const z of [168.2, 131.8]) scene.add(box(2800, 0.32, 0.12, metal, 0, 0.62, z));
    // lamp columns on the median
    for (let x = -600; x <= 600; x += 45) {
      for (const turn of [0, Math.PI]) {
        const l = streetLamp();
        l.scale.setScalar(1.45);
        l.position.set(x, 0.9, MOTORWAY_Z);
        l.rotation.y = turn + Math.PI / 2;
        scene.add(l);
      }
    }

    /* ---------------------------------------------------------- the districts */
    const r = rng(67);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    const feet: [number, number, number, number][] = [];
    const add = (b: BuildingSpec, isNear: boolean) => {
      (isNear ? near : far).push(b);
      feet.push([b.x, b.z, b.nx * 3, b.nz * 3]);
    };
    let style = 0;

    // housing estate: six blocks of flats round a garden with a pool
    const [ex, ez] = ESTATE;
    const garden = groundStrip(150, 150, lawn, 10);
    garden.position.set(ex, 0.06, ez);
    scene.add(garden);
    for (const [x, z, f] of [
      [-190, 72, 12],
      [-145, 78, 14],
      [-100, 72, 12],
      [-190, -22, 13],
      [-145, -28, 11],
      [-100, -22, 13],
    ] as const)
      add({ x, z, nx: 7, nz: 4, floors: f, style: style++ * 3, homes: true }, true);
    const deck = groundStrip(40, 22, paved, 3);
    deck.position.set(ex, 0.09, ez);
    scene.add(deck);
    const basin = new Mesh(new PlaneGeometry(26, 11), pool);
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(ex, 0.12, ez);
    scene.add(basin);
    scene.add(box(27, 0.3, 0.5, concrete, ex, 0.2, ez - 5.75));
    scene.add(box(27, 0.3, 0.5, concrete, ex, 0.2, ez + 5.75));
    scene.add(box(0.5, 0.3, 12, concrete, ex - 13.25, 0.2, ez));
    scene.add(box(0.5, 0.3, 12, concrete, ex + 13.25, 0.2, ez));
    // footpaths from the blocks to the pool
    for (const [x, z, w, d] of [
      [ex, ez + 28, 3, 34],
      [ex, ez - 26, 3, 30],
      [ex - 45, ez, 50, 3],
      [ex + 45, ez, 50, 3],
    ] as const) {
      const p = groundStrip(w, d, paved, 3);
      p.position.set(x, 0.08, z);
      scene.add(p);
    }
    // a low wall round the estate
    for (const [x, z, w, d] of [
      [ex, ez + 80, 160, 0.4],
      [ex, ez - 80, 160, 0.4],
      [ex - 80, ez, 0.4, 160],
      [ex + 80, ez, 0.4, 160],
    ] as const)
      scene.add(box(w, 1.6, d, concrete, x, 0.8, z));

    // hospital: a glass main building, a wing with a helipad, parking
    const [hx, hz] = HOSPITAL;
    const forecourt = groundStrip(130, 150, paved, 3.5);
    forecourt.position.set(hx, 0.06, hz);
    scene.add(forecourt);
    const glassM = new MeshStandardMaterial({
      color: 0x7f9fb3,
      roughness: 0.06,
      metalness: 0.85,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.3,
    });
    const hospital = prop(BASE, 'hastane', { h: 30 }, (m) => {
      m.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const mat = o.material as MeshStandardMaterial;
        if (mat.name.includes('glass_curtain')) o.material = glassM;
      });
    });
    hospital.scale.set(1.25, 1, 1.25);
    hospital.position.set(hx - 6, 0.06, hz + 30);
    scene.add(hospital);
    const wing: BuildingSpec = { x: hx + 4, z: hz - 38, nx: 14, nz: 6, floors: 7, style: 4 };
    add(wing, true);
    feet.push([hx - 6, hz + 30, 38, 40]);
    const pad = helipad(17);
    pad.position.set(wing.x + 9, 21.2, wing.z);
    scene.add(pad);
    // the name on the roof edge and the emergency entrance with its canopy
    const name = sign('HASTANE', '#ffffff', '#1d5d8f', 22, 3.4, 0.5);
    name.position.set(hx - 6, 31.8, hz + 30 + 19.2);
    scene.add(name);
    scene.add(box(22.6, 3.8, 0.4, concrete, hx - 6, 31.8, hz + 30 + 18.95));
    const canopy = box(14, 0.6, 7, concrete, AMB_STOP.x, 4.2, AMB_STOP.z + 2);
    scene.add(canopy);
    for (const dx of [-6.5, 6.5])
      scene.add(box(0.4, 4, 0.4, concrete, AMB_STOP.x + dx, 2, AMB_STOP.z + 5.2));
    const acil = sign('ACİL', '#ffffff', '#c8262c', 6, 1.4, 0.8);
    acil.position.set(AMB_STOP.x, 4.2, AMB_STOP.z + 5.52);
    scene.add(acil);

    // market street: a pedestrian street between two rows of shops, stalls down the middle
    const [mx, mz] = MARKET;
    const street = groundStrip(24, 160, paved, 3);
    street.position.set(mx, 0.07, mz);
    scene.add(street);
    const rowL: BuildingSpec[] = [];
    const rowR: BuildingSpec[] = [];
    for (let z = mz - 66, i = 0; z < mz + 70; i++) {
      const nz = 4 + (i % 3);
      const zc = z + (nz * 3) / 2;
      const floors = 4 + ((i * 7) % 4);
      const L = { x: mx - 12 - 12, z: zc, nx: 8, nz, floors, style: style++ };
      const R = { x: mx + 12 + 12, z: zc, nx: 8, nz, floors: floors + (i % 2), style: style++ };
      add(L, true);
      add(R, true);
      rowL.push(L);
      rowR.push(R);
      z += nz * 3;
    }
    const awningColors = ['#b8432f', '#2f6f5a', '#29567f', '#b5782a', '#6b4a7e'];
    const trades: [string, string][] = [
      ['FIRIN', '#ffd38a'],
      ['KAFE', '#ffffff'],
      ['ÇİÇEKÇİ', '#c9f2d6'],
      ['KIRTASİYE', '#ffe28f'],
      ['MANAV', '#d7f5a0'],
      ['TERZİ', '#e4d4ff'],
      ['OPTİK', '#ffffff'],
      ['ECZANE', '#b9f5c8'],
      ['KUAFÖR', '#ffd6e6'],
    ];
    let ti = 0;
    [...rowL.map((b) => [b, 1] as const), ...rowR.map((b) => [b, -1] as const)].forEach(
      ([b, side], i) => {
        const len = b.nz * 3 - 0.6;
        const faceX = b.x + side * ((b.nx * 3) / 2);
        const tex = stripes(awningColors[i % awningColors.length] ?? '#b8432f');
        tex.repeat.set(len / 2, 1);
        tex.wrapS = 1000;
        const aw = new Mesh(
          new BoxGeometry(2.2, 0.08, len),
          new MeshStandardMaterial({ map: tex, roughness: 0.9, side: DoubleSide }),
        );
        aw.position.set(faceX + side * 1.0, 3.05, b.z);
        aw.rotation.z = side * -0.32;
        scene.add(aw);
        const t = trades[ti++ % trades.length];
        if (!t) return;
        const sg = sign(t[0], t[1], '#141619', Math.min(6, len * 0.6), 0.75, 0.75);
        sg.position.set(faceX + side * 0.08, 3.75, b.z);
        sg.rotation.y = (side * Math.PI) / 2;
        scene.add(sg);
      },
    );
    // the stall model's canvas is a cold blue: a bazaar's awnings are red, orange and cream
    const warmStall = (m: Object3D) => {
      m.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const mat of [o.material].flat() as MeshStandardMaterial[]) {
          if (!mat.map || mat.userData.warm) continue;
          mat.userData.warm = true;
          mat.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
              float bl = smoothstep(0.04, 0.16, diffuseColor.b - max(diffuseColor.r, diffuseColor.g * 0.95));
              float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.2, 0.1) * (0.3 + 1.1 * lum), bl);`,
            );
          };
          mat.needsUpdate = true;
        }
      });
    };
    const stalls: Group[] = [];
    for (let k = 0; k < (small ? 6 : 10); k++) {
      const z = mz - 52 + k * 11;
      for (const dx of k % 2 ? [-3.2] : [3.2]) {
        const st = prop(BASE, 'tezgah', { h: 3.3 }, warmStall);
        st.position.set(mx + dx, 0.07, z);
        st.rotation.y = dx < 0 ? Math.PI / 2 : -Math.PI / 2;
        scene.add(st);
        stalls.push(st);
      }
    }

    // park: lawn, a pond with a path round it, trees
    const [px, pz] = PARK;
    const parkLawn = groundStrip(160, 170, lawn, 10);
    parkLawn.position.set(px, 0.06, pz);
    scene.add(parkLawn);
    const pond = new Mesh(new CircleGeometry(1, 48), water);
    pond.rotation.x = -Math.PI / 2;
    pond.scale.set(30, 19, 1);
    pond.position.set(px + 5, 0.1, pz);
    scene.add(pond);
    const shore = new Mesh(new RingGeometry(1, 1.06, 64), concrete);
    shore.rotation.x = -Math.PI / 2;
    shore.scale.set(30, 19, 1);
    shore.position.set(px + 5, 0.12, pz);
    scene.add(shore);
    const pathR = [40, 28] as const;
    const ring = new Mesh(new RingGeometry(1, 1.1, 96), paved);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(pathR[0], pathR[1], 1);
    ring.position.set(px + 5, 0.09, pz);
    scene.add(ring);

    // business district: glass towers on a paved plaza
    const [tx, tz] = TOWERS;
    const plaza = groundStrip(150, 120, paved, 3.5);
    plaza.position.set(tx - 60, 0.06, tz + 5);
    scene.add(plaza);
    const towers: Group[] = [];
    for (const [x, z, h, turn] of [
      [30, -175, 150, 0],
      [92, -150, 118, Math.PI / 2],
      [50, -232, 104, Math.PI],
    ] as const) {
      const t = prop(BASE, 'kule', { h });
      t.position.set(x, 0.06, z);
      t.rotation.y = turn;
      scene.add(t);
      towers.push(t);
      feet.push([x, z, 50, 50]);
    }
    for (const [x, z, f] of [
      [170, -120, 16],
      [215, -195, 20],
      [160, -230, 12],
      [-20, -120, 10],
    ] as const)
      add({ x, z, nx: 8, nz: 8, floors: f, style: style++ }, false);

    const trees: [number, number, number, number][] = [];
    const tr = rng(9);
    const tree = (x: number, z: number, h = 10) =>
      trees.push([x, z, h * (0.85 + tr() * 0.3), tr() * 6.28]);

    /* the rest of the city: a street grid of blocks (ada). Each block is a kerbed pavement slab
       with flats along its streets and a green courtyard behind, or low houses, a car park or a
       pocket park. Nothing is left as bare ground. */
    const cityR = small ? 680 : 900;
    const X_LINES: [number, number][] = [
      [-cityR, 0],
      [-760, 12],
      [-600, 12],
      [-420, 14],
      [-232, 14],
      [-55, 19],
      [105, 14],
      [262, 14],
      [430, 14],
      [600, 12],
      [760, 12],
      [cityR, 0],
    ];
    const Z_LINES: [number, number][] = [
      [-cityR, 0],
      [-680, 12],
      [-480, 14],
      [-265, 14],
      [-72, 16],
      [120, 13],
      [MOTORWAY_Z, 36],
      [300, 14],
      [500, 12],
      [700, 12],
      [cityR, 0],
    ];
    const spans = (lines: [number, number][]) => {
      const out: [number, number][] = [];
      const inside = lines.filter(([v]) => Math.abs(v) <= cityR).sort((a, b) => a[0] - b[0]);
      for (let i = 0; i + 1 < inside.length; i++) {
        const [a, wa] = inside[i] ?? [0, 0];
        const [b, wb] = inside[i + 1] ?? [0, 0];
        const lo = a + wa / 2;
        const hi = b - wb / 2;
        const len = hi - lo;
        if (len < 30) continue;
        // secondary streets (9 m) split long spans into blocks of about 80 m
        const k = Math.max(1, Math.round(len / 80));
        const cell = (len - (k - 1) * 9) / k;
        for (let c = 0; c < k; c++) out.push([lo + c * (cell + 9), lo + c * (cell + 9) + cell]);
      }
      return out;
    };
    const taken = [ESTATE, HOSPITAL, MARKET, PARK, TOWERS];
    const slabs: Matrix4[] = [];
    const greens: Matrix4[] = [];
    const lots: Matrix4[] = [];
    const blobs: Matrix4[] = [];
    const parkedAt: [number, number, number, number][] = [];
    const parkedSuv: [number, number, number, number][] = [];
    const fill = rng(670);
    const slab = (x0: number, z0: number, x1: number, z1: number, y: number, list: Matrix4[]) =>
      list.push(
        new Matrix4()
          .makeScale(x1 - x0, y, z1 - z0)
          .setPosition((x0 + x1) / 2, y / 2, (z0 + z1) / 2),
      );
    // a tree: a real one near the route, a cheap leafy blob far away
    const nearRoute = (x: number, z: number) => Math.hypot(x + 40, z - 20) < (small ? 260 : 380);
    const greenTree = (x: number, z: number, h: number) => {
      if (nearRoute(x, z)) tree(x, z, h);
      else
        blobs.push(
          new Matrix4().compose(
            new Vector3(x, h * 0.62, z),
            new Quaternion(),
            new Vector3(h * 0.36, h * 0.42, h * 0.36),
          ),
        );
    };
    // a row of buildings along one street edge, facing it, with gaps between them
    const row = (x0: number, x1: number, zc: number, nz: number, low: boolean, alongX: boolean) => {
      let x = x0 + 2;
      let nx = low ? 3 + Math.floor(fill() * 3) : 5 + Math.floor(fill() * 4);
      for (
        ;
        x + nx * 3 <= x1 - 2;
        nx = low ? 3 + Math.floor(fill() * 3) : 5 + Math.floor(fill() * 4)
      ) {
        const dist = Math.hypot(x, zc);
        const floors = low
          ? 2 + Math.floor(fill() * 3)
          : fill() < 0.1
            ? 10 + Math.floor(fill() * 6)
            : 4 + Math.floor(fill() * (dist < 450 ? 5 : 4));
        const c = x + (nx * 3) / 2;
        add(
          alongX
            ? { x: c, z: zc, nx, nz, floors, style: style++ }
            : { x: zc, z: c, nx: nz, nz: nx, floors, style: style++ },
          false,
        );
        x += nx * 3 + 4 + fill() * 6;
      }
    };
    for (const [x0, x1] of spans(X_LINES))
      for (const [z0, z1] of spans(Z_LINES)) {
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        if (
          taken.some(
            ([tx0, tz0, tw, td]) =>
              Math.abs(cx - tx0) < (tw + x1 - x0) / 2 - 4 &&
              Math.abs(cz - tz0) < (td + z1 - z0) / 2 - 4,
          )
        )
          continue;
        // the kerbed pavement of the block
        slab(x0, z0, x1, z1, 0.16, slabs);
        const ix0 = x0 + 3;
        const ix1 = x1 - 3;
        const iz0 = z0 + 3;
        const iz1 = z1 - 3;
        // the strip north of the motorway is a green belt: the drone flies low over it
        const belt = cz > MOTORWAY_Z && cz < 300 && cx > -260 && cx < 110;
        const roll = belt ? 0.15 : fill();
        if (roll < 0.1 && Math.hypot(cx, cz) < 700) {
          // a car park: rows of parked cars
          slab(ix0, iz0, ix1, iz1, 0.24, lots);
          for (let z = iz0 + 4; z < iz1 - 3; z += 12)
            for (let x = ix0 + 2; x < ix1 - 2; x += 2.9)
              if (fill() < 0.72)
                (fill() < 0.3 ? parkedSuv : parkedAt).push([
                  x,
                  z + (Math.floor((z - iz0) / 12) % 2 ? 2.5 : 0),
                  1.5,
                  Math.PI / 2 + (fill() < 0.5 ? 0 : Math.PI),
                ]);
          continue;
        }
        if (roll < 0.22) {
          // a pocket park
          slab(ix0, iz0, ix1, iz1, 0.3, greens);
          const n = Math.floor(((ix1 - ix0) * (iz1 - iz0)) / (belt ? 900 : 260));
          for (let k = 0; k < n; k++)
            greenTree(ix0 + 3 + fill() * (ix1 - ix0 - 6), iz0 + 3 + fill() * (iz1 - iz0 - 6), 9);
          continue;
        }
        const low = roll < 0.36;
        const nz = low ? 3 + Math.floor(fill() * 2) : 4;
        const deep = nz * 3;
        const wide = ix1 - ix0 >= iz1 - iz0;
        // rows along the two long edges, a garden courtyard between them
        if (wide) {
          row(ix0, ix1, iz0 + deep / 2 + 1, nz, low, true);
          if (iz1 - iz0 > deep * 2 + 8) row(ix0, ix1, iz1 - deep / 2 - 1, nz, low, true);
        } else {
          row(iz0, iz1, ix0 + deep / 2 + 1, nz, low, false);
          if (ix1 - ix0 > deep * 2 + 8) row(iz0, iz1, ix1 - deep / 2 - 1, nz, low, false);
        }
        const gx0 = wide ? ix0 + 2 : ix0 + deep + 3;
        const gx1 = wide ? ix1 - 2 : ix1 - deep - 3;
        const gz0 = wide ? iz0 + deep + 3 : iz0 + 2;
        const gz1 = wide ? iz1 - deep - 3 : iz1 - 2;
        if (gx1 - gx0 > 6 && gz1 - gz0 > 6) {
          slab(gx0, gz0, gx1, gz1, 0.3, greens);
          const n = Math.floor(((gx1 - gx0) * (gz1 - gz0)) / 320);
          for (let k = 0; k < n; k++)
            greenTree(gx0 + 2 + fill() * (gx1 - gx0 - 4), gz0 + 2 + fill() * (gz1 - gz0 - 4), 8);
        }
      }
    const unit = new BoxGeometry(1, 1, 1);
    const layer = (
      list: Matrix4[],
      mat: MeshStandardMaterial,
      tintK = 0,
      geo: BoxGeometry | IcosahedronGeometry = unit,
    ) => {
      const im = new InstancedMesh(geo, mat, list.length);
      const c = new Color();
      list.forEach((m, i) => {
        im.setMatrixAt(i, m);
        if (tintK) im.setColorAt(i, c.setScalar(1 - tintK / 2 + fill() * tintK));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.receiveShadow = true;
      scene.add(im);
      return im;
    };
    layer(slabs, new MeshStandardMaterial({ color: 0xb4ada2, roughness: 0.95 }), 0.12);
    layer(greens, new MeshStandardMaterial({ color: 0x5d7a3c, roughness: 1 }), 0.25);
    layer(lots, new MeshStandardMaterial({ color: 0x55575c, roughness: 0.9 }), 0.1);
    const crowns = layer(
      blobs,
      new MeshStandardMaterial({ color: 0x4f6b35, roughness: 1, flatShading: true }),
      0.35,
      new IcosahedronGeometry(1, 1),
    );
    crowns.castShadow = true;
    // parked cars stand on the car park's surface, not sunk into it
    for (const g of [grove(BASE, 'hatchback', parkedAt), grove(BASE, 'suv', parkedSuv)]) {
      g.position.y = 0.24;
      scene.add(g);
    }

    /* beyond the city: dry Anatolian hills, hazy in the evening air */
    const hillGeo = new PlaneGeometry(9000, 9000, small ? 90 : 160, small ? 90 : 160);
    hillGeo.rotateX(-Math.PI / 2);
    const hp = hillGeo.getAttribute('position');
    const hc: number[] = [];
    const hcol = new Color();
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const z = hp.getZ(i);
      const rr = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const k = clamp((rr - (cityR + 180)) / 1500);
      const ridge =
        140 +
        110 * Math.sin(a * 3 + 1.3) +
        70 * Math.sin(a * 7 + 0.4) +
        35 * Math.sin(a * 13 + rr * 0.004);
      const y = k * k * (3 - 2 * k) * Math.max(60, ridge) + k * 18 * Math.sin(x * 0.01 + z * 0.013);
      hp.setY(i, y - 0.4);
      hcol.setRGB(0.55 + 0.12 * k, 0.53 + 0.04 * k, 0.4 - 0.04 * k);
      hc.push(hcol.r, hcol.g, hcol.b);
    }
    hillGeo.setAttribute('color', new Float32BufferAttribute(hc, 3));
    hillGeo.computeVertexNormals();
    const huv = hillGeo.getAttribute('uv');
    for (let i = 0; i < huv.count; i++) huv.setXY(i, huv.getX(i) * 450, huv.getY(i) * 450);
    const hillMat = surface(BASE, { map: 'cim', repeat: [1, 1], color: 0xffffff, roughness: 1 });
    hillMat.vertexColors = true;
    const hills = new Mesh(hillGeo, hillMat);
    hills.receiveShadow = true;
    scene.add(hills);
    const sees = () => true;
    const blocks = city(BASE, renderer, near, far, sees, {
      // white, cream, light grey, soft salmon and sand: the usual render colours of flats
      // smooth render, not the kit's warm stucco photo: the colour comes from the tint alone
      tints: [
        [0.74, 0.72, 0.68],
        [0.76, 0.7, 0.6],
        [0.66, 0.67, 0.68],
        [0.76, 0.66, 0.5],
        [0.74, 0.65, 0.58],
      ],
      instancedFar: true,
      farLit: 0.3,
      farTint: () => {
        const k = 0.9 + fill() * 0.16;
        const t = FAR_TINTS[Math.floor(fill() * FAR_TINTS.length)] ?? [1, 1, 1];
        return [t[0] * k, t[1] * k, t[2] * k] as const;
      },
      look(m, kind) {
        if (kind === 'plaster') {
          m.emissiveIntensity = 0;
          m.map = null;
          m.roughness = 0.92;
          m.metalness = 0;
          m.needsUpdate = true;
        }
        if (kind === 'glass') {
          // evening glass: it mirrors the sky until the rooms behind it light up
          m.opacity = 0.62;
          m.color.set(0x55697a);
          m.roughness = 0.05;
          m.metalness = 0.55;
        }
      },
      ready(g) {
        roofs(g);
        g.traverse((o) => {
          if (o instanceof InstancedMesh && o.material instanceof MeshBasicMaterial)
            rooms.push({ m: o.material, c: o.material.color.clone() });
          if (o instanceof Mesh)
            for (const mm of [o.material].flat() as MeshStandardMaterial[])
              if (mm.emissiveMap && mm.emissiveIntensity > 1 && !farLit.includes(mm))
                farLit.push(mm);
          if (o instanceof Mesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
      },
    });
    const rooms: { m: MeshBasicMaterial; c: Color }[] = [];
    const farLit: MeshStandardMaterial[] = [];
    const roofs = (g: Group) => {
      g.traverse((o) => {
        if (!(o instanceof Mesh) || !Array.isArray(o.material)) return;
        const list = o.material as MeshStandardMaterial[];
        o.material = list.map((m, i) => (i === 2 ? roof : m));
      });
    };
    roofs(blocks);
    scene.add(blocks);
    scene.add(footShadows(feet, small ? 0.5 : 0.35));

    // rooftops: stair houses and the solar water heaters seen on Turkish roofs
    const housing: Matrix4[] = [];
    const panels: Matrix4[] = [];
    const tanks: Matrix4[] = [];
    const q = new Quaternion();
    for (const b of [...near, ...far]) {
      const top = b.floors * 3;
      const rr = rng(Math.round(b.x * 13 + b.z * 7));
      housing.push(
        new Matrix4().compose(
          new Vector3(b.x + (rr() - 0.5) * b.nx, top + 1.3, b.z + (rr() - 0.5) * b.nz),
          q.identity(),
          new Vector3(4, 2.6, 4),
        ),
      );
      const n = 1 + Math.floor(rr() * 4);
      for (let k = 0; k < n; k++) {
        const x = b.x + (rr() - 0.5) * (b.nx * 3 - 5);
        const z = b.z + (rr() - 0.5) * (b.nz * 3 - 5);
        q.setFromAxisAngle(new Vector3(1, 0, 0), -0.6);
        panels.push(
          new Matrix4().compose(new Vector3(x, top + 0.9, z), q, new Vector3(2, 0.06, 1.6)),
        );
        q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
        tanks.push(
          new Matrix4().compose(new Vector3(x, top + 1.7, z - 0.9), q, new Vector3(1, 1, 1)),
        );
      }
    }
    const instanced = (
      geo: BoxGeometry | CylinderGeometry,
      mat: MeshStandardMaterial,
      list: Matrix4[],
    ) => {
      const im = new InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = true;
      im.receiveShadow = true;
      scene.add(im);
    };
    instanced(new BoxGeometry(1, 1, 1), concrete, housing);
    instanced(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({ color: 0x1d2a3a, roughness: 0.2, metalness: 0.5 }),
      panels,
    );
    instanced(
      new CylinderGeometry(0.28, 0.28, 2, 10),
      new MeshStandardMaterial({ color: 0xe6e4df, roughness: 0.5 }),
      tanks,
    );

    /* ---------------------------------------------------------- trees */
    // along the avenues
    for (let z = -640; z < 105; z += small ? 26 : 16) {
      tree(-66, z, 9);
      tree(-44, z + 8, 9);
    }
    for (let x = -700; x < 700; x += small ? 30 : 18) {
      if (Math.abs(x - 185) < 20) continue;
      tree(x, -82, 9);
      tree(x + 9, -62, 9);
    }
    // the estate garden and the park
    for (const [x, z] of scatter(
      3,
      small ? 18 : 34,
      [ex - 70, ez - 55, ex + 70, ez + 55],
      9,
      (x, z) => Math.abs(x - ex) > 18 || Math.abs(z - ez) > 12,
    ))
      tree(x, z, 11);
    for (const [x, z] of scatter(
      5,
      small ? 34 : 70,
      [px - 76, pz - 80, px + 76, pz + 80],
      8,
      (x, z) => {
        const e = ((x - px - 5) / 44) ** 2 + ((z - pz) / 32) ** 2;
        return e > 1.15 || e < 0.6 ? e > 0.62 : false;
      },
    ))
      tree(x, z, 13);
    // the motorway verges
    for (let x = -560; x < 560; x += small ? 40 : 24) {
      tree(x, 176 + tr() * 6, 10);
      tree(x + 11, 124 - 10 - tr() * 4, 10);
    }
    scene.add(
      grove(BASE, 'agac', trees, (m) => {
        m.alphaTest = 0.2;
        m.transparent = false;
        // mipmaps average the leaf cut-outs away at a distance, leaving bare trunks
        if (m.map) {
          m.map.generateMipmaps = false;
          m.map.minFilter = LinearFilter;
          m.map.needsUpdate = true;
        }
        m.side = DoubleSide;
        m.color.multiplyScalar(0.92);
      }),
    );
    scene.add(
      footShadows(
        trees.map(([x, z, h]) => [x, z, h * 0.32, h * 0.32]),
        0.25,
      ),
    );

    /* ---------------------------------------------------------- traffic */
    const paints = [0xb8b9bb, 0x1c2a44, 0x8a1f1f, 0xe8e8e6, 0x2b2b2e, 0x4a5a4e, 0x9a9da3, 0x23466b];
    const traffic: {
      car: RealCar;
      lane: number;
      x0: number;
      v: number;
      dir: number;
      painted: boolean;
      c: number;
    }[] = [];
    const nCars = small ? 10 : 20;
    for (let i = 0; i < nCars; i++) {
      const east = i % 2 === 0;
      const lanes = east ? LANES_E : LANES_W;
      const lane = lanes[Math.floor(i / 2) % 4] ?? 152;
      const car = i % 3 === 0 ? realCar(BASE, 'suv') : realCar(BASE, 'hatchback');
      car.group.rotation.y = east ? 0 : Math.PI;
      car.lights(true);
      scene.add(car.group);
      traffic.push({
        car,
        lane,
        x0: r() * 1200,
        v: 20 + (Math.floor(i / 2) % 4) * 2.5 + r() * 2,
        dir: east ? 1 : -1,
        painted: false,
        c: paints[i % paints.length] ?? 0xb8b9bb,
      });
    }
    // the bump on the hard shoulder: two cars with hazard lights, a warning triangle
    const stopA = realCar(BASE, 'hatchback');
    const stopB = realCar(BASE, 'suv');
    stopA.group.position.set(BUMP_X, 0.04, SHOULDER);
    stopB.group.position.set(BUMP_X - 5.4, 0.04, SHOULDER - 0.15);
    stopB.group.rotation.y = 0.05;
    scene.add(stopA.group, stopB.group);
    let stopPainted = false;
    const tri = new Mesh(
      new CylinderGeometry(0.0, 0.5, 0.05, 3),
      new MeshStandardMaterial({ color: 0xe33a22, emissive: 0x7a1408, roughness: 0.5 }),
    );
    tri.rotation.set(Math.PI / 2 - 0.25, 0, Math.PI / 2);
    tri.position.set(BUMP_X - 38, 0.45, SHOULDER);
    scene.add(tri);

    // parked cars along the estate and in the hospital car park
    const parked: { car: RealCar; c: number; done: boolean }[] = [];
    const park = (m: 'hatchback' | 'suv', x: number, z: number, turn: number, c: number) => {
      const car = realCar(BASE, m);
      car.group.position.set(x, 0.07, z);
      car.group.rotation.y = turn;
      scene.add(car.group);
      parked.push({ car, c, done: false });
    };
    for (let k = 0; k < (small ? 5 : 10); k++)
      park(
        k % 3 ? 'hatchback' : 'suv',
        -67,
        ez - 60 + k * 9.5 + (k > 5 ? 20 : 0),
        Math.PI / 2,
        paints[(k * 3) % paints.length] ?? 0,
      );
    for (let k = 0; k < (small ? 6 : 12); k++)
      park(
        k % 2 ? 'hatchback' : 'suv',
        hx + 36 + (k % 2) * 6.5,
        hz + 4 + Math.floor(k / 2) * 3.0 * 0 + (k >> 1) * 6,
        0,
        paints[(k * 5) % paints.length] ?? 0,
      );

    /* ---------------------------------------------------------- the ambulance */
    const amb = realCar(BASE, 'ambulans');
    scene.add(amb.group);
    const beacons = [
      [1.3, 2.5, 1.2, 0xff2a2a],
      [1.3, 2.5, -1.2, 0x2a6bff],
      [-3.25, 2.45, 1.2, 0xff2a2a],
      [-3.25, 2.45, -1.2, 0x2a6bff],
    ].map(([x = 0, y = 0, z = 0, c = 0]) => {
      const b = glow(c, 1.1, 2);
      b.position.set(x, y, z);
      amb.group.add(b);
      return { b, red: c === 0xff2a2a };
    });
    // route: along the service road, then up the drive to the emergency canopy
    const ambPath = [
      new Vector3(-300, 0.05, 116),
      new Vector3(-20, 0.05, 116),
      new Vector3(-4, 0.05, 102),
      new Vector3(AMB_STOP.x, 0.05, AMB_STOP.z),
    ];
    const lens = ambPath.slice(1).map((p, i) => p.distanceTo(ambPath[i] ?? p));
    const total = lens.reduce((a, b) => a + b, 0);
    const along = (u: number) => {
      let d = clamp(u) * total;
      for (let i = 0; i < lens.length; i++) {
        const l = lens[i] ?? 0;
        const a = ambPath[i] ?? AMB_STOP;
        const b = ambPath[i + 1] ?? a;
        if (d <= l || i === lens.length - 1) {
          const f = clamp(d / (l || 1));
          return { p: a.clone().lerp(b, f), yaw: Math.atan2(-(b.z - a.z), b.x - a.x) };
        }
        d -= l;
      }
      return { p: AMB_STOP.clone(), yaw: 0 };
    };

    /* ---------------------------------------------------------- people and the dog */
    const nShop = small ? 4 : 9;
    const shades = [0.9, 0.55, 0.75, 1.0, 0.65, 0.8, 0.5, 0.95, 0.7, 0.85, 0.6];
    const people = walkers(
      BASE,
      'insan',
      1.76,
      shades
        .slice(0, nShop + 2)
        .map((k, i) => new Color(k, k * (i % 3 === 0 ? 0.92 : 1), k * (i % 2 ? 0.9 : 1)).getHex()),
    );
    people.forEach((p) => scene.add(p.group));
    const shoppers = people.slice(0, nShop).map((p, i) => ({
      p,
      x: mx + (i % 2 ? -7.5 : 7.5) + (r() - 0.5) * 2,
      z0: mz - 60 + r() * 120,
      v: (i % 2 ? 1 : -1) * (1.1 + r() * 0.4),
    }));
    const driver = people[nShop];
    const walker = people[nShop + 1];
    const dog = walkers(BASE, 'kopek', 1.0, [0xffffff], true)[0];
    if (dog) scene.add(dog.group);

    /* ---------------------------------------------------------- policy lines and shield */
    const lines = [
      outline(-30, MOTORWAY_Z, 200, 44, 0xffb35c),
      outline(ESTATE[0], ESTATE[1], ESTATE[2] + 6, ESTATE[3] + 6, 0xffb35c),
      outline(HOSPITAL[0], HOSPITAL[1], HOSPITAL[2] - 4, HOSPITAL[3] - 4, 0xffb35c),
      outline(MARKET[0], MARKET[1], 76, MARKET[3] + 6, 0xffb35c),
      outline(PARK[0], PARK[1], PARK[2] + 6, PARK[3] + 6, 0xffb35c),
      outline(TOWERS[0] - 60, TOWERS[1], 170, 150, 0xffb35c),
    ];
    lines.forEach((l) => scene.add(l.group));
    // a phone's narrow frame cannot hold the whole wide dome: there it covers the six districts
    const tallView = camera.aspect < 0.8;
    const shield = cityShield(tallView ? 390 : 560, 0xffc27a);
    shield.group.position.set(-20, 0, -20);
    scene.add(shield.group);

    /* ---------------------------------------------------------- lights coming on */
    const towerLit: MeshStandardMaterial[] = [];
    let towerSeen = false;
    const look = new Vector3();
    const fwd = new Vector3();
    const snap = new Vector3();
    let frames = 0;

    return ({ s, t, dt }) => {
      frames++;
      move.apply(camera, s);
      // a drone never hangs perfectly still
      camera.position.x += Math.sin(t * 0.37) * 0.35;
      camera.position.y += Math.sin(t * 0.51) * 0.25;

      /* the sun goes down as the journey goes on; windows and lamps come on */
      const dusk = seg(s, 0.6, 6);
      sun.intensity = lerp(3.6, 1.9, dusk);
      sun.color.setHSL(0.075 - 0.02 * dusk, 0.78 + 0.1 * dusk, 0.74 - 0.06 * dusk);
      scene.environmentIntensity = lerp(1.25, 0.7, dusk);
      scene.backgroundIntensity = lerp(1, 0.72, dusk);
      hemi.intensity = lerp(0.6, 0.35, dusk);
      const litK = 0.12 + 0.9 * dusk * dusk;
      for (const rm of rooms) rm.m.color.copy(rm.c).multiplyScalar(litK);
      for (const m of farLit) m.emissiveIntensity = 1.1 * litK;

      /* the sun's shadow follows what the camera looks at */
      camera.getWorldDirection(fwd);
      const k = fwd.y < -0.05 ? -camera.position.y / fwd.y : 200;
      look.copy(camera.position).addScaledVector(fwd, Math.min(k, 420));
      look.y = 0;
      snap.set(Math.round(look.x / 4) * 4, 0, Math.round(look.z / 4) * 4);
      sun.target.position.copy(snap);
      sun.position.copy(snap).addScaledVector(sunDir, 500);

      /* 1: the motorway never stops */
      for (const c of traffic) {
        const x = ((((c.x0 + c.v * t * c.dir) % 1200) + 1200) % 1200) - 600;
        c.car.roll(c.v * dt);
        c.car.group.position.set(x, 0.04, c.lane);
        if (!c.painted) c.painted = repaint(c.car.group, c.c);
      }
      if (!stopPainted)
        stopPainted = repaint(stopA.group, 0x23466b) && repaint(stopB.group, 0xc9c9c6);
      const hazard = Math.sin(t * 8) > 0;
      stopA.blink(hazard);
      stopB.blink(hazard);
      stopA.lights(false);
      stopB.lights(false);
      for (const pc of parked) {
        if (!pc.done) pc.done = repaint(pc.car.group, pc.c);
        pc.car.lights(false);
      }
      // the driver walks back from the triangle to the cars, and waits there
      if (driver) {
        const w = seg(s, 0.45, 1.05);
        driver.group.position.set(lerp(BUMP_X - 34, BUMP_X - 9, ease(w)), 0.04, SHOULDER + 1.25);
        driver.group.rotation.y = 0;
        driver.walk(dt, w > 0 && w < 1 ? 1 : 0);
      }

      /* 3: the ambulance comes along the service road and pulls in under the canopy */
      const a = seg(s, 2.25, 2.95);
      const at = along(ease(a));
      amb.group.position.copy(at.p);
      amb.group.rotation.y = at.yaw;
      amb.group.visible = s > 2.2;
      amb.roll(a > 0 && a < 1 ? dt * 9 : 0);
      amb.lights(s > 2.2 && s < 3.6);
      const siren = s > 2.2 && s < 3.6;
      const ph = Math.sin(t * 10) > 0;
      beacons.forEach(({ b, red }) => (b.visible = siren && ph === red));

      /* 4: people stroll up and down the market street */
      for (const sh of shoppers) {
        let z = sh.z0 + sh.v * t;
        z = ((((z - (mz - 64)) % 128) + 128) % 128) + (mz - 64);
        sh.p.group.position.set(sh.x, 0.07, z);
        sh.p.group.rotation.y = sh.v > 0 ? -Math.PI / 2 : Math.PI / 2;
        sh.p.walk(dt, 0.9);
      }

      /* 5: a walk round the pond with the dog */
      const wa = t * 0.035;
      if (walker) {
        walker.group.position.set(
          px + 5 + Math.cos(wa) * pathR[0] * 1.05,
          0.1,
          pz + Math.sin(wa) * pathR[1] * 1.05,
        );
        walker.group.rotation.y = -wa - Math.PI / 2 + Math.PI;
        walker.walk(dt, 0.8);
      }
      if (dog) {
        const da = wa + 0.035;
        dog.group.position.set(
          px + 5 + Math.cos(da) * pathR[0] * 1.03,
          0.1,
          pz + Math.sin(da) * pathR[1] * 1.03,
        );
        dog.group.rotation.y = -da - Math.PI / 2 + Math.PI;
        dog.walk(dt, 1);
      }

      /* the glass towers light up floor by floor as the evening comes */
      if (!towerSeen && frames % 30 === 0) {
        for (const tw of towers)
          tw.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            const m = o.material as MeshStandardMaterial;
            if (m.name === 'Emmsive' || m.name === 'Interior') {
              if (!towerLit.includes(m)) towerLit.push(m);
            }
          });
        towerSeen = towerLit.length >= 2;
      }
      for (const m of towerLit) m.emissiveIntensity = (m.name === 'Emmsive' ? 1.2 : 0.4) * litK;

      /* a line of light round each district as its chapter arrives; then the shield */
      lines.forEach((l, i) => {
        const at0 = i === 5 ? 5.2 : i + 1;
        l.set(ease(seg(s, at0 - 0.4, at0 - 0.05)) * (1 - 0.6 * seg(s, 5.5, 6)));
      });
      shield.show(ease(seg(s, 5.35, 5.95)));
      if (camera.aspect < 0.8) {
        // pull the lens wider and the haze back so the whole dome reads on a phone
        const wideK = ease(seg(s, 5.2, 6));
        camera.fov = lerp(38 * 1.35, 66, wideK);
        camera.updateProjectionMatrix();
        if (scene.fog instanceof Fog) scene.fog.far = lerp(3600, 5600, wideK);
      }
      shield.group.rotation.y = t * 0.02;

      // late arrivals (models load in the background) also cast and catch shadows
      if (!small && frames % 90 === 0 && frames < 2000)
        scene.traverse((o) => {
          if (
            o instanceof Mesh &&
            !o.castShadow &&
            o.material instanceof MeshStandardMaterial &&
            !o.material.transparent
          ) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
      earth.receiveShadow = true;
    };
  });
};

export default init;
