/**
 * 3D kit of the "sinema" designs: a small, procedural toolbox on top of Three.js. Everything is
 * built from simple geometry at run time (no model files, no photos), so each design is original
 * and light. Scenes import only what they use.
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Fog,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type ColorRepresentation,
} from 'three';

export { Color, Group, Mesh, Vector3, PointLight, BoxGeometry, CylinderGeometry, SphereGeometry };
export { ConeGeometry, PlaneGeometry, MeshBasicMaterial, MeshStandardMaterial, DoubleSide };

/* ------------------------------------------------------------------ maths */

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before a, 1 after b, eased in between. */
export function seg(v: number, a: number, b: number): number {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** 0 → 1 → 0 bump: rises from a to b, holds until c, falls until d. */
export function bump(v: number, a: number, b: number, c: number, d: number): number {
  return Math.min(seg(v, a, b), 1 - seg(v, c, d));
}
/** Deterministic random numbers, so a scene looks the same on every visit. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/* ------------------------------------------------------------------ world */

export interface World {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Phones and small screens: fewer particles, no antialiasing. */
  small: boolean;
  resize: (w: number, h: number) => void;
  render: () => void;
  /**
   * Lighter settings for slow devices, applied one per call: effects first, then resolution.
   * Returns false when nothing is left to lower.
   */
  lower: () => boolean;
  /** Effects that can be turned down on a slow device (mirror, glow); see `lower`. */
  savers: (() => void)[];
}

export interface WorldOptions {
  bg: ColorRepresentation;
  fog?: [near: number, far: number];
  exposure?: number;
  fov?: number;
  /** Agently video: ayrıntı düzeyi elle verilir (telefon algısı yerine). */
  small?: boolean;
  /** Agently video: kare 2B tuvale kopyalanabilsin diye çizim tamponu korunur, piksel oranı 1. */
  video?: boolean;
}

/** WebGL is missing, the visitor saves data or the device is weak: keep the poster. */
export function canRun3d(): boolean {
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  if (nav.connection?.saveData) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function createWorld(canvas: HTMLCanvasElement, o: WorldOptions): World {
  const small = o.small ?? matchMedia('(max-width: 759px), (pointer: coarse)').matches;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: !small,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: !!o.video,
  });
  let ratio = o.video ? 1 : Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
  renderer.setPixelRatio(ratio);
  let size: [number, number] = [0, 0];
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure ?? 1.05;
  const scene = new Scene();
  scene.background = new Color(o.bg);
  if (o.fog) scene.fog = new Fog(new Color(o.bg), o.fog[0], o.fog[1]);
  const camera = new PerspectiveCamera(o.fov ?? 42, 1, 0.1, 400);
  const world: World = {
    renderer,
    scene,
    camera,
    small,
    savers: [],
    lower() {
      const saver = world.savers.shift();
      if (saver) {
        saver();
        return true;
      }
      if (ratio <= 0.75) return false;
      ratio = Math.max(0.75, ratio * 0.75);
      renderer.setPixelRatio(ratio);
      world.resize(...size);
      return true;
    },
    resize(w, h) {
      size = [w, h];
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(h, 1);
      // keep the subject in frame on tall phone screens
      camera.fov = (o.fov ?? 42) * (camera.aspect < 0.8 ? 1.35 : 1);
      // on tall screens the caption sits in the middle: lift the subject into the top part
      if (camera.aspect < 0.8) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    },
    render() {
      renderer.render(scene, camera);
    },
  };
  return world;
}

/**
 * Watches frame times and lowers the quality while the device cannot keep up (about 35 fps).
 * Loading frames are skipped; it gives up once nothing is left to lower.
 */
export function frameWatch(world: World, wait = 1.5) {
  let seen = 0;
  let done = false;
  const times: number[] = [];
  return (dt: number) => {
    if (done) return;
    seen += dt;
    if (seen < wait) return;
    times.push(dt);
    // 30 frames, or 2 seconds on a device too slow to draw 30
    const spent = times.reduce((a, b) => a + b, 0);
    if (times.length < 30 && (spent < 2 || times.length < 5)) return;
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)] ?? 0;
    times.length = 0;
    if (median > 1 / 35) {
      // far behind (under ~17 fps): two steps at once, so a weak phone is smooth sooner
      done = !world.lower() || (median > 1 / 17 && !world.lower());
      seen = wait - 0.5;
    }
  };
}

/** Sky light plus a key light; `sun` sets the key light colour. */
export function addLights(
  scene: Scene,
  sky: ColorRepresentation,
  ground: ColorRepresentation,
  sun: ColorRepresentation,
  power = 1,
) {
  const hemi = new HemisphereLight(sky, ground, 1.1 * power);
  const key = new DirectionalLight(sun, 1.6 * power);
  key.position.set(18, 30, 12);
  scene.add(hemi, key);
  return { hemi, key };
}

/* -------------------------------------------------------------- materials */

const matCache = new Map<string, MeshStandardMaterial>();
/** Flat-shaded standard material (low-poly look); shared per colour. */
export function mat(color: ColorRepresentation, rough = 0.7, metal = 0.05): MeshStandardMaterial {
  const key = `${new Color(color).getHexString()}|${rough}|${metal}`;
  let m = matCache.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true });
    matCache.set(key, m);
  }
  return m;
}
/** A surface that glows by itself (lamps, windows, screens). */
export function glowMat(color: ColorRepresentation, strength = 1.6): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x000000,
    emissive: new Color(color),
    emissiveIntensity: strength,
    roughness: 1,
  });
}

export function box(w: number, h: number, d: number, m: Material, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/* ---------------------------------------------------------------- shapes */

/** Extrudes a side profile (x forward, y up) into a solid of the given width. */
export function profile(
  points: [number, number][],
  width: number,
  m: Material,
  bevel = 0.06,
): Mesh {
  const s = new Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new ExtrudeGeometry(s, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return new Mesh(g, m);
}

export interface CarRig {
  group: Group;
  body: Group;
  wheels: Mesh[];
  /** Front and rear lamps; hazard lights blink through `blink`. */
  head: Mesh[];
  tail: Mesh[];
  blink: (on: boolean) => void;
  /** Rolls the wheels for a distance driven. */
  roll: (distance: number) => void;
}

export type CarKind = 'sedan' | 'hatch' | 'suv' | 'van';

/** A stylised car: about 4.4 long, 1.8 wide; faces +x. */
export function makeCar(
  color: ColorRepresentation,
  kind: CarKind = 'sedan',
  glass: ColorRepresentation = 0x1a2633,
): CarRig {
  const group = new Group();
  const body = new Group();
  group.add(body);
  const paint = mat(color, 0.35, 0.35);
  const dark = mat(0x16181c, 0.9);
  const win = mat(glass, 0.15, 0.6);
  const shapes: Record<CarKind, { low: [number, number][]; top: [number, number][]; w: number }> = {
    sedan: {
      low: [
        [-2.2, 0.35],
        [2.2, 0.35],
        [2.25, 0.8],
        [1.5, 0.95],
        [-2.1, 0.98],
        [-2.25, 0.75],
      ],
      top: [
        [-1.45, 0.95],
        [0.95, 0.95],
        [0.35, 1.5],
        [-1.0, 1.52],
      ],
      w: 1.8,
    },
    hatch: {
      low: [
        [-1.9, 0.35],
        [1.95, 0.35],
        [2.0, 0.8],
        [1.3, 0.97],
        [-1.9, 1.0],
        [-1.95, 0.7],
      ],
      top: [
        [-1.85, 0.97],
        [0.75, 0.97],
        [0.1, 1.55],
        [-1.7, 1.58],
      ],
      w: 1.75,
    },
    suv: {
      low: [
        [-2.2, 0.45],
        [2.2, 0.45],
        [2.25, 1.0],
        [1.55, 1.15],
        [-2.15, 1.2],
        [-2.25, 0.9],
      ],
      top: [
        [-2.05, 1.15],
        [1.0, 1.15],
        [0.55, 1.9],
        [-1.95, 1.92],
      ],
      w: 1.95,
    },
    van: {
      low: [
        [-2.4, 0.45],
        [2.35, 0.45],
        [2.4, 1.1],
        [1.7, 1.35],
        [-2.4, 1.35],
      ],
      top: [
        [-2.4, 1.3],
        [1.75, 1.3],
        [1.2, 2.35],
        [-2.4, 2.4],
      ],
      w: 1.95,
    },
  };
  const s = shapes[kind];
  body.add(profile(s.low, s.w, paint, 0.08));
  const cabin = profile(s.top, s.w - 0.18, paint, 0.06);
  body.add(cabin);
  // glass band: a slightly narrower, darker copy of the cabin
  const glassBand = profile(
    s.top.map(([x, y]) => [x * 0.96, y + (y > 1 ? -0.06 : 0.04)] as [number, number]),
    s.w - 0.12,
    win,
    0.02,
  );
  body.add(glassBand);
  const wheels: Mesh[] = [];
  const wg = new CylinderGeometry(0.4, 0.4, 0.3, 14);
  wg.rotateX(Math.PI / 2);
  const front = s.low[1]?.[0] ?? 2;
  const back = s.low[0]?.[0] ?? -2;
  for (const x of [front - 0.75, back + 0.75])
    for (const z of [s.w / 2 - 0.1, -s.w / 2 + 0.1]) {
      const w = new Mesh(wg, dark);
      w.position.set(x, 0.4, z);
      const hub = box(0.32, 0.32, 0.31, mat(0x9aa3ad, 0.3, 0.8));
      w.add(hub);
      body.add(w);
      wheels.push(w);
    }
  const headM = glowMat(0xfff3d6, 2.2);
  const tailM = glowMat(0xff2a2a, 1.6);
  const head: Mesh[] = [];
  const tail: Mesh[] = [];
  const nose = (s.low[2]?.[0] ?? 2.2) + 0.02;
  for (const z of [s.w / 2 - 0.32, -s.w / 2 + 0.32]) {
    const h = box(0.06, 0.14, 0.38, headM, nose, (s.low[2]?.[1] ?? 0.8) - 0.12, z);
    const t = box(0.06, 0.12, 0.34, tailM, back - 0.02, (s.low[5]?.[1] ?? 0.8) + 0.02, z);
    body.add(h, t);
    head.push(h);
    tail.push(t);
  }
  const blinkM = glowMat(0xffa21a, 2.4);
  const blinkers = [head[0], head[1], tail[0], tail[1]].map((l) => {
    const b = box(0.07, 0.08, 0.12, blinkM);
    if (l) b.position.copy(l.position).add(new Vector3(0, -0.12, 0));
    body.add(b);
    return b;
  });
  let rolled = 0;
  return {
    group,
    body,
    wheels,
    head,
    tail,
    blink(on) {
      blinkers.forEach((b) => (b.visible = on));
    },
    roll(distance) {
      rolled += distance;
      wheels.forEach((w) => (w.rotation.z = -rolled / 0.4));
    },
  };
}

export interface HouseRig {
  group: Group;
  windows: Mesh[];
  /** Parts that can fall apart in an earthquake. */
  pieces: Mesh[];
  roof: Group;
}

/** A two-storey house with a gable roof; about 6 wide, 5 deep, 6.5 high. */
export function makeHouse(
  wall: ColorRepresentation,
  roof: ColorRepresentation,
  light: ColorRepresentation = 0xffc879,
): HouseRig {
  const group = new Group();
  const wm = mat(wall, 0.85);
  const pieces: Mesh[] = [];
  const floors = [0, 1];
  for (const f of floors) {
    const m = box(6, 2.4, 5, wm, 0, 1.2 + f * 2.4, 0);
    group.add(m);
    pieces.push(m);
  }
  const trim = box(6.2, 0.18, 5.2, mat(0xf2ece2, 0.6), 0, 2.4, 0);
  group.add(trim);
  pieces.push(trim);
  const roofG = new Group();
  const r = profile(
    [
      [-3.4, 0],
      [3.4, 0],
      [0, 2.1],
    ],
    5.6,
    mat(roof, 0.6),
    0.05,
  );
  r.rotation.y = Math.PI / 2;
  roofG.add(r);
  const chimney = box(0.6, 1.6, 0.6, mat(0x7b4a37, 0.9), 0, 1.4, 1.5);
  roofG.add(chimney);
  roofG.position.y = 4.8;
  group.add(roofG);
  const windows: Mesh[] = [];
  const winOn = glowMat(light, 1.4);
  for (const f of floors)
    for (const x of [-1.8, 0, 1.8]) {
      if (f === 0 && x === 0) continue;
      const w = box(0.9, 1.1, 0.08, winOn, x, 1.3 + f * 2.4, 2.52);
      group.add(w);
      windows.push(w);
    }
  const door = box(1.0, 1.9, 0.1, mat(0x5a3a28, 0.8), 0, 0.95, 2.52);
  group.add(door);
  pieces.push(door);
  return { group, windows, pieces, roof: roofG };
}

/** A street block with lit windows, drawn once on a canvas texture. */
export function makeTower(
  w: number,
  h: number,
  d: number,
  color: ColorRepresentation,
  lit: string,
  seed = 3,
): Mesh {
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 8)
      for (let x = 4; x < 60; x += 8) {
        if (r() < 0.42) continue;
        g.fillStyle = r() < 0.75 ? lit : '#33405a';
        g.fillRect(x, y, 5, 5);
      }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const m = new MeshStandardMaterial({
    color,
    roughness: 0.8,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.9,
    flatShading: true,
  });
  const mesh = new Mesh(new BoxGeometry(w, h, d), m);
  mesh.position.y = h / 2;
  return mesh;
}

export function makeTree(scale = 1, leaf: ColorRepresentation = 0x2f6b3a): Group {
  const g = new Group();
  const trunk = new Mesh(new CylinderGeometry(0.12, 0.18, 1.2, 6), mat(0x5b3d26));
  trunk.position.y = 0.6;
  const crown = new Mesh(new DodecahedronGeometry(0.9, 0), mat(leaf, 0.9));
  crown.position.y = 1.7;
  crown.scale.set(1, 1.15, 1);
  g.add(trunk, crown);
  g.scale.setScalar(scale);
  return g;
}

export interface FigureRig {
  group: Group;
  /** Walk cycle phase in radians; 0 stands still. */
  walk: (phase: number, amount?: number) => void;
}

/** A faceless, stylised person (no injuries are ever shown). About 1.75 tall, faces +x. */
export function makeFigure(
  cloth: ColorRepresentation,
  skin: ColorRepresentation = 0xd9a57f,
): FigureRig {
  const group = new Group();
  const cm = mat(cloth, 0.9);
  const torso = new Mesh(new CylinderGeometry(0.22, 0.26, 0.7, 8), cm);
  torso.position.y = 1.15;
  const head = new Mesh(new SphereGeometry(0.17, 10, 8), mat(skin, 0.8));
  head.position.y = 1.65;
  const limb = (len: number, r: number, m: Material) => {
    const pivot = new Group();
    const g = new CylinderGeometry(r, r * 0.9, len, 6);
    g.translate(0, -len / 2, 0);
    pivot.add(new Mesh(g, m));
    return pivot;
  };
  const legs = [limb(0.8, 0.09, mat(0x23262d, 0.9)), limb(0.8, 0.09, mat(0x23262d, 0.9))];
  legs.forEach((l, i) => l.position.set(0, 0.8, i ? -0.1 : 0.1));
  const arms = [limb(0.65, 0.07, cm), limb(0.65, 0.07, cm)];
  arms.forEach((a, i) => a.position.set(0, 1.45, i ? -0.3 : 0.3));
  group.add(torso, head, ...legs, ...arms);
  return {
    group,
    walk(phase, amount = 0.6) {
      const s = Math.sin(phase) * amount;
      legs[0]?.rotation.set(0, 0, s);
      legs[1]?.rotation.set(0, 0, -s);
      arms[0]?.rotation.set(0, 0, -s * 0.8);
      arms[1]?.rotation.set(0, 0, s * 0.8);
    },
  };
}

/** Flat ground with an optional road strip along x. */
export function makeGround(color: ColorRepresentation, size = 240): Mesh {
  const g = new Mesh(new PlaneGeometry(size, size), mat(color, 1));
  g.rotation.x = -Math.PI / 2;
  return g;
}

export function makeRoad(
  length: number,
  width: number,
  dash: ColorRepresentation = 0xe8e2c8,
): Group {
  const g = new Group();
  const asphalt = new Mesh(new PlaneGeometry(length, width), mat(0x24262b, 0.95));
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.y = 0.01;
  g.add(asphalt);
  const dm = mat(dash, 0.6);
  for (let x = -length / 2 + 2; x < length / 2; x += 6) {
    const d = new Mesh(new PlaneGeometry(2.6, 0.16), dm);
    d.rotation.x = -Math.PI / 2;
    d.position.set(x, 0.02, 0);
    g.add(d);
  }
  return g;
}

/* -------------------------------------------------------------- particles */

let dot: CanvasTexture | null = null;
/** Soft round sprite shared by every particle system. */
function dotTexture(): CanvasTexture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  dot = new CanvasTexture(c);
  return dot;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
}

/**
 * Particles that live, move and fade: fire, smoke, sparks, splashes, dust. `spawn` places a new
 * particle; `colorAt` colours it by age (0 young … 1 old).
 */
export class Swarm {
  readonly points: Points;
  private readonly list: Particle[] = [];
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly tmp = new Color();
  rate = 0;
  private debt = 0;

  constructor(
    readonly max: number,
    size: number,
    readonly spawn: (p: Particle) => void,
    readonly colorAt: (age: number, out: Color) => Color,
    additive = true,
    readonly gravity = 0,
  ) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 3));
    const m = new PointsMaterial({
      size,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
      opacity: additive ? 1 : 0.55,
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
  }

  /** Adds `n` particles at once (an explosion of sparks, a splash). */
  burst(n: number) {
    for (let i = 0; i < n && this.list.length < this.max; i++) this.add();
  }

  private add() {
    const p: Particle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 };
    this.spawn(p);
    this.list.push(p);
  }

  update(dt: number) {
    this.debt += this.rate * dt;
    while (this.debt >= 1 && this.list.length < this.max) {
      this.add();
      this.debt -= 1;
    }
    if (this.list.length >= this.max) this.debt = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.max) {
        this.list.splice(i, 1);
        continue;
      }
      p.vy += this.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (this.gravity < 0 && p.y < 0.02) {
        p.y = 0.02;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
    }
    const n = this.list.length;
    for (let i = 0; i < this.max; i++) {
      const p = i < n ? this.list[i] : undefined;
      const j = i * 3;
      if (!p) {
        this.pos[j + 1] = -999;
        continue;
      }
      this.pos[j] = p.x;
      this.pos[j + 1] = p.y;
      this.pos[j + 2] = p.z;
      const c = this.colorAt(p.life / p.max, this.tmp);
      this.col[j] = c.r;
      this.col[j + 1] = c.g;
      this.col[j + 2] = c.b;
    }
    const g = this.points.geometry;
    (g.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }
}

const FIRE = [new Color(0xfff1b0), new Color(0xffa22a), new Color(0xe0400f), new Color(0x2a0a04)];
/** Flames rising from a rectangle around `at` (w × d). */
export function makeFire(at: Vector3, w: number, d: number, n = 260, size = 0.9): Swarm {
  return new Swarm(
    n,
    size,
    (p) => {
      p.x = at.x + (Math.random() - 0.5) * w;
      p.y = at.y + Math.random() * 0.2;
      p.z = at.z + (Math.random() - 0.5) * d;
      p.vx = (Math.random() - 0.5) * 0.4;
      p.vy = 1.4 + Math.random() * 1.8;
      p.vz = (Math.random() - 0.5) * 0.4;
      p.max = 0.6 + Math.random() * 0.7;
    },
    (age, out) => {
      const k = age * (FIRE.length - 1);
      const i = Math.min(FIRE.length - 2, Math.floor(k));
      const a = FIRE[i] ?? FIRE[0];
      const b = FIRE[i + 1] ?? FIRE[0];
      if (a && b) out.copy(a).lerp(b, k - i);
      return out.multiplyScalar(1 - age * 0.6);
    },
  );
}

/** Dark smoke drifting up and sideways. */
export function makeSmoke(at: Vector3, n = 120, tint: ColorRepresentation = 0x3a3a3e): Swarm {
  const base = new Color(tint);
  return new Swarm(
    n,
    3.2,
    (p) => {
      p.x = at.x + (Math.random() - 0.5) * 1.2;
      p.y = at.y + Math.random() * 0.5;
      p.z = at.z + (Math.random() - 0.5) * 1.2;
      p.vx = 0.3 + Math.random() * 0.5;
      p.vy = 1 + Math.random() * 0.8;
      p.vz = (Math.random() - 0.5) * 0.3;
      p.max = 2.5 + Math.random() * 1.5;
    },
    (age, out) => out.copy(base).multiplyScalar(1 - age * 0.7),
    false,
  );
}

/** Bright sparks that fall and bounce; call `burst` at the moment of impact. */
export function makeSparks(at: () => Vector3, n = 160, hue: ColorRepresentation = 0xffc35a): Swarm {
  const c0 = new Color(0xffffff);
  const c1 = new Color(hue);
  return new Swarm(
    n,
    0.22,
    (p) => {
      const o = at();
      p.x = o.x;
      p.y = o.y;
      p.z = o.z;
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 6;
      p.vx = Math.cos(a) * s;
      p.vy = 1 + Math.random() * 5;
      p.vz = Math.sin(a) * s;
      p.max = 0.5 + Math.random() * 0.9;
    },
    (age, out) =>
      out
        .copy(c0)
        .lerp(c1, age)
        .multiplyScalar(1 - age),
    true,
    -14,
  );
}

/** Rain or hail inside a box around `centre`; set `rate` to change the weather. */
export function makeRain(centre: () => Vector3, n = 900, hail = false): Swarm {
  const c = new Color(hail ? 0xe9f2ff : 0x9fb7d6);
  return new Swarm(
    n,
    hail ? 0.34 : 0.12,
    (p) => {
      const o = centre();
      p.x = o.x + (Math.random() - 0.5) * 40;
      p.y = o.y + 14 + Math.random() * 6;
      p.z = o.z + (Math.random() - 0.5) * 40;
      p.vx = -1;
      p.vy = hail ? -16 : -26;
      p.vz = 0;
      p.max = 1.2;
    },
    (age, out) => out.copy(c).multiplyScalar(hail ? 1 : 0.7 * (1 - age * 0.3)),
    !hail,
    hail ? -12 : 0,
  );
}

/** A water surface whose level and waves can be animated. */
export class Water {
  readonly mesh: Mesh;
  private readonly base: Float32Array;
  constructor(w: number, d: number, color: ColorRepresentation = 0x2f6f9a, opacity = 0.78) {
    const g = new PlaneGeometry(w, d, 24, 24);
    g.rotateX(-Math.PI / 2);
    this.base = Float32Array.from(g.getAttribute('position').array);
    this.mesh = new Mesh(
      g,
      new MeshStandardMaterial({
        color,
        roughness: 0.15,
        metalness: 0.2,
        transparent: true,
        opacity,
        flatShading: true,
      }),
    );
  }
  update(t: number, level: number, wave = 0.12) {
    const a = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      const x = this.base[i * 3] ?? 0;
      const z = this.base[i * 3 + 2] ?? 0;
      a.setY(i, Math.sin(x * 0.7 + t * 1.6) * wave + Math.cos(z * 0.9 + t * 1.2) * wave * 0.7);
    }
    a.needsUpdate = true;
    this.mesh.position.y = level;
    this.mesh.visible = level > -0.05;
  }
}

/** A flickering point light for fire, sirens and alarms. */
export function flicker(light: PointLight, t: number, base: number, amount = 0.35) {
  light.intensity =
    base * (1 - amount + amount * (Math.sin(t * 23) * 0.5 + Math.sin(t * 37) * 0.5 + 1) * 0.5);
}

/** A translucent dome that rises over something when it is protected. */
export function makeShield(radius: number, color: ColorRepresentation): Mesh {
  const m = new MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.18,
    side: DoubleSide,
    depthWrite: false,
    blending: AdditiveBlending,
    wireframe: false,
  });
  const g = new SphereGeometry(radius, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const dome = new Mesh(g, m);
  const wire = new Mesh(
    g,
    new MeshBasicMaterial({
      color,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
  dome.add(wire);
  return dome;
}

/** Shakes an object around its rest position (earthquake), strength 0..1. */
export function shake(o: Object3D, rest: Vector3, t: number, strength: number) {
  o.position.set(
    rest.x + Math.sin(t * 41) * 0.18 * strength + Math.sin(t * 17) * 0.1 * strength,
    rest.y + Math.abs(Math.sin(t * 29)) * 0.06 * strength,
    rest.z + Math.cos(t * 37) * 0.14 * strength,
  );
}

/* --------------------------------------------------------------- journey */

export interface Key {
  /** Station index the key belongs to; fractions place keys between stations. */
  at: number;
  pos: [number, number, number];
  look: [number, number, number];
}

/**
 * One continuous camera move through every station. `s` runs from 0 (the opening, under the
 * form) through 1..n (the chapters) to n + 1 (the closing shot).
 */
export class Journey {
  private readonly pos: CatmullRomCurve3;
  private readonly look: CatmullRomCurve3;
  private readonly ats: number[];
  constructor(keys: Key[]) {
    const k = [...keys].sort((a, b) => a.at - b.at);
    this.ats = k.map((x) => x.at);
    this.pos = new CatmullRomCurve3(
      k.map((x) => new Vector3(...x.pos)),
      false,
      'centripetal',
    );
    this.look = new CatmullRomCurve3(
      k.map((x) => new Vector3(...x.look)),
      false,
      'centripetal',
    );
  }
  /** Curve parameter for a station position. */
  private u(s: number): number {
    const a = this.ats;
    const n = a.length - 1;
    if (s <= (a[0] ?? 0)) return 0;
    if (s >= (a[n] ?? 0)) return 1;
    let i = 0;
    while (i < n - 1 && s > (a[i + 1] ?? 0)) i++;
    const f = (s - (a[i] ?? 0)) / Math.max(1e-6, (a[i + 1] ?? 0) - (a[i] ?? 0));
    return (i + f) / n;
  }
  apply(camera: PerspectiveCamera, s: number) {
    const u = this.u(s);
    camera.position.copy(this.pos.getPoint(u));
    camera.lookAt(this.look.getPoint(u));
  }
}

/**
 * Where each caption sits on the scroll: p (0..1) at which its middle reaches the middle of
 * the screen. The scene maps p to stations with `stationOf`.
 */
export function chapterMarks(hero: HTMLElement): number[] {
  const top = hero.getBoundingClientRect().top + window.scrollY;
  const span = hero.offsetHeight - window.innerHeight;
  if (span <= 0) return [];
  return [...hero.querySelectorAll<HTMLElement>('[data-chapter]')].map((el) => {
    const r = el.getBoundingClientRect();
    const mid = r.top + window.scrollY + r.height / 2 - top;
    return clamp((mid - window.innerHeight / 2) / span);
  });
}

/** Scroll progress → station position: 0 at the top, i at caption i, n + 1 at the end. */
export function stationOf(p: number, marks: number[]): number {
  const knots = [0, ...marks, 1];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i] ?? 0;
    const b = knots[i + 1] ?? 1;
    if (p <= b) return i + clamp((p - a) / Math.max(1e-6, b - a));
  }
  return knots.length - 1;
}
