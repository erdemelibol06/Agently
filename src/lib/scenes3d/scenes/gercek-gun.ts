/**
 * Bir Gün, realistic take ("Gerçek Gün"): one real street from dawn to night. The sun follows
 * its true path for a late-summer day at Ankara's latitude (rising just north of east, high in
 * the south at noon, setting in the west), so the light, the sky and the shadows change as the
 * day goes on: long shadows at dawn and dusk, short ones at noon, lit windows and lamps at night.
 * The camera walks along the street: a parent leaves the apartment block at dawn and drives off
 * (home), the car waits at the lights while the side street passes (road), the grocer's shutter
 * is up at noon and a customer walks in (shop), a dog walk in the park at sunset (pets,
 * accidents), and the street at night under its lamps, a plane blinking over it (health,
 * travel, pension). At the end the path the sun drew over the day comes down over the street
 * as a thin golden shield.
 * Stations: 0 opening, 1 dawn, 2 morning, 3 noon, 4 sunset, 5 night, 6 closing.
 */
import {
  AdditiveBlending,
  AnimationMixer,
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { SceneInit } from '../core';
import { box, clamp, Journey, lerp, PointLight, rng, seg } from '../sinema/kit';
import {
  addBloom,
  glow,
  loadModel,
  loadTexture,
  modelBase,
  nightEnvironment,
  realCar,
  streetLamp,
  trafficLight,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import { prop, shopGlass, signBoard, surface } from '../sinema/esya';
import { cinema } from '../sinema/run';

type P3 = [number, number, number];

const UNIT = new BoxGeometry(1, 1, 1);

/* ----------------------------------------------------------------- the sun */

const LAT = (40 * Math.PI) / 180;
/** Declination of a day in late August: sunrise 06:13, sunset 19:35 in solar time. */
const DEC = (12 * Math.PI) / 180;
/** Solar noon on the clock (Turkey time, Ankara's longitude). */
const NOON = 12.9;

/**
 * Direction to the sun at a clock time, in scene axes: east is -x, north is -z, up is +y.
 * Standard horizontal coordinates from the hour angle, latitude and declination.
 */
function sunDir(clock: number, out: Vector3): Vector3 {
  const H = ((clock - NOON) * 15 * Math.PI) / 180;
  const east = -Math.cos(DEC) * Math.sin(H);
  const north = Math.sin(DEC) * Math.cos(LAT) - Math.cos(DEC) * Math.sin(LAT) * Math.cos(H);
  const up = Math.sin(DEC) * Math.sin(LAT) + Math.cos(DEC) * Math.cos(LAT) * Math.cos(H);
  return out.set(-east, up, -north).normalize();
}
const H0 = Math.acos(-Math.tan(LAT) * Math.tan(DEC)) / ((15 * Math.PI) / 180);
const SUNRISE = NOON - H0;
const SUNSET = NOON + H0;

/** Clock time at each station (the captions' hours; the opening is just before sunrise). */
const CLOCK: [number, number][] = [
  [0, 5.95],
  [1, 6.67],
  [2, 8.25],
  [3, 12.5],
  [4, 18.17],
  [4.5, 19.9],
  [5, 22.5],
  [6, 23.1],
];
function clockAt(s: number): number {
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const [a, ca] = CLOCK[i] ?? [0, 0];
    const [b, cb] = CLOCK[i + 1] ?? [0, 0];
    if (s <= b || i === CLOCK.length - 2) return lerp(ca, cb, clamp((s - a) / (b - a)));
  }
  return 23;
}

/* ------------------------------------------------------------------ the sky */

/** Sky and light colours by the sun's elevation (degrees): night, blue hour, dawn, day. */
const ELEV = [-18, -10, -5, -1, 3, 8, 16, 30, 60];
const ZEN = [
  0x05070f, 0x0c1430, 0x1d2c5e, 0x34508c, 0x4a72b0, 0x4f84c4, 0x4b86cc, 0x3f7fcf, 0x3474c9,
];
const HOR = [
  0x17161f, 0x2a2c4a, 0x6a5a78, 0xd08a70, 0xf0b08a, 0xf0cdac, 0xd8e0e6, 0xc2d6e8, 0xb4cee8,
];
const HALO = [
  0x0c0c12, 0x3a2c40, 0xa05a60, 0xff8a4a, 0xffa860, 0xffc890, 0xffe2c0, 0xfff2e0, 0xffffff,
];
const LIGHT = [0, 0, 0, 0xff6a2a, 0xff9550, 0xffb878, 0xffd8a8, 0xffecd4, 0xfff6ea];

const c1 = new Color();
const c2 = new Color();
function byElev(table: number[], e: number, out: Color): Color {
  let i = 0;
  while (i < ELEV.length - 2 && e > (ELEV[i + 1] ?? 0)) i++;
  const k = clamp((e - (ELEV[i] ?? 0)) / ((ELEV[i + 1] ?? 1) - (ELEV[i] ?? 0)));
  return out.copy(c1.setHex(table[i] ?? 0)).lerp(c2.setHex(table[i + 1] ?? 0), k);
}
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A sky dome: gradient from the horizon to the zenith, a halo round the sun and its disc. */
function skyDome() {
  const u = {
    uZen: { value: new Color() },
    uHor: { value: new Color() },
    uHalo: { value: new Color() },
    uSun: { value: new Vector3(0, 1, 0) },
    uDisk: { value: 0 },
    uHaloAmt: { value: 1 },
  };
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: u,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uHalo; uniform vec3 uSun;
      uniform float uDisk; uniform float uHaloAmt;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHor, uZen, pow(clamp(h, 0.0, 1.0), 0.5));
        col = h < 0.0 ? uHor * mix(1.0, 0.6, clamp(-h * 5.0, 0.0, 1.0)) : col;
        float c = max(dot(d, uSun), 0.0);
        float low = 1.0 - 0.65 * clamp(h * 2.0, 0.0, 1.0);
        col += uHalo * (pow(c, 6.0) * 0.45 + pow(c, 48.0) * 0.5) * uHaloAmt * low;
        float disk = smoothstep(0.99976, 0.99983, c) * step(0.0, h + 0.01);
        col += uHalo * disk * uDisk;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new Mesh(new SphereGeometry(280, 48, 24), mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return { dome, u };
}

/** Stars on the upper sky, faded in at night. */
function stars(n: number) {
  const r = rng(7);
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const e = Math.asin(0.08 + r() * 0.92);
    pos.set(
      [Math.cos(a) * Math.cos(e) * 260, Math.sin(e) * 260, Math.sin(a) * Math.cos(e) * 260],
      i * 3,
    );
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  const m = new PointsMaterial({
    color: 0xfff4e0,
    size: 1.1,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  return p;
}

/* ------------------------------------------------------------- people, dog */

interface Mover {
  group: Group;
  /** Advance the walk cycle by `dt` seconds at `rate` (1 = the model's own pace). */
  step: (dt: number, rate: number) => void;
}

/**
 * A rigged, animated model (its own skeleton, so many copies can walk at once), scaled to
 * `height` and turned so it faces +x; `turn` is the model's own facing correction.
 */
function skinned(base: string, file: string, height: number, turn: number, shade = 1): Mover {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = cloneSkinned(gltf.scene);
    const b = new Box3().setFromObject(gltf.scene);
    const h = b.getSize(new Vector3()).y || 1;
    body.scale.setScalar(height / h);
    body.position.y = -b.min.y * (height / h);
    const inner = new Group();
    inner.rotation.y = turn;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        const m = (o.material as MeshStandardMaterial).clone();
        m.color.multiplyScalar(shade);
        o.material = m;
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    group.add(inner);
    const clip = gltf.animations[0];
    if (clip) {
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
      mixer.update(0.3);
    }
  });
  return {
    group,
    step(dt, rate) {
      mixer?.update(dt * rate);
    },
  };
}

/** A point along a polyline at 0..1 of its length, and the heading there (yaw, +x = 0). */
function along(path: [number, number][], k: number): [number, number, number] {
  const lens = path.slice(1).map((p, i) => {
    const q = path[i] ?? p;
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const total = lens.reduce((a, b) => a + b, 0);
  let d = clamp(k) * total;
  for (let i = 0; i < lens.length; i++) {
    const l = lens[i] ?? 0;
    const a = path[i] ?? [0, 0];
    const b = path[i + 1] ?? a;
    if (d <= l || i === lens.length - 1) {
      const f = l ? clamp(d / l) : 0;
      return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), Math.atan2(-(b[1] - a[1]), b[0] - a[0])];
    }
    d -= l;
  }
  return [0, 0, 0];
}

/** Turns `o` towards `yaw` without snapping (shortest way round). */
function turnTo(o: Object3D, yaw: number, k: number) {
  let d = yaw - o.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  o.rotation.y += d * clamp(k);
}

/* -------------------------------------------------------------- camera */

interface Shot {
  at: number;
  pos: P3;
  /** What the shot is about. */
  subj: P3;
  /** +1 puts the subject right of the middle (caption on the left). */
  side?: number;
  /** Subject on tall screens, when it differs (phones frame the action, not the block). */
  m?: P3;
  /** Tall screens: how far the subject sits above the middle (share of the distance). */
  ml?: number;
  /** Tall screens: distance factor, when the default would be too close or too far. */
  mp?: number;
}

/** Wide screens: subject beside the caption. Tall screens: centred, above the caption card. */
function framed(shots: Shot[], amount = 0.24) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number, phone = false) =>
    new Journey(
      shots.map((sh) => {
        const q = new Vector3(...(phone ? (sh.m ?? sh.subj) : sh.subj));
        const lf = phone ? (sh.ml ?? lift) : lift;
        const p = new Vector3(...sh.pos)
          .sub(q)
          .multiplyScalar(phone ? (sh.mp ?? pull) : pull)
          .add(q);
        const d = q.clone().sub(p);
        const right = d.clone().normalize().cross(up).normalize();
        const look = q
          .clone()
          .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
          .addScaledVector(up, -d.length() * lf);
        return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
      }),
    );
  const wide = make(amount, 1, 0);
  // phones: the caption card covers the middle, so the subject fills the band above it
  const tall = make(0, 1.05, 0.2, true);
  return {
    pick: (aspect: number) => (aspect < 0.8 ? tall : wide),
    route(step = 0.125): P3[] {
      const cam = new PerspectiveCamera();
      const out: P3[] = [];
      for (const path of [wide, tall])
        for (let s = 0; s <= 6; s += step) {
          path.apply(cam, s);
          out.push([cam.position.x, cam.position.y, cam.position.z]);
        }
      return out;
    },
  };
}

/* --------------------------------------------------------------- layout */

/** Road half width (two lanes each way), pavement edge where the blocks start. */
const ROAD = 7;
const FRONT = 12;
const WALK = 0.16;
/** The side street crossing the avenue. */
const SIDE: [number, number] = [-23, -13];
/** The park on the north side. */
const PARK: [number, number] = [23, 65];
/** Grocer's shop front, between two panels of the shop block. */
const SHOP: [number, number] = [2, 8];
/** The home block's front door (centre of panel 4). */
const DOOR_X = -42.5;

const SHOTS: Shot[] = [
  { at: 0, pos: [30, 22, 42], subj: [-32, 6, -14], ml: -0.02, mp: 1.15 },
  { at: 0.5, pos: [-8, 7, 16], subj: [-40, 5, -6] },
  { at: 1, pos: [-24, 2.3, 9.8], subj: [-44, 3.2, -3], side: 1, m: [-37.5, 1.2, 4.5] },
  { at: 1.5, pos: [-42, 3.6, 10.5], subj: [-28, 1.8, 2] },
  { at: 2, pos: [-38, 2.7, 10.8], subj: [-25.5, 1.5, 1.5], side: 1, m: [-26, 1.1, 2] },
  { at: 2.5, pos: [-8, 5, 11], subj: [2, 2, -8] },
  { at: 3, pos: [11.5, 2.9, 8.5], subj: [4.5, 1.7, -11], side: 1, m: [5, 1.4, -11] },
  { at: 3.5, pos: [28, 5, 10], subj: [40, 2, -14] },
  { at: 4, pos: [36, 2.6, 4], subj: [46, 3.2, -18], side: 1, m: [44, 1.2, -19] },
  { at: 4.5, pos: [52, 9, 10], subj: [22, 6, -12] },
  { at: 5, pos: [46, 6, 9], subj: [-2, 5, -12], side: 1 },
  { at: 5.5, pos: [24, 20, 44], subj: [0, 14, -10], ml: 0.05, mp: 1.25 },
  { at: 6, pos: [0, 30, 66], subj: [0, 15, -10], ml: -0.17, mp: 1.25 },
];

/* ------------------------------------------------------------------ scene */

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-gun');
  return cinema(env, { bg: 0x1d2c5e, fog: [90, 330], exposure: 1.0, fov: 40 }, (world) => {
    const { scene, camera, small, renderer } = world;
    nightEnvironment(world, 0.4);
    const bloom = addBloom(world, small ? 0.4 : 0.5, 0.4, 0.88);
    const { dome, u: sky } = skyDome();
    scene.add(dome);
    const starField = stars(small ? 500 : 1000);
    scene.add(starField);

    /* ---------------------------------------------------------- lights */
    const sun = new DirectionalLight(0xffffff, 0);
    scene.add(sun, sun.target);
    const moon = new DirectionalLight(0x8aa2d8, 0);
    moon.position.set(-80, 40, 20);
    scene.add(moon);
    const hemi = new HemisphereLight(0xbcd4ea, 0x4a4036, 0.6);
    scene.add(hemi);
    if (!small) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera;
      c.left = -55;
      c.right = 55;
      c.top = 55;
      c.bottom = -55;
      c.near = 30;
      c.far = 240;
      c.updateProjectionMatrix();
      sun.shadow.bias = -0.0012;
      sun.shadow.normalBias = 0.08;
    }

    /* ---------------------------------------------------------- ground */
    const asphaltMat = new MeshStandardMaterial({
      map: loadTexture(`${BASE}/asfalt.webp`, 44),
      normalMap: loadTexture(`${BASE}/asfalt-n.webp`, 44, false),
      normalScale: new Vector2(0.5, 0.5),
      color: 0xf0f0f0,
      roughness: 0.92,
      metalness: 0,
    });
    const ground = new Mesh(new PlaneGeometry(320, 320), asphaltMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const paint = new MeshStandardMaterial({ color: 0xaeaaa0, roughness: 0.85 });
    const marks = new Group();
    // lane lines: dashed between lanes, a double line in the middle
    for (let x = -150; x < 150; x += 9) {
      if (x > SIDE[0] - 4 && x < SIDE[1] + 2) continue;
      for (const z of [-ROAD / 2, ROAD / 2]) marks.add(box(3, 0.02, 0.13, paint, x, 0.015, z));
    }
    for (const [a, b] of [
      [-150, SIDE[0] - 3],
      [SIDE[1] + 1.5, 150],
    ] as const)
      for (const z of [-0.12, 0.12]) marks.add(box(b - a, 0.02, 0.1, paint, (a + b) / 2, 0.015, z));
    // zebra crossings: in front of the home and at both sides of the junction
    const zebra = (x: number, w = 3) => {
      for (let z = -ROAD + 0.6; z < ROAD; z += 1.1)
        marks.add(box(w, 0.02, 0.55, paint, x, 0.016, z));
    };
    zebra(DOOR_X, 3);
    zebra(SIDE[0] - 2.2, 2.6);
    zebra(SIDE[1] + 1.6, 2.6);
    // stop lines
    marks.add(box(0.4, 0.02, ROAD, paint, SIDE[0] - 4.1, 0.016, ROAD / 2));
    marks.add(box(0.4, 0.02, ROAD, paint, SIDE[1] + 3.4, 0.016, -ROAD / 2));
    marks.traverse((o) => {
      if (o instanceof Mesh) o.receiveShadow = true;
    });
    scene.add(marks);

    // pavements (interrupted by the side street) and kerbs
    const kerbM = worn(BASE, 1, 1, 0xb2b0aa);
    const walks = new Group();
    for (const sz of [-1, 1])
      for (const [a, b] of [
        [-150, SIDE[0]],
        [SIDE[1], 150],
      ] as const) {
        const w = b - a;
        const z = sz * (ROAD + FRONT) * 0.5;
        walks.add(
          box(w, WALK, FRONT - ROAD, pavers(BASE, w, FRONT - ROAD), (a + b) / 2, WALK / 2, z),
        );
        walks.add(
          box(w, WALK + 0.02, 0.3, kerbM, (a + b) / 2, (WALK + 0.02) / 2, sz * (ROAD + 0.15)),
        );
      }
    walks.traverse((o) => {
      if (o instanceof Mesh) {
        o.receiveShadow = true;
      }
    });
    scene.add(walks);

    /* ---------------------------------------------------------- the blocks */
    const path = framed(SHOTS);
    const route = path.route();
    const inTheWay = (x: number, z: number, w: number, d: number, h: number) =>
      route.some(
        ([px, py, pz]) =>
          Math.abs(px - x) < w / 2 + 4 && Math.abs(pz - z) < d / 2 + 4 && py < h + 4,
      );
    const home: BuildingSpec = { x: -44, z: -18, nx: 8, nz: 4, floors: 5, style: 0, homes: true };
    const shopB: BuildingSpec = { x: 2, z: -18, nx: 10, nz: 4, floors: 5, style: 7, core: false };
    const near: BuildingSpec[] = [
      { x: -95, z: -18, nx: 6, nz: 4, floors: 5, style: 3 },
      { x: -78.5, z: -18, nx: 5, nz: 4, floors: 6, style: 5, homes: true },
      { x: -63.5, z: -18, nx: 5, nz: 4, floors: 4, style: 4 },
      home,
      { x: -27.5, z: -18, nx: 3, nz: 4, floors: 6, style: 2, homes: true },
      shopB,
      { x: 20, z: -18, nx: 2, nz: 4, floors: 5, style: 9, homes: true },
      // west of the park the street opens onto a low row, so the evening sun reaches the lawn
      { x: 74, z: -18, nx: 6, nz: 4, floors: 2, style: 6 },
      { x: 92, z: -18, nx: 6, nz: 4, floors: 3, style: 8, homes: true },
      { x: 105.5, z: -18, nx: 5, nz: 4, floors: 4, style: 10 },
      // behind the park
      { x: 31, z: -54, nx: 6, nz: 4, floors: 4, style: 11, homes: true },
      { x: 47.5, z: -54, nx: 5, nz: 4, floors: 5, style: 12, homes: true },
      { x: 62.5, z: -54, nx: 5, nz: 4, floors: 4, style: 13, homes: true },
    ];
    // the south side of the avenue, wherever no camera passes
    const r = rng(68);
    let at = -112;
    let sty = 20;
    while (at < 112) {
      const nx = 3 + Math.floor(r() * 4);
      const w = nx * 3;
      const x = at + w / 2;
      at += w;
      if (x + w / 2 > SIDE[0] && x - w / 2 < SIDE[1]) {
        at = SIDE[1];
        continue;
      }
      const floors = 4 + Math.floor(r() * 3);
      if (inTheWay(x, FRONT + 6, w, 12, floors * 3)) continue;
      near.push({ x, z: FRONT + 6, nx, nz: 4, floors, style: sty++, homes: r() < 0.5 });
    }
    const far: BuildingSpec[] = [];
    for (let x = -150; x < 150; x += 19 + r() * 6) {
      far.push({
        x,
        z: -78 - r() * 14,
        nx: 6,
        nz: 6,
        floors: 8 + Math.floor(r() * 6),
        style: sty++,
      });
      if (!small)
        far.push({
          x,
          z: 58 + r() * 12,
          nx: 6,
          nz: 5,
          floors: 7 + Math.floor(r() * 5),
          style: sty++,
        });
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    // the grocer's two ground-floor panels are built here: glass, shutter and a real interior
    const inShop = (m: Matrix4, y = 0.5) => {
      const e = m.elements;
      const x = e[12];
      return e[13] < y && Math.abs(e[14] + FRONT) < 0.6 && x > SHOP[0] + 0.5 && x < SHOP[1] + 0.5;
    };
    const roomMats: { m: MeshBasicMaterial; base: Color; shop: boolean }[] = [];
    const plaster: MeshStandardMaterial[] = [];
    const farWalls: MeshStandardMaterial[] = [];
    const blocks = city(BASE, renderer, near, far, sees, {
      skip: (_n, m) => inShop(m),
      skipRoom: (m) => inShop(m, 2.5),
      tints: [
        // the kit's render is a warm terracotta: these turn it into the usual city colours
        [2.16, 3.87, 5.2],
        [1.39, 2.87, 4.9],
        [2.3, 4.6, 7.6],
        [2.0, 3.1, 3.6],
        [1.77, 2.0, 2.3],
      ],
      ready(g) {
        g.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          o.castShadow = !small;
          o.receiveShadow = !small;
          const m = o.material as Material | Material[];
          if (Array.isArray(m)) {
            for (const x of m)
              if (x instanceof MeshStandardMaterial && x.emissiveMap) farWalls.push(x);
            return;
          }
          if (o instanceof InstancedMesh && m instanceof MeshBasicMaterial) {
            roomMats.push({ m, base: m.color.clone(), shop: m.color.r > 2 });
          } else if (m instanceof MeshStandardMaterial && m.name.includes('plaster')) {
            if (!plaster.includes(m)) plaster.push(m);
          }
        });
      },
    });
    blocks.position.y = WALK;
    scene.add(blocks);
    // the shop block's body, open where the shop is
    const coreM = new MeshStandardMaterial({ color: 0x101114, roughness: 1 });
    const roofM = new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.95 });
    const top = shopB.floors * 3;
    const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      const b = new Mesh(UNIT, [coreM, coreM, roofM, coreM, coreM, coreM]);
      b.scale.set(x1 - x0, y1 - y0, z1 - z0);
      b.position.set((x0 + x1) / 2, WALK + (y0 + y1) / 2, (z0 + z1) / 2);
      b.castShadow = b.receiveShadow = !small;
      scene.add(b);
    };
    solid(-12.75, SHOP[0], 0, top, -23.75, -12.25);
    solid(SHOP[1], 16.75, 0, top, -23.75, -12.25);
    solid(SHOP[0], SHOP[1], 3, top, -23.75, -12.25);
    solid(SHOP[0], SHOP[1], 0, 3, -23.75, -17.6);

    /* ---------------------------------------------------------- the grocer */
    const shop = new Group();
    shop.position.y = WALK;
    scene.add(shop);
    const cx = (SHOP[0] + SHOP[1]) / 2;
    const wallM = surface(BASE, { map: 'siva', repeat: [2, 1], color: 0xf2efe8, roughness: 0.9 });
    const floorM = surface(BASE, {
      map: 'fayans',
      normal: 'fayans-n',
      repeat: [4, 3],
      color: 0xe8e4dc,
      roughness: 0.35,
    });
    shop.add(box(6, 0.02, 5.4, floorM, cx, 0.01, -14.9));
    shop.add(box(6, 0.05, 5.4, wallM, cx, 2.95, -14.9));
    shop.add(box(6, 3, 0.05, wallM, cx, 1.5, -17.6));
    shop.add(box(0.05, 3, 5.4, wallM, SHOP[0] + 0.03, 1.5, -14.9));
    shop.add(box(0.05, 3, 5.4, wallM, SHOP[1] - 0.03, 1.5, -14.9));
    // ceiling light panels and the light they give
    const panelM = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff6e6,
      emissiveIntensity: 0.8,
    });
    for (const z of [-13.6, -16.2]) shop.add(box(1.2, 0.03, 0.6, panelM, cx, 2.92, z));
    const shopLight = new PointLight(0xfff1dc, 5, 8, 1.8);
    shopLight.position.set(cx, 2.6, -14.6);
    shop.add(shopLight);
    // shelves round the walls, full of goods
    const shelfM = new MeshStandardMaterial({ color: 0xd9d9d6, roughness: 0.5, metalness: 0.3 });
    const goods: Matrix4[] = [];
    const tints: Color[] = [];
    const gr = rng(12);
    const palette = [
      0xd8432f, 0xf2c230, 0x2f74c0, 0xf4f1ea, 0x3a9a5a, 0xe87a2a, 0x7a3a8a, 0x2a2a2a,
    ];
    const shelfRow = (x0: number, x1: number, z: number, depth: number, along: 'x' | 'z') => {
      for (const y of [0.15, 0.6, 1.05, 1.5, 1.95]) {
        if (along === 'x') shop.add(box(x1 - x0, 0.03, depth, shelfM, (x0 + x1) / 2, y, z));
        else shop.add(box(depth, 0.03, x1 - x0, shelfM, z, y, (x0 + x1) / 2));
        for (let p = x0 + 0.1; p < x1 - 0.12;) {
          const w = 0.08 + gr() * 0.14;
          const h = 0.16 + gr() * 0.2;
          const col = new Color(palette[Math.floor(gr() * palette.length)] ?? 0xffffff);
          const run = 2 + Math.floor(gr() * 4);
          for (let k = 0; k < run && p < x1 - 0.12; k++) {
            const m = new Matrix4().compose(
              along === 'x'
                ? new Vector3(p + w / 2, y + 0.015 + h / 2, z)
                : new Vector3(z, y + 0.015 + h / 2, p + w / 2),
              new Quaternion(),
              along === 'x'
                ? new Vector3(w * 0.94, h, depth * 0.8)
                : new Vector3(depth * 0.8, h, w * 0.94),
            );
            goods.push(m);
            tints.push(col);
            p += w;
          }
          p += 0.02;
        }
      }
      // the gondola's back and uprights
      if (along === 'x')
        shop.add(box(x1 - x0, 2.2, 0.04, shelfM, (x0 + x1) / 2, 1.1, z - depth / 2));
      else
        shop.add(
          box(
            0.04,
            2.2,
            x1 - x0,
            shelfM,
            z + (z > cx ? depth / 2 : -depth / 2),
            1.1,
            (x0 + x1) / 2,
          ),
        );
    };
    shelfRow(SHOP[0] + 0.3, SHOP[1] - 0.3, -17.25, 0.55, 'x');
    shelfRow(-17.1, -13.4, SHOP[0] + 0.35, 0.5, 'z');
    shelfRow(-17.1, -13.4, SHOP[1] - 0.35, 0.5, 'z');
    shelfRow(cx - 1.6, cx + 1.6, -15.3, 0.9, 'x');
    const goodsMesh = new InstancedMesh(
      UNIT,
      new MeshStandardMaterial({ roughness: 0.55 }),
      goods.length,
    );
    goods.forEach((m, i) => {
      goodsMesh.setMatrixAt(i, m);
      goodsMesh.setColorAt(i, tints[i] ?? new Color(1, 1, 1));
    });
    shop.add(goodsMesh);
    // the counter by the door
    const counterM = new MeshStandardMaterial({ color: 0x3a3632, roughness: 0.6 });
    shop.add(box(1.6, 0.95, 0.6, counterM, SHOP[0] + 1.3, 0.475, -13.4));
    // the storefront: aluminium frame, glass, a door on the left
    const frameM = new MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.4, metalness: 0.7 });
    const glassM = shopGlass();
    const OPEN_H = 2.45;
    shop.add(box(6, 0.08, 0.12, frameM, cx, OPEN_H, -12.15));
    shop.add(box(6, 0.1, 0.12, frameM, cx, 0.05, -12.15));
    for (const x of [SHOP[0] + 0.04, SHOP[0] + 1.6, 5.6, SHOP[1] - 0.04])
      shop.add(box(0.08, OPEN_H, 0.12, frameM, x, OPEN_H / 2, -12.15));
    const pane = new Mesh(new PlaneGeometry(6, OPEN_H), glassM);
    pane.position.set(cx, OPEN_H / 2, -12.15);
    shop.add(pane);
    // fascia and its sign
    shop.add(
      box(
        6.3,
        0.5,
        0.14,
        new MeshStandardMaterial({ color: 0x1f3a2e, roughness: 0.5 }),
        cx,
        2.73,
        -12.05,
      ),
    );
    const sign = signBoard('MARKET', 3.4, 0.42, '#f6f1e2', 1.1);
    sign.position.set(cx, 2.74, -11.97);
    shop.add(sign);
    // the striped awning, out over the pavement
    const stripes = (() => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 8;
      const g = cv.getContext('2d');
      if (g)
        for (let i = 0; i < 8; i++) {
          g.fillStyle = i % 2 ? '#cfc8b6' : '#2f6b4f';
          g.fillRect(i * 16, 0, 16, 8);
        }
      const t = new CanvasTexture(cv);
      t.colorSpace = SRGBColorSpace;
      return t;
    })();
    const awning = new Mesh(
      new PlaneGeometry(6.2, 1.5),
      new MeshStandardMaterial({ map: stripes, roughness: 0.85, side: DoubleSide }),
    );
    awning.position.set(cx, 2.3, -11.35);
    awning.rotation.x = -Math.PI / 2 + 0.42;
    awning.castShadow = true;
    shop.add(awning);
    // the fruit stand by the window: two sloping trays of fruit
    const standM = new MeshStandardMaterial({ color: 0x6a4a32, roughness: 0.8 });
    const fruitPos: Matrix4[] = [];
    const fruitCol: Color[] = [];
    const fr = rng(5);
    const kinds = [
      [0xf08a1c, 0.045],
      [0xb3221c, 0.042],
      [0xe6cf3a, 0.038],
      [0x8cbf3a, 0.042],
    ] as const;
    [
      [6.0, 0.72, -11.2],
      [7.25, 0.72, -11.2],
      [6.0, 1.02, -11.75],
      [7.25, 1.02, -11.75],
    ].forEach(([x = 0, y = 0, z = 0], i) => {
      const tray = new Group();
      tray.position.set(x, y, z);
      tray.rotation.x = 0.28;
      tray.add(box(1.15, 0.04, 0.6, standM, 0, 0, 0));
      tray.add(box(1.15, 0.1, 0.03, standM, 0, 0.05, 0.3));
      shop.add(tray);
      shop.add(
        box(0.05, y, 0.05, frameM, x - 0.55, y / 2, z),
        box(0.05, y, 0.05, frameM, x + 0.55, y / 2, z),
      );
      const [col, rad] = kinds[i] ?? kinds[0];
      tray.updateMatrixWorld();
      for (let a = -0.52; a < 0.53; a += rad * 2.05)
        for (let b = -0.26; b < 0.27; b += rad * 2.05) {
          const m = new Matrix4().compose(
            new Vector3(a + (fr() - 0.5) * 0.01, 0.02 + rad, b),
            new Quaternion(),
            new Vector3(rad, rad * 0.92, rad),
          );
          fruitPos.push(tray.matrix.clone().multiply(m));
          fruitCol.push(new Color(col).multiplyScalar(0.85 + fr() * 0.3));
        }
    });
    const fruit = new InstancedMesh(
      new SphereGeometry(1, 10, 8),
      new MeshStandardMaterial({ roughness: 0.45 }),
      fruitPos.length,
    );
    fruitPos.forEach((m, i) => {
      fruit.setMatrixAt(i, m);
      fruit.setColorAt(i, fruitCol[i] ?? new Color());
    });
    shop.add(fruit);
    // the roller shutter: rolls up into its box under the fascia
    const shutterRoll = new Group();
    shutterRoll.position.set(cx, OPEN_H + 0.02, -11.98);
    const shutter = prop(BASE, 'kepenk', { h: OPEN_H + 0.1 }, (m) => {
      m.traverse((o) => {
        if (o instanceof Mesh) (o.material as MeshStandardMaterial).color.setHex(0x9a9ea4);
      });
    });
    shutter.position.y = -(OPEN_H + 0.1);
    shutter.scale.x = 6.1 / 1.12;
    shutterRoll.add(shutter);
    shop.add(shutterRoll);
    shop.traverse((o) => {
      if (o instanceof Mesh && o !== pane && o !== sign) o.receiveShadow = true;
    });

    /* ---------------------------------------------------------- the park */
    const park = new Group();
    park.position.y = 0;
    scene.add(park);
    const grassM = surface(BASE, {
      map: 'cim',
      normal: 'cim-n',
      repeat: [14, 11],
      color: 0xb8c49a,
      roughness: 0.95,
    });
    const pw = PARK[1] - PARK[0];
    const grass = box(pw, 0.22, 32, grassM, (PARK[0] + PARK[1]) / 2, 0.11, -FRONT - 16);
    grass.receiveShadow = true;
    park.add(grass);
    park.add(box(pw, 0.3, 0.25, kerbM, (PARK[0] + PARK[1]) / 2, 0.15, -FRONT - 0.12));
    // a ring path with a way in from the avenue
    const RING = { x0: 30, x1: 58, z0: -34, z1: -19 };
    const pathM = (w: number, d: number) => pavers(BASE, w, d);
    const pth = (x0: number, x1: number, z0: number, z1: number) => {
      const m = box(
        x1 - x0,
        0.25,
        z1 - z0,
        pathM(x1 - x0, z1 - z0),
        (x0 + x1) / 2,
        0.125,
        (z0 + z1) / 2,
      );
      m.receiveShadow = true;
      park.add(m);
    };
    pth(RING.x0 - 1.2, RING.x1 + 1.2, RING.z1 - 1.2, RING.z1 + 1.2);
    pth(RING.x0 - 1.2, RING.x1 + 1.2, RING.z0 - 1.2, RING.z0 + 1.2);
    pth(RING.x0 - 1.2, RING.x0 + 1.2, RING.z0, RING.z1);
    pth(RING.x1 - 1.2, RING.x1 + 1.2, RING.z0, RING.z1);
    pth(43.8, 46.2, RING.z1 + 1.2, -FRONT - 0.2);
    // trees, benches, lamps
    const treeAt: P3[] = [
      [26.5, 0.22, -15.5],
      [26, 0.22, -28],
      [27, 0.22, -40],
      [37, 0.22, -26.5],
      [50.5, 0.22, -27],
      [61.5, 0.22, -15],
      [62, 0.22, -29],
      [61, 0.22, -41],
      [38, 0.22, -40.5],
      [51, 0.22, -41],
      // in front of the home block
      [-52.5, WALK, -9],
      [-33, WALK, -9],
    ];
    if (small) treeAt.splice(8, 2);
    // the south side where no blocks stand: a tree-lined pavement and a small car park, so the
    // opening view's foreground is a place, not an empty lot
    {
      const [a, b] = [SIDE[1], 60];
      const lot = new Group();
      for (const [z0, z1] of [
        [FRONT, FRONT + 5],
        [FRONT + 15, FRONT + 19],
      ] as const) {
        lot.add(
          box(
            b - a,
            WALK,
            z1 - z0,
            pavers(BASE, b - a, z1 - z0),
            (a + b) / 2,
            WALK / 2,
            (z0 + z1) / 2,
          ),
        );
        lot.add(box(b - a, WALK + 0.02, 0.3, kerbM, (a + b) / 2, (WALK + 0.02) / 2, z1 + 0.15));
      }
      // parking bays between the two strips
      for (let x = a + 2; x <= b - 2; x += 2.8)
        lot.add(box(0.12, 0.02, 4.6, paint, x, 0.015, FRONT + 7.6));
      lot.traverse((o) => {
        if (o instanceof Mesh) o.receiveShadow = true;
      });
      scene.add(lot);
      // only what the camera would actually pass through is left out
      const fine = path.route(0.02);
      const hits = (x: number, z: number, r: number, h: number) =>
        fine.some(([px, py, pz]) => Math.hypot(px - x, pz - z) < r && py < h);
      const built = (x: number) =>
        near.some((n) => n.z === FRONT + 6 && Math.abs(n.x - x) < n.nx * 1.5 + 2);
      const kinds = ['sedan', 'hatchback', 'suv'] as const;
      let k = 0;
      for (const x of [a + 3.4, a + 6.2, a + 14.6, a + 20.2, a + 23, a + 34.2, a + 42.6]) {
        if (built(x) || hits(x, FRONT + 7.6, 3.5, 3)) continue;
        if (small && k > 3) break;
        const c = realCar(BASE, kinds[k++ % 3] ?? 'sedan');
        c.group.position.set(x, 0, FRONT + 7.6);
        c.group.rotation.y = (k % 2 ? 1 : -1) * (Math.PI / 2);
        scene.add(c.group);
      }
      for (let x = a + 4; x < b; x += 7.5) {
        if (built(x) || hits(x, FRONT + 2.5, 4, 11)) continue;
        treeAt.push([x, WALK, FRONT + 2.5]);
        if (!small && !hits(x + 3.5, FRONT + 17, 4, 11)) treeAt.push([x + 3.5, WALK, FRONT + 17]);
      }
    }
    const tr = rng(9);
    for (const [x, y, z] of treeAt) {
      const t = prop(BASE, 'agac', { h: 7.5 + tr() * 2.5 }, (m) => {
        m.traverse((o) => {
          if (o instanceof Mesh) {
            const mm = o.material as MeshStandardMaterial;
            if (mm.alphaTest > 0 || mm.transparent) {
              mm.alphaTest = 0.45;
              mm.color.setRGB(0.3, 0.42, 0.2);
              mm.roughness = 0.9;
              mm.transparent = false;
              mm.side = DoubleSide;
            }
          }
        });
      });
      t.position.set(x, y, z);
      t.rotation.y = tr() * Math.PI * 2;
      t.traverse((o) => {
        o.castShadow = true;
      });
      scene.add(t);
    }
    const shadowAll = (g: Object3D) => {
      // the model arrives later: mark it when it does
      const mark = () => {
        g.traverse((o) => {
          if (o instanceof Mesh) {
            o.castShadow = !small;
            o.receiveShadow = !small;
          }
        });
      };
      void Promise.resolve().then(mark);
      return mark;
    };
    const late: (() => void)[] = [];
    for (const [x, z, ry] of [
      [36, RING.z1 - 2.1, 0],
      [52, RING.z1 - 2.1, 0],
      [44, RING.z0 + 2.1, Math.PI],
    ] as const) {
      const b = prop(BASE, 'bank', { w: 2 });
      b.position.set(x, 0.22, z);
      b.rotation.y = ry;
      scene.add(b);
      late.push(shadowAll(b));
    }

    /* lamps: modern street lamps along the avenue, lanterns in the park */
    const lampHeads: { mat: MeshStandardMaterial; halo: Sprite }[] = [];
    const lampSpots: Vector3[] = [];
    for (let x = -100; x <= 100; x += 25) {
      for (const sz of [-1, 1]) {
        const xx = x + (sz > 0 ? 12 : 0);
        if (xx > SIDE[0] - 1 && xx < SIDE[1] + 1) continue;
        if (sz < 0 && xx > SHOP[0] - 1 && xx < SHOP[1] + 1) continue;
        const l = streetLamp();
        l.position.set(xx, WALK, sz * (ROAD + 0.6));
        l.rotation.y = sz < 0 ? -Math.PI / 2 : Math.PI / 2;
        scene.add(l);
        l.traverse((o) => {
          if (o instanceof Mesh) {
            o.castShadow = !small;
            const m = o.material as MeshStandardMaterial;
            if (m.emissiveIntensity > 3) lampHeads.push({ mat: m, halo: findSprite(l) });
            findSprite(l).scale.setScalar(1.2);
          }
        });
        lampSpots.push(new Vector3(xx, 7.2, sz * (ROAD - 1)));
      }
    }
    const lanternGlass: MeshStandardMaterial[] = [];
    const lanterns: Sprite[] = [];
    for (const [x, z] of [
      [33, RING.z1 + 1.6],
      [55, RING.z1 + 1.6],
      [RING.x0 - 1.6, -27],
      [RING.x1 + 1.6, -27],
      [44, RING.z0 - 1.6],
      [41.6, -14],
    ] as const) {
      const l = prop(BASE, 'lamba', { h: 4.2 }, (m) => {
        m.traverse((o) => {
          if (o instanceof Mesh) {
            const mm = o.material as MeshStandardMaterial;
            if (mm.name.includes('glass')) {
              mm.emissive.setHex(0xffc27a);
              mm.emissiveIntensity = 0;
              lanternGlass.push(mm);
            }
          }
        });
      });
      l.position.set(x, 0.22, z);
      scene.add(l);
      late.push(shadowAll(l));
      const g = glow(0xffc887, 1.3, 1.2);
      g.position.set(x, 0.22 + 3.75, z);
      scene.add(g);
      lanterns.push(g);
      lampSpots.push(new Vector3(x, 3.9, z));
    }
    // a fixed pool of point lights, moved to the lamps nearest the shot (no shader rebuilds)
    const pool = Array.from({ length: small ? 3 : 6 }, () => {
      const l = new PointLight(0xffcf96, 0, 22, 1.5);
      scene.add(l);
      return l;
    });

    /* ---------------------------------------------------------- traffic */
    const signal = trafficLight();
    signal.group.position.set(SIDE[0] - 1, WALK, ROAD + 0.8);
    signal.group.rotation.y = Math.PI;
    scene.add(signal.group);
    const signal2 = trafficLight();
    signal2.group.position.set(SIDE[1] + 1, WALK, -ROAD - 0.8);
    scene.add(signal2.group);
    const sideSignal = trafficLight();
    sideSignal.group.position.set(SIDE[1] + 0.9, WALK, ROAD + 0.9);
    sideSignal.group.rotation.y = -Math.PI / 2;
    scene.add(sideSignal.group);

    // the family car, parked at the kerb across from the home
    const family = realCar(BASE, 'hatchback', true);
    const FAM = { x: -36.5, z: ROAD - 1.3 };
    family.group.position.set(FAM.x, 0, FAM.z);
    scene.add(family.group);
    // the side street's car, crossing on red
    const crosser = realCar(BASE, 'suv', true);
    crosser.group.rotation.y = Math.PI / 2;
    scene.add(crosser.group);
    // westbound traffic: cars that keep their distance and stop at red lights and the zebra
    const flow = (['sedan', 'suv', 'sedan', 'hatchback'] as const).map((m, i) => {
      const car = realCar(BASE, m);
      car.group.rotation.y = Math.PI;
      scene.add(car.group);
      return { car, x: 140 - i * 70, v: 11, max: 10.5 + i * 0.7 };
    });
    // parked cars along the far kerb
    for (const [m, x, z, ry] of [
      ['sedan', 58, -ROAD + 1.2, Math.PI],
      ['suv', 84, ROAD - 1.2, 0],
      ['sedan', -66, ROAD - 1.2, 0],
    ] as const) {
      const c = realCar(BASE, m);
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
    }

    /* ---------------------------------------------------------- people */
    const parent = skinned(BASE, 'insan', 1.78, Math.PI / 2, 0.9);
    const customer = skinned(BASE, 'insan', 1.74, Math.PI / 2, 0.62);
    const walkers = [
      {
        m: skinned(BASE, 'insan', 1.8, Math.PI / 2, 0.75),
        x: -60,
        z: -FRONT + 2.4,
        dir: 1,
        v: 1.35,
      },
      {
        m: skinned(BASE, 'insan', 1.72, Math.PI / 2, 0.5),
        x: 40,
        z: -FRONT + 1.3,
        dir: -1,
        v: 1.25,
      },
      { m: skinned(BASE, 'insan', 1.76, Math.PI / 2, 0.85), x: 10, z: FRONT - 1.6, dir: 1, v: 1.3 },
    ];
    const dogWalker = skinned(BASE, 'insan', 1.7, Math.PI / 2, 0.7);
    const dog = skinned(BASE, 'kopek', 0.78, Math.PI / 2, 1);
    scene.add(parent.group, customer.group, dogWalker.group, dog.group);
    for (const w of walkers) scene.add(w.m.group);
    const ringPath: [number, number][] = [
      [RING.x0, RING.z1],
      [RING.x1, RING.z1],
      [RING.x1, RING.z0],
      [RING.x0, RING.z0],
      [RING.x0, RING.z1],
    ];
    const ringLen = 2 * (RING.x1 - RING.x0 + (RING.z1 - RING.z0));
    const homePath: [number, number][] = [
      [DOOR_X, -FRONT - 0.3],
      [DOOR_X, -ROAD - 0.3],
      [DOOR_X, FAM.z - 1.3],
      [FAM.x - 1.2, FAM.z - 1.25],
    ];
    const shopPath: [number, number][] = [
      [-12, -FRONT + 2.2],
      [SHOP[0] + 0.8, -FRONT + 2.2],
      [SHOP[0] + 0.8, -FRONT - 1],
    ];

    /* ---------------------------------------------------------- the night sky */
    const moonDisc = new Mesh(
      new SphereGeometry(3.2, 20, 14),
      new MeshBasicMaterial({ color: 0xf2ead8, fog: false, transparent: true, opacity: 0 }),
    );
    const moonGlow = glow(0xc8d4ff, 26, 0.5);
    const moonDir = new Vector3(-0.9, 0.3, 0.12).normalize();
    scene.add(moonDisc, moonGlow);
    const plane = new Group();
    const blinkR = glow(0xff3a2a, 2.2, 3);
    const blinkW = glow(0xffffff, 1.6, 3);
    blinkW.position.x = 2.5;
    plane.add(blinkR, blinkW);
    scene.add(plane);

    /* ---------------------------------------------------------- the sun's path */
    const N = 96;
    const skyPts = Array.from({ length: N + 1 }, (_, i) =>
      sunDir(lerp(SUNRISE, SUNSET, i / N), new Vector3()),
    );
    // over the street: a half circle from east to west, under which the whole street fits
    const ARC = { c: new Vector3(0, 0, -6), r: 40 };
    const streetPts = skyPts.map((_, i) => {
      const a = Math.PI - (i / N) * Math.PI;
      return new Vector3(ARC.c.x + Math.cos(a) * ARC.r, Math.sin(a) * ARC.r * 0.86, ARC.c.z);
    });
    const ribMat = new MeshBasicMaterial({
      color: 0xffc27a,
      transparent: true,
      opacity: 0.5,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const trail = new Mesh(new BufferGeometry(), ribMat);
    trail.frustumCulled = false;
    scene.add(trail);
    const sideRibs = [-9, 9].map((dz) => {
      const pts = streetPts.map((p) =>
        p
          .clone()
          .setZ(p.z + dz)
          .multiplyScalar(1),
      );
      const g = new TubeGeometry(new CatmullRomCurve3(pts), 160, 0.16, 8, false);
      const m = new Mesh(g, ribMat.clone());
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    const vaultGeo = new CylinderGeometry(1, 1, 1, 64, 1, true, Math.PI / 2, Math.PI);
    vaultGeo.rotateX(Math.PI / 2);
    const vaultMat = new MeshBasicMaterial({
      color: 0xffa860,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const vault = new Mesh(vaultGeo, vaultMat);
    vault.scale.set(ARC.r, ARC.r * 0.86, 18);
    vault.position.copy(ARC.c);
    scene.add(vault);
    let trailKey = '';
    const tmp = new Vector3();
    const buildTrail = (upto: number, close: number) => {
      const key = `${upto.toFixed(3)}:${close.toFixed(3)}:${camera.position.x.toFixed(1)}:${camera.position.z.toFixed(1)}`;
      if (key === trailKey) return;
      trailKey = key;
      const n = Math.max(2, Math.round(upto * N));
      const pts: Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const sky = tmp
          .copy(skyPts[i] ?? skyPts[0] ?? tmp)
          .multiplyScalar(262)
          .add(camera.position);
        pts.push(sky.clone().lerp(streetPts[i] ?? sky, close));
      }
      trail.geometry.dispose();
      trail.geometry = new TubeGeometry(
        new CatmullRomCurve3(pts),
        Math.max(8, n * 2),
        lerp(0.9, 0.2, close),
        8,
        false,
      );
    };

    /* ---------------------------------------------------------- the frame */
    const sd = new Vector3();
    const look = new Vector3();
    const sunCol = new Color();
    const zen = new Color();
    const hor = new Color();
    const dist = new Vector3();
    let lastPos = [0, 0];
    let lateDone = 0;
    return ({ s, t, dt }) => {
      const step = Math.min(dt, 0.1);
      path.pick(camera.aspect).apply(camera, s);
      dome.position.copy(camera.position);
      starField.position.copy(camera.position);
      if (lateDone < 40) {
        // models load after the scene starts: give them their shadow flags once they are in
        lateDone++;
        if (lateDone % 10 === 0) for (const f of late) f();
      }

      /* the hour, the sun and the sky */
      const clock = clockAt(s);
      sunDir(clock, sd);
      const elev = (Math.asin(sd.y) * 180) / Math.PI;
      byElev(ZEN, elev, zen);
      byElev(HOR, elev, hor);
      byElev(HALO, elev, sky.uHalo.value);
      sky.uZen.value.copy(zen);
      sky.uHor.value.copy(hor);
      sky.uSun.value.copy(sd);
      sky.uDisk.value = smooth(-1.5, 1, elev) * lerp(14, 26, smooth(5, 30, elev));
      sky.uHaloAmt.value =
        lerp(1.1, 0.55, smooth(5, 40, elev)) * (0.4 + 0.6 * smooth(-14, -2, elev));
      if (scene.fog) scene.fog.color.copy(hor).lerp(zen, 0.25);
      const day = smooth(-8, 18, elev);
      const night = 1 - smooth(-6, 8, elev);
      const lit = 1 - smooth(-3, 12, elev);

      // the sunlight follows the shot, so its shadows stay sharp where the camera looks
      camera.getWorldDirection(look);
      const focus = look.multiplyScalar(26).add(camera.position);
      focus.y = 0;
      sun.target.position.copy(focus);
      sun.position.copy(sd).multiplyScalar(120).add(focus);
      byElev(LIGHT, elev, sunCol);
      sun.color.copy(sunCol);
      sun.intensity = smooth(-1, 4, elev) * (1.2 + 3.0 * Math.sin(Math.max(0, sd.y)));
      moon.intensity = 0.28 * night;
      hemi.color
        .copy(zen)
        .lerp(hor, 0.45)
        .lerp(c1.setHex(0x3a4670), night * 0.6);
      hemi.groundColor.setHex(0x5a5046).multiplyScalar(0.25 + 0.75 * day);
      hemi.intensity = 0.22 + 0.7 * day;
      scene.environmentIntensity = 0.1 + 0.25 * day;
      renderer.toneMappingExposure = 1.0 + 0.25 * night;
      bloom.strength = (small ? 0.4 : 0.5) + 0.15 * night;

      /* lights of the city: windows, lamps, signs */
      for (const r0 of roomMats) {
        const k = r0.shop ? lerp(0.55, 1, lit) : lerp(0.1, 1, lit);
        r0.m.color.copy(r0.base).multiplyScalar(k);
      }
      for (const p of plaster) p.emissiveIntensity = 0.3 * lit;
      for (const w of farWalls) w.emissiveIntensity = 1.4 * lit;
      for (const h of lampHeads) {
        h.mat.emissiveIntensity = 0.2 + 3 * lit;
        h.halo.visible = lit > 0.25;
      }
      for (const g of lanternGlass) g.emissiveIntensity = 3.2 * lit;
      for (const g of lanterns) g.visible = lit > 0.25;
      const pick = lampSpots
        .map((p) => ({ p, d: dist.copy(p).sub(focus).lengthSq() }))
        .sort((a, b) => a.d - b.d);
      pool.forEach((l, i) => {
        const spot = pick[i]?.p;
        if (spot) l.position.copy(spot);
        l.intensity = 40 * smooth(0.3, 0.8, lit);
      });
      starField.material.opacity = smooth(-10, -16, -elev) * 0.9;
      moonDisc.position.copy(moonDir).multiplyScalar(250).add(camera.position);
      moonGlow.position.copy(moonDisc.position);
      moonDisc.material.opacity = smooth(-4, -10, -elev);
      moonGlow.visible = moonDisc.material.opacity > 0.05;

      /* 1: the parent walks out, crosses at the zebra and gets into the car */
      // reaches the car door as the caption arrives, so the stop shows them beside it
      const walk = seg(s, 0.45, 0.96);
      const [px, pz, py] = along(homePath, walk);
      parent.group.visible = s > 0.42 && s < 1.27;
      const moved = Math.hypot(px - (lastPos[0] ?? 0), pz - (lastPos[1] ?? 0));
      lastPos = [px, pz];
      parent.group.position.set(px, pz < -ROAD ? WALK : 0, pz);
      turnTo(parent.group, py, 1);
      parent.step(step, clamp(moved / Math.max(step, 1e-3) / 1.35, 0, 2.2));

      /* 2: the car pulls out, waits at red while the side street crosses, then goes */
      const out = seg(s, 1.3, 1.6);
      const toLight = seg(s, 1.55, 1.92);
      const go = seg(s, 2.15, 3.1);
      const stopX = SIDE[0] - 4.1 - 2.2;
      const fx = lerp(FAM.x, FAM.x + 6, out) + (stopX - FAM.x - 6) * toLight + go * go * 180;
      const fz = lerp(FAM.z, ROAD / 4, smooth(0, 1, out));
      family.roll(Math.abs(fx - family.group.position.x));
      family.group.position.set(fx, 0, fz);
      family.group.rotation.y = Math.sin(out * Math.PI) * 0.22;
      family.lights(s > 1.28 && go < 0.98, lit > 0.3);
      family.blink(s > 1.28 && s < 1.5 && Math.sin(t * 8) > 0);
      family.group.visible = go < 0.99;
      const red = s > 1.55 && s < 2.12;
      signal.set(red ? 0 : s > 2.06 && s < 2.12 ? 1 : 2);
      signal2.set(red ? 0 : 2);
      sideSignal.set(red ? 2 : 0);
      const cross = seg(s, 1.64, 2.08);
      const cz = lerp(70, -70, cross);
      crosser.roll(Math.abs(cz - crosser.group.position.z));
      crosser.group.position.set(SIDE[1] - 2.6, 0, cz);
      crosser.group.visible = cross > 0 && cross < 1;
      crosser.lights(true, lit > 0.3);

      // westbound flow: brake for the zebra while the parent crosses, and for red
      const stops = [
        { x: SIDE[1] + 3.4, on: red },
        { x: DOOR_X + 2.4, on: walk > 0.1 && walk < 0.75 },
      ];
      const order = [...flow].sort((a, b) => a.x - b.x);
      for (const [i, c] of order.entries()) {
        const half = c.car.length / 2;
        let room = 1e9;
        for (const st of stops)
          if (st.on && c.x - half > st.x - 0.5) room = Math.min(room, c.x - half - st.x - 0.4);
        const lead = order[i - 1];
        if (lead && lead.x < c.x)
          room = Math.min(room, c.x - half - (lead.x + lead.car.length / 2) - 2.2);
        const allowed = Math.min(c.max, Math.sqrt(2 * 4.5 * Math.max(0, room)));
        c.v = c.v > allowed ? allowed : Math.min(allowed, c.v + 2.6 * step);
        c.x -= c.v * step;
        if (c.x < -150) c.x += 300;
        c.car.roll(c.v * step);
        c.car.group.position.set(c.x, 0, -ROAD / 4);
        c.car.lights(lit > 0.35, lit > 0.6);
      }

      /* 3: the shutter is up from morning to evening; a customer walks in */
      const up = seg(s, 2.3, 2.75) * (1 - seg(s, 4.55, 4.95));
      shutterRoll.scale.y = lerp(1, 0.04, up);
      shopLight.intensity = 5 * (0.3 + 0.7 * up) * (s < 4.95 ? 1 : 0.15);
      panelM.emissiveIntensity = s < 4.95 ? 0.8 : 0.15;
      (sign.material as MeshBasicMaterial).color.setScalar(lerp(0.9, 1.6, lit));
      const come = seg(s, 2.55, 3.2);
      const [qx, qz, qy] = along(shopPath, come);
      customer.group.visible = s > 2.5 && s < 3.22;
      customer.group.position.set(qx, WALK, qz);
      turnTo(customer.group, qy, 1);
      customer.step(step, come > 0 && come < 1 ? 1 : 0);

      /* walkers on the pavements, all day and into the night */
      for (const w of walkers) {
        w.x += w.dir * w.v * step;
        if (w.x > 110) w.x -= 220;
        if (w.x < -110) w.x += 220;
        w.m.group.position.set(w.x, w.x > SIDE[0] && w.x < SIDE[1] ? 0 : WALK, w.z);
        w.m.group.rotation.y = w.dir > 0 ? 0 : Math.PI;
        w.m.step(step, w.v / 1.35);
      }

      /* 4: round the park with the dog, the dog a step ahead */
      const lap = ((t * 1.25) % ringLen) / ringLen;
      const [wx, wz, wy] = along(ringPath, lap);
      dogWalker.group.position.set(wx, 0.25, wz);
      turnTo(dogWalker.group, wy, step * 6);
      dogWalker.step(step, 0.95);
      const [dx, dz, dy] = along(ringPath, (lap + 1.6 / ringLen) % 1);
      const sideOff = new Vector3(0, 0, 0.7).applyAxisAngle(new Vector3(0, 1, 0), dy);
      dog.group.position.set(dx + sideOff.x, 0.25, dz + sideOff.z);
      turnTo(dog.group, dy, step * 6);
      dog.step(step, 1.1);

      /* 5: a plane blinks across the night */
      const fly = seg(s, 4.6, 5.7);
      plane.visible = fly > 0 && fly < 1 && lit > 0.6;
      plane.position.set(lerp(140, -160, fly), 70 + fly * 8, -90);
      blinkR.visible = Math.sin(t * 6) > 0.3;
      blinkW.visible = Math.sin(t * 6 + 2) > 0.7;

      /* the sun's path: drawn through the day, then laid over the street */
      const close = smooth(5.2, 5.95, s);
      const upto = clamp((Math.min(clock, SUNSET) - SUNRISE) / (SUNSET - SUNRISE));
      const shown = s > 0.8 ? Math.max(upto, close) : 0;
      trail.visible = shown > 0.02;
      if (trail.visible) buildTrail(close > 0 ? 1 : shown, close);
      ribMat.opacity = lerp(0.28 * smooth(0.8, 1.2, s), 0.75, close);
      for (const m of sideRibs) {
        m.visible = close > 0.6;
        m.material.opacity = 0.55 * smooth(0.6, 1, close);
      }
      vault.visible = close > 0.5;
      vaultMat.opacity = 0.05 * smooth(0.5, 1, close);
    };
  });
};

/** The glow sprite of a street lamp (see real.streetLamp). */
function findSprite(o: Object3D): Sprite {
  const found: Sprite[] = [];
  o.traverse((c) => {
    if (c instanceof Sprite) found.push(c as Sprite);
  });
  const s = found[0];
  if (!s) throw new Error('lamp');
  return s;
}

export default init;
