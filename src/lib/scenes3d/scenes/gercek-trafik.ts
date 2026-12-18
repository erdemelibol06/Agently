/**
 * Trafik, realistic rainy night ("Gerçek Bulvar"): the Yağmurlu Bulvar story with real car,
 * ambulance and person models, photographed wet asphalt, lit apartment blocks and glow.
 * Your car brakes too late and hits the car waiting at the pedestrian light → that car is
 * pushed onto the pavement into the glazed front of a pastry shop → an ambulance comes and the
 * other driver walks to it → the camera comes back to your own car, which turns grey: it is not
 * on this policy. Whatever the policy pays for gets a hi-vis ring of light.
 * Stations: 0 opening, 1 other car, 2 shop window, 3 other driver, 4 your own car, 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  Box3,
  BufferGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Path,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
} from 'three';
import type { SceneInit } from '../core';
import {
  box,
  clamp,
  DoubleSide,
  Journey,
  lerp,
  makeRain,
  makeSparks,
  PointLight,
  rng,
  seg,
  Vector3,
} from '../sinema/kit';
import {
  addBloom,
  addWetMirror,
  asphalt,
  glow,
  loadModel,
  modelBase,
  nightEnvironment,
  realCar,
  realPerson,
  streetLamp,
  trafficLight,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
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
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away and higher up, above the caption at the bottom.
 */
function framed(shots: Shot[], amount = 0.27) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number) =>
    shots.map((sh) => {
      const q = new Vector3(...sh.subj);
      const p = new Vector3(...sh.pos).sub(q).multiplyScalar(pull).add(q);
      const d = q.clone().sub(p);
      const right = d.clone().normalize().cross(up).normalize();
      const look = q
        .clone()
        .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
        .addScaledVector(up, -d.length() * (lift < 0 ? (sh.lift ?? 0.12) : lift));
      return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
    });
  const wideKeys = make(amount, 1, 0);
  const tallKeys = make(0, 1.15, -1);
  const wide = new Journey(wideKeys);
  const tall = new Journey(tallKeys);
  return {
    keys: [...wideKeys, ...tallKeys],
    apply(camera: PerspectiveCamera, s: number) {
      (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
    },
  };
}

/** Night sky: deep blue overhead, sodium-orange city glow at the horizon. */
function sky(): Mesh {
  const g = new SphereGeometry(320, 24, 12);
  const pos = g.getAttribute('position');
  const top = new Color(0x04070c);
  const mid = new Color(0x0e1a26);
  const low = new Color(0x3a2e26);
  const c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 320;
    const col =
      y > 0.15
        ? mid.clone().lerp(top, (y - 0.15) / 0.85)
        : low.clone().lerp(mid, Math.max(0, y + 0.1) / 0.25);
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false }));
}

/** A light-box shop sign: plain words (no brand), lit from inside. */
function sign(text: string, color: string, w: number, h = w / 5): Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.font = `700 ${Math.round(c.height * 0.62)}px "Albert Sans", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height * 0.54);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return new Mesh(
    new PlaneGeometry(w, h),
    new MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: t,
      emissiveIntensity: 0.9,
    }),
  );
}

const HIVIS = 0xc6f03a;

/** The mark of "this policy pays": a ring of light on the ground. */
function halo(radius: number) {
  const g = new Group();
  const ring = new Mesh(
    new RingGeometry(radius - 0.12, radius, 96),
    new MeshBasicMaterial({
      // kept below the bloom threshold: a crisp line, not a glare over the scene
      color: new Color(HIVIS).multiplyScalar(0.62),
      transparent: true,
      opacity: 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);
  g.scale.setScalar(0.001);
  return g;
}

/** Broken glass and plastic lying where they fell: random sizes, angles and tilts. */
function debris(
  seed: number,
  count: number,
  at: [x: number, y: number, z: number],
  spread: [number, number],
  material: Material,
  size: [number, number],
  geo: BufferGeometry = new PlaneGeometry(1, 1),
): Group {
  const r = rng(seed);
  const g = new Group();
  for (let i = 0; i < count; i++) {
    const p = new Mesh(geo, material);
    const s = size[0] + r() * (size[1] - size[0]);
    p.scale.set(s * (0.5 + r()), s * (0.4 + r() * 0.8), 1);
    // most lie flat, some lean on another piece
    p.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.5, (r() - 0.5) * 0.3, r() * Math.PI * 2);
    // denser near the point of impact
    const d = Math.pow(r(), 1.6);
    const a = r() * Math.PI * 2;
    p.position.set(
      at[0] + Math.cos(a) * d * spread[0],
      at[1] + 0.01 + r() * 0.02,
      at[2] + Math.sin(a) * d * spread[1],
    );
    g.add(p);
  }
  g.visible = false;
  return g;
}

/** A thin splinter: an uneven triangle. */
function triangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-0.5, -0.4, 0, 0.5, -0.15, 0, -0.1, 0.55, 0]), 3),
  );
  g.computeVertexNormals();
  return g;
}

/** What is left of a broken pane: the frame edge with jagged glass teeth pointing inwards. */
function jaggedFrame(w: number, h: number, seed: number): ShapeGeometry {
  const r = rng(seed);
  const outer = new Shape();
  outer.moveTo(-w / 2, -h / 2);
  outer.lineTo(w / 2, -h / 2);
  outer.lineTo(w / 2, h / 2);
  outer.lineTo(-w / 2, h / 2);
  outer.closePath();
  // walk round the pane: every few centimetres a tooth of random depth
  const hole = new Path();
  const corners: [number, number][] = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
  let first = true;
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = corners[k] ?? [0, 0];
    const [bx, by] = corners[(k + 1) % 4] ?? [0, 0];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(3, Math.round(len / 0.16));
    // inward normal
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.15 + r() * 0.7) / n;
      const big = r() < 0.16;
      const d = 0.04 + (big ? 0.25 + r() * 0.45 : r() * 0.14);
      const x = ax + (bx - ax) * f + nx * d;
      const y = ay + (by - ay) * f + ny * d;
      const cx = Math.max(-w / 2 + 0.02, Math.min(w / 2 - 0.02, x));
      const cy = Math.max(-h / 2 + 0.02, Math.min(h / 2 - 0.02, y));
      if (first) hole.moveTo(cx, cy);
      else hole.lineTo(cx, cy);
      first = false;
    }
  }
  hole.closePath();
  outer.holes.push(hole);
  return new ShapeGeometry(outer);
}

/** Soft diagonal streaks: street light caught in a shop window. */
function sheenTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 256);
    for (const [x, wd, a] of [
      [20, 26, 0.55],
      [62, 8, 0.35],
      [96, 16, 0.25],
    ] as const) {
      const gr = g.createLinearGradient(x - wd, 0, x + wd, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.save();
      g.translate(64, 128);
      g.rotate(-0.35);
      g.translate(-64, -128);
      g.fillStyle = gr;
      g.fillRect(x - wd, -80, wd * 2, 420);
      g.restore();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const easeOut = (v: number) => 1 - (1 - clamp(v)) * (1 - clamp(v));

/* layout (metres): the boulevard runs along x; you drive +x in the lanes at +z (right side) */
const KERB = 7;
const FRONT = 13; // building fronts on both sides
const PAVE_Y = 0.16;
const LANE = 5.25; // kerb-side lane
const SHOP = { x0: 25.5, x1: 35.5, z0: 10.4 }; // glazed pastry-shop front on the pavement
const OTHER_AT = new Vector3(27, 0, LANE); // waiting at the pedestrian light
const OTHER_END = new Vector3(30.4, PAVE_Y, 9.55);
const OTHER_YAW = -0.9;
const EGO_END = 22.35;
const AMB_AT = new Vector3(39.5, 0, 4.9);

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-trafik');
  return cinema(env, { bg: 0x081017, fog: [60, 210], exposure: 1.05, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    nightEnvironment(world, 0.16);
    addBloom(world, small ? 0.6 : 0.8, 0.45, 0.85);
    const mirror = !small;
    const wet = mirror ? addWetMirror(world, 260) : null;
    // lettered signs stay out of the wet-road reflection, so no text is ever seen mirrored
    const signs: Mesh[] = [];
    if (wet) {
      const render = wet.onBeforeRender.bind(wet);
      wet.onBeforeRender = (...a) => {
        for (const m of signs) m.visible = false;
        render(...a);
        for (const m of signs) m.visible = true;
      };
    }
    const dome = sky();
    scene.add(dome);
    const moon = new DirectionalLight(0x8aa2d8, 0.3);
    moon.position.set(-60, 90, -40);
    scene.add(moon, new HemisphereLight(0x4d6078, 0x0b0a0a, 0.5));

    /* ------------------------------------------------------ camera route */
    const move = framed([
      { at: 0, pos: [-40, 16, -4], subj: [14, 0, 7] },
      { at: 0.5, pos: [-24, 3.4, -1.5], subj: [0, 1.1, LANE] },
      { at: 1, pos: [17, 2.3, -2.2], subj: [26.5, 0.9, 6], side: 1 },
      { at: 1.5, pos: [22, 5.5, -3], subj: [30, 1, 9.5] },
      { at: 2, pos: [27, 4.4, 0], subj: [30.8, 1.2, 10.4], side: -1 },
      { at: 2.5, pos: [30, 5.5, -3], subj: [35.5, 1, 7] },
      { at: 3, pos: [28.5, 2.7, 0.8], subj: [35.2, 1.0, 6.0], side: 1, lift: 0.01 },
      { at: 3.5, pos: [37, 6.5, -7], subj: [25, 1, LANE] },
      { at: 4, pos: [17, 2.6, -0.8], subj: [22.2, 0.8, LANE], side: -1 },
      { at: 4.5, pos: [6, 11, -1.5], subj: [28, 0, 7] },
      { at: 5, pos: [-8, 21, -2], subj: [30, 0, 8] },
    ]);

    /* ------------------------------------------------------ the boulevard */
    const road = new Mesh(new PlaneGeometry(260, 260), asphalt(BASE, 34, mirror));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    scene.add(road);
    const paint = new MeshStandardMaterial({ color: 0xc9c5b8, roughness: 0.55 });
    for (let x = -120; x < 120; x += 9) {
      // lane lines (dashed) and the double centre line
      if (x > 29 && x < 35) continue;
      scene.add(box(4, 0.02, 0.13, paint, x, 0.028, 3.5));
      scene.add(box(4, 0.02, 0.13, paint, x, 0.028, -3.5));
    }
    scene.add(box(240, 0.02, 0.12, paint, -2.5, 0.028, 0.12));
    scene.add(box(240, 0.02, 0.12, paint, -2.5, 0.028, -0.12));
    // the pedestrian crossing and the stop lines before it
    for (let i = -6; i <= 6; i++)
      if (i !== 0) scene.add(box(3.2, 0.02, 0.55, paint, 32.4, 0.029, i * 1.05));
    scene.add(box(0.35, 0.02, 6.6, paint, 29.9, 0.029, 3.6));
    scene.add(box(0.35, 0.02, 6.6, paint, 34.9, 0.029, -3.6));
    // pavements: interlocking pavers between the kerbs and the building fronts
    const pave = pavers(BASE, 240, FRONT - KERB);
    const kerb = worn(BASE, 240, 0.6, 0xa4a4a2);
    for (const side of [1, -1]) {
      scene.add(box(240, PAVE_Y, FRONT - KERB, pave, 0, PAVE_Y / 2, side * ((FRONT + KERB) / 2)));
      scene.add(box(240, 0.18, 0.3, kerb, 0, 0.09, side * (KERB - 0.15)));
    }

    /* ------------------------------------------------------ blocks */
    const route = move.keys.flatMap((k, n) => {
      const nx = move.keys[n + 1];
      const mid =
        nx && nx.at > k.at
          ? [[(k.pos[0] + nx.pos[0]) / 2, (k.pos[1] + nx.pos[1]) / 2, (k.pos[2] + nx.pos[2]) / 2]]
          : [];
      return [k.pos, ...mid] as P3[];
    });
    const r = rng(31);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    let style = 0;
    for (const side of [1, -1]) {
      let at = -96;
      while (at < 110) {
        const nw = 3 + Math.floor(r() * 3);
        const nd = 4 + Math.floor(r() * 2);
        const w = nw * 3;
        const d = nd * 3;
        const x = at + w / 2;
        at += w;
        // the shop's building gets a calm, regular front
        const hero = side > 0 && x - w / 2 < 31 && x + w / 2 > 30;
        const floors = hero ? 6 : 4 + Math.floor(r() * 5);
        if (!hero && r() < 0.12) {
          at += 3; // a side street now and then
          continue;
        }
        const spec = { x, z: side * (FRONT + d / 2), nx: nw, nz: nd, floors, style: style++ };
        (Math.abs(x - 20) < (small ? 48 : 64) ? near : far).push(spec);
      }
      // a taller row behind, seen over the roofs
      for (let k = 0; k < (small ? 5 : 8); k++) {
        const x = -70 + k * 24 + r() * 6;
        far.push({
          x,
          z: side * (44 + r() * 14),
          nx: 6,
          nz: 6,
          floors: 9 + Math.floor(r() * 6),
          style: style++,
        });
      }
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, world.renderer, near, far, sees);
    blocks.position.y = PAVE_Y;
    scene.add(blocks);

    // light-box signs over some shop fronts (plain trades, no names)
    const trades: [string, string][] = [
      ['KAFE', '#ff8fbf'],
      ['ÇİÇEKÇİ', '#8ff0cf'],
      ['KIRTASİYE', '#ffd877'],
      ['BERBER', '#9ec0ff'],
      ['FIRIN', '#ffb877'],
      ['TERZİ', '#d2b0ff'],
      ['OPTİK', '#ffffff'],
    ];
    let ti = 0;
    for (let x = -30; x < 80; x += 10.5) {
      if (x > SHOP.x0 - 3 && x < SHOP.x1 + 3) continue;
      const t = trades[ti++ % trades.length];
      if (!t) continue;
      const sg = sign(t[0], t[1], 2.8, 0.5);
      signs.push(sg);
      sg.position.set(x, PAVE_Y + 2.72, FRONT - 0.4);
      sg.rotation.y = Math.PI;
      scene.add(sg);
    }

    /* ------------------------------------------------------ the pastry shop */
    const shop = new Group();
    const sw = SHOP.x1 - SHOP.x0;
    const sd = FRONT - SHOP.z0;
    const sx = (SHOP.x0 + SHOP.x1) / 2;
    const sz = SHOP.z0 + sd / 2;
    const frameM = new MeshStandardMaterial({ color: 0x24272b, roughness: 0.4, metalness: 0.7 });
    const H = 3.0;
    shop.add(box(sw + 0.2, 0.75, sd + 0.1, frameM, sx, H + 0.37, sz)); // roof and fascia
    shop.add(
      box(
        sw,
        0.06,
        sd,
        new MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.35 }),
        sx,
        0.03,
        sz,
      ),
    );
    const posts: number[] = [];
    for (let x = SHOP.x0; x <= SHOP.x1 + 0.01; x += sw / 6) posts.push(x);
    for (const x of posts) shop.add(box(0.09, H, 0.09, frameM, x, H / 2, SHOP.z0));
    for (const z of [SHOP.z0 + sd / 2, FRONT - 0.05])
      for (const x of [SHOP.x0, SHOP.x1]) shop.add(box(0.09, H, 0.09, frameM, x, H / 2, z));
    shop.add(box(sw, 0.12, 0.1, frameM, sx, 0.06, SHOP.z0)); // sill
    // the warm room: back wall, counter with a lit display case, small tables
    const wallM = new MeshStandardMaterial({
      color: 0xb9a690,
      roughness: 0.8,
      emissive: 0x3a2412,
      emissiveIntensity: 0.2,
    });
    shop.add(box(sw - 0.1, H, 0.1, wallM, sx, H / 2, FRONT - 0.1));
    const counterM = new MeshStandardMaterial({
      color: 0xcfc8bd,
      roughness: 0.25,
      metalness: 0.05,
    });
    shop.add(box(5.2, 1.0, 0.7, counterM, sx + 1.2, 0.5, FRONT - 0.75));
    shop.add(box(5.2, 0.04, 0.72, frameM, sx + 1.2, 1.0, FRONT - 0.75));
    const caseLight = new MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xfff1da,
      emissiveIntensity: 0.9,
    });
    shop.add(box(5.0, 0.02, 0.6, caseLight, sx + 1.2, 1.42, FRONT - 0.78));
    const caseGlass = new MeshStandardMaterial({
      color: 0xdfeeff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0.3,
      depthWrite: false,
    });
    shop.add(box(5.0, 0.42, 0.02, caseGlass, sx + 1.2, 1.22, FRONT - 1.1));
    // café furniture, pendant lamps and the cakes are Poly Haven models (one file)
    const tables: Group[] = [];
    const tableAt = [
      [SHOP.x0 + 1.4, SHOP.z0 + 1.1],
      [SHOP.x0 + 4.0, SHOP.z0 + 1.0],
      [SHOP.x0 + 6.9, SHOP.z0 + 1.1],
    ] as const;
    for (const [tx, tz] of tableAt) {
      const t = new Group();
      t.position.set(tx, 0.06, tz);
      shop.add(t);
      tables.push(t);
    }
    const lampAt = [0, 1, 2, 3].map((i) => SHOP.x0 + 1.6 + i * 2.3);
    void loadModel(`${BASE}/pastane.glb`).then((gltf) => {
      const part = (name: string) => {
        const src = gltf.scene.getObjectByName(name);
        if (!src) return null;
        // centred on its own footprint, standing on y = 0
        const box3 = new Box3().setFromObject(src);
        const c = box3.getCenter(new Vector3());
        return () => {
          const o = src.clone();
          o.position.x -= c.x;
          o.position.z -= c.z;
          o.position.y -= box3.min.y;
          const w = new Group();
          w.add(o);
          return w;
        };
      };
      const table = part('table');
      const chair = part('chair');
      const lamp = part('lamp');
      const cake = part('cake');
      const croissant = part('croissant');
      const shelf = part('shelf');
      for (const t of tables) {
        if (table) t.add(table());
        for (const side of [-1, 1]) {
          const ch = chair?.();
          if (!ch) continue;
          ch.position.set(0.68 * side, 0, 0.05);
          ch.rotation.y = (side * Math.PI) / 2;
          t.add(ch);
        }
      }
      if (lamp)
        for (const x of lampAt) {
          const l = lamp();
          l.position.set(x, H - 1.0, sz);
          shop.add(l);
        }
      // the display case: whole cakes and croissants on the lit shelf
      const rc = rng(8);
      for (let i = 0; i < 8; i++) {
        const make = i % 3 === 2 ? croissant : cake;
        const o = make?.();
        if (!o) continue;
        o.scale.setScalar(i % 3 === 2 ? 2 : 2.1);
        o.rotation.y = rc() * Math.PI * 2;
        o.position.set(sx - 1.0 + i * 0.6, 1.03, FRONT - 0.78 + (rc() - 0.5) * 0.12);
        shop.add(o);
      }
      // shelves on the back wall
      if (shelf)
        for (let k = 0; k < 3; k++) {
          const sh = shelf();
          sh.position.set(sx - 4.0 + k * 1.05, 0.06, FRONT - 0.32);
          sh.rotation.y = Math.PI;
          shop.add(sh);
        }
    });
    shop.position.y = PAVE_Y;
    scene.add(shop);
    // the room light and the sign over the glass
    // one warm room light near the glass: it also spills onto the pavement (glass casts no shadow)
    const shopLight = new PointLight(0xffc98f, 10, 14, 1.6);
    shopLight.position.set(sx, PAVE_Y + 2.6, SHOP.z0 + 0.9);
    scene.add(shopLight);
    const shopSign = sign('PASTANE', '#ffc27a', 5.4, 0.62);
    signs.push(shopSign);
    shopSign.position.set(sx, PAVE_Y + H + 0.37, SHOP.z0 - 0.08);
    shopSign.rotation.y = Math.PI;
    scene.add(shopSign);
    // the glass front: tinted, reflective panes with a faint sheen of the street lights
    const glassM = new MeshStandardMaterial({
      color: 0x7397ad,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.85,
      envMapIntensity: 1.4,
      depthWrite: false,
      side: DoubleSide,
    });
    const sheenM = new MeshBasicMaterial({
      map: sheenTexture(),
      color: 0xb4c8d6,
      transparent: true,
      opacity: 0.5,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const paneW = sw / 6 - 0.09;
    const paneH = H - 0.14;
    const panes = posts.slice(0, -1).map((x0, i) => {
      const x1 = posts[i + 1] ?? x0;
      const p = new Group();
      p.add(new Mesh(new PlaneGeometry(paneW, paneH), glassM));
      const sh = new Mesh(new PlaneGeometry(paneW, paneH), sheenM);
      sh.position.z = -0.01;
      p.add(sh);
      p.position.set((x0 + x1) / 2, PAVE_Y + H / 2 + 0.05, SHOP.z0 + 0.01);
      scene.add(p);
      return p;
    });
    // the side panes face the street lamps: a softer surface, so they catch no hot spot
    const sideM = glassM.clone();
    sideM.roughness = 0.45;
    sideM.metalness = 0.3;
    for (const z of [SHOP.z0 + sd * 0.25, SHOP.z0 + sd * 0.75])
      for (const x of [SHOP.x0, SHOP.x1]) {
        const p = new Mesh(new PlaneGeometry(sd / 2 - 0.1, paneH), sideM);
        p.rotation.y = Math.PI / 2;
        p.position.set(x, PAVE_Y + H / 2 + 0.05, z);
        scene.add(p);
      }
    const broken = panes.map((p) => Math.abs(p.position.x - 31.4) < 1.7);
    // after the hit: jagged pieces still stuck in the broken frames
    const shardM = new MeshStandardMaterial({
      color: 0xd0e6f4,
      emissive: 0x7da2b8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.72,
      roughness: 0.04,
      metalness: 0.7,
      depthWrite: false,
      side: DoubleSide,
    });
    const remnants = panes.map((p, i) => {
      if (!broken[i]) return null;
      const m = new Mesh(jaggedFrame(paneW, paneH, 30 + i), shardM);
      m.position.copy(p.position);
      m.visible = false;
      scene.add(m);
      return m;
    });
    // broken glass on the pavement and inside: bright splinters and a few big pieces
    const crumbs = new MeshStandardMaterial({
      color: 0xe2f2ff,
      emissive: 0x9cc4dc,
      emissiveIntensity: 0.35,
      roughness: 0.05,
      metalness: 0.4,
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
      depthWrite: false,
    });
    const splinter = triangle();
    const shardsOut = new Group();
    shardsOut.add(
      debris(
        14,
        small ? 150 : 300,
        [31.4, PAVE_Y, SHOP.z0 - 0.5],
        [3, 1.8],
        crumbs,
        [0.05, 0.16],
        splinter,
      ),
      debris(
        16,
        small ? 10 : 18,
        [31.2, PAVE_Y, SHOP.z0 - 0.6],
        [2.4, 1.3],
        shardM,
        [0.2, 0.45],
        splinter,
      ),
    );
    shardsOut.children.forEach((c) => (c.visible = true));
    const shardsIn = debris(
      15,
      small ? 70 : 140,
      [31.6, PAVE_Y + 0.06, SHOP.z0 + 1.1],
      [2.4, 1.0],
      crumbs,
      [0.05, 0.16],
      splinter,
    );
    shardsOut.visible = false;
    scene.add(shardsOut, shardsIn);

    /* ------------------------------------------------------ lamps and the light */
    for (const [x, z, ry] of [
      [-36, KERB + 0.6, -Math.PI / 2],
      [-8, KERB + 0.6, -Math.PI / 2],
      [16, KERB + 0.6, -Math.PI / 2],
      [44, KERB + 0.6, -Math.PI / 2],
      [70, KERB + 0.6, -Math.PI / 2],
      [-22, -KERB - 0.6, Math.PI / 2],
      [6, -KERB - 0.6, Math.PI / 2],
      [30, -KERB - 0.6, Math.PI / 2],
      [56, -KERB - 0.6, Math.PI / 2],
    ] as const) {
      const l = streetLamp();
      l.position.set(x, PAVE_Y, z);
      l.rotation.y = ry;
      scene.add(l);
    }
    for (const [x, z] of [
      [16, KERB - 1],
      [44, KERB - 1],
      [-8, KERB - 1],
      [30, -KERB + 1],
      [6, -KERB + 1],
    ] as const) {
      const l = new PointLight(0xffd29a, 60, 28, 1.6);
      l.position.set(x, 7.2, z);
      scene.add(l);
    }
    const signal = trafficLight();
    signal.group.position.set(35.6, PAVE_Y, KERB + 0.5);
    signal.group.rotation.y = Math.PI;
    scene.add(signal.group);
    const signal2 = trafficLight();
    signal2.group.position.set(29.2, PAVE_Y, -KERB - 0.5);
    scene.add(signal2.group);

    /* ------------------------------------------------------ the cars */
    const ego = realCar(BASE, 'wagon', true);
    ego.group.position.set(-70, 0, LANE);
    const other = realCar(BASE, 'hatchback');
    other.group.position.copy(OTHER_AT);
    scene.add(ego.group, other.group);
    // parked along the kerb beyond the ambulance's stop
    for (const [m, x, z, ry] of [
      ['minivan', 49, KERB - 1.15, 0],
      ['suv', 55.5, KERB - 1.15, 0],
    ] as const) {
      const c = realCar(BASE, m);
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
    }
    // traffic in the far lanes keeps passing (lights on, the other way)
    const passing = (['suv', 'minivan'] as const).map((m) => {
      const c = realCar(BASE, m);
      c.group.rotation.y = Math.PI;
      c.group.position.z = -LANE;
      c.lights(true);
      scene.add(c.group);
      return c;
    });

    const hit = new Vector3(OTHER_AT.x - 2.1, 0.7, LANE);
    const sparks = makeSparks(() => hit, small ? 90 : 180);
    const bits = makeSparks(() => hit, small ? 50 : 100, 0xbfe4ff);
    const glassAt = new Vector3(31.4, 1.2, SHOP.z0);
    const burst = makeSparks(() => glassAt, small ? 110 : 220, 0xd6efff);
    scene.add(sparks.points, bits.points, burst.points);
    // bumper plastic and lamp glass left on the road where the cars met
    const plastic = new MeshStandardMaterial({
      color: 0x15171a,
      roughness: 0.55,
      side: DoubleSide,
    });
    const lampGlass = new MeshStandardMaterial({
      color: 0xff5a3a,
      roughness: 0.1,
      transparent: true,
      opacity: 0.7,
      side: DoubleSide,
    });
    const roadBits = [
      debris(21, 12, [hit.x - 0.3, 0.02, LANE], [1.6, 1.2], plastic, [0.06, 0.22]),
      debris(22, 26, [hit.x, 0.02, LANE], [1.4, 1.1], lampGlass, [0.02, 0.06]),
      debris(23, 30, [hit.x - 0.6, 0.02, LANE], [1.5, 1.2], crumbs, [0.02, 0.05]),
    ];
    roadBits.forEach((g) => scene.add(g));

    /* ------------------------------------------------------ the ambulance */
    const amb = realCar(BASE, 'ambulans');
    amb.group.position.set(-90, 0, 1.75);
    scene.add(amb.group);
    const beacons = [
      [1.3, 2.5, 1.2, 0xff2a2a],
      [1.3, 2.5, -1.2, 0x2a6bff],
      [-3.25, 2.45, 1.2, 0xff2a2a],
      [-3.25, 2.45, -1.2, 0x2a6bff],
      [3.3, 0.95, 0.45, 0x2a6bff],
      [3.3, 0.95, -0.45, 0xff2a2a],
    ].map(([x = 0, y = 0, z = 0, c = 0]) => {
      const b = glow(c, 0.75, 2);
      b.position.set(x, y, z);
      amb.group.add(b);
      return { b, red: c === 0xff2a2a };
    });
    const sirenR = new PointLight(0xff2a2a, 0, 30, 1.4);
    const sirenB = new PointLight(0x3a6bff, 0, 30, 1.4);
    scene.add(sirenR, sirenB);
    const rearLight = new PointLight(0xfff1da, 0, 9, 1.6);
    scene.add(rearLight);

    // the other driver gets out and walks to the back of the ambulance
    const driver = realPerson(BASE, 'insan', 0.75);
    driver.group.visible = false;
    scene.add(driver.group);
    const from = new Vector3(29.4, PAVE_Y, 8.1);
    const kerbAt = new Vector3(33.4, PAVE_Y, KERB + 0.25);
    const to = new Vector3(AMB_AT.x - 3.9, 0, AMB_AT.z + 0.2);

    /* ------------------------------------------------------ marks of the policy */
    const marks = [
      { h: halo(3.4), at: 0.9 },
      { h: halo(6.2), at: 1.85 },
      { h: halo(1.6), at: 2.9 },
    ];
    marks.forEach((m) => scene.add(m.h));
    marks[1]?.h.position.set(sx, PAVE_Y, sz - 0.3);
    // your own car: a broken grey ring, no light
    const dashed = new Group();
    const dashM = new MeshStandardMaterial({ color: 0xa3acb5, roughness: 0.9 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const d = box(0.7, 0.03, 0.2, dashM, Math.cos(a) * 3.3, 0.05, Math.sin(a) * 3.3);
      d.rotation.y = -a + Math.PI / 2;
      dashed.add(d);
    }
    dashed.scale.setScalar(0.001);
    scene.add(dashed);

    const rainAt = new Vector3();
    const rain = makeRain(() => rainAt, small ? 700 : 1500);
    scene.add(rain.points);

    let last = 0;
    let crashed = false;
    let smashed = false;
    const fwd = new Vector3();
    return ({ s, t, dt }) => {
      move.apply(camera, s);
      // a jolt at the moment of impact
      const jolt = Math.max(0, 1 - Math.abs(s - 0.95) * 12);
      camera.position.y += Math.sin(t * 60) * 0.04 * jolt;
      camera.getWorldDirection(fwd);
      dome.position.copy(camera.position);
      rainAt.copy(camera.position).addScaledVector(fwd, 14);
      rainAt.y = 0;

      /* signals: red for the boulevard (the crossing is green for walkers) */
      signal.set(0);
      signal2.set(0);

      /* 1: you brake too late and hit the car waiting at the light */
      const k = seg(s, 0.08, 0.95);
      const ex = lerp(-70, EGO_END + 0.35, k) - 0.35 * seg(s, 0.95, 1.15);
      ego.roll(ex - ego.group.position.x);
      ego.group.position.x = ex;
      ego.group.rotation.y = 0.04 * seg(s, 0.95, 1.2);
      ego.lights(true, s < 0.95);
      other.lights(s < 0.95);
      if (s >= 0.95 && last < 0.95 && !crashed) {
        sparks.burst(small ? 80 : 160);
        bits.burst(small ? 40 : 80);
        crashed = true;
      }
      if (s < 0.9) crashed = false;
      roadBits.forEach((g) => (g.visible = s > 0.97));

      /* 2: the other car is pushed onto the pavement, into the shop's glass front */
      const u = easeOut((s - 0.95) / 0.8);
      const ox = lerp(OTHER_AT.x, OTHER_END.x, u);
      const oz = lerp(OTHER_AT.z, OTHER_END.z, u * u);
      other.roll(Math.hypot(ox - other.group.position.x, oz - other.group.position.z));
      other.group.position.set(ox, PAVE_Y * seg(oz, KERB - 0.6, KERB + 0.4), oz);
      other.group.rotation.y = OTHER_YAW * u;
      if (u > 0.93 && !smashed) {
        burst.burst(small ? 100 : 200);
        smashed = true;
      }
      if (u < 0.85) smashed = false;
      const gone = u > 0.93;
      panes.forEach((p, i) => (p.visible = !(gone && broken[i])));
      remnants.forEach((m) => m && (m.visible = gone));
      shardsOut.visible = gone;
      shardsIn.visible = gone;
      // the nearest table is knocked over, its neighbour shoved
      const knock = seg(u, 0.93, 1);
      const t1 = tables[1];
      if (t1) {
        t1.rotation.set(1.45 * knock, 0.6 * knock, 0.25 * knock);
        t1.position.set(
          SHOP.x0 + 4.0 + 0.35 * knock,
          0.06 + 0.3 * knock,
          SHOP.z0 + 1.0 + 1.1 * knock,
        );
      }
      const t2 = tables[2];
      if (t2) {
        t2.rotation.y = -0.5 * knock;
        t2.position.z = SHOP.z0 + 1.1 + 0.5 * knock;
      }
      const hazard = s > 0.98 && Math.sin(t * 9) > 0;
      other.blink(hazard);
      ego.blink(hazard && s < 3.7);

      /* far-lane traffic keeps going until the ambulance comes */
      passing.forEach((c, i) => {
        const slow = s > 2.1 && s < 3.4;
        if (!slow) {
          const x = 100 - ((t * 13 + i * 70) % 200);
          c.roll(Math.abs(x - c.group.position.x) < 5 ? -(x - c.group.position.x) : 0);
          c.group.position.x = x;
        }
      });

      /* 3: the ambulance comes up the inner lane and pulls in beyond the crossing */
      const a = seg(s, 1.7, 2.45);
      const pull = seg(s, 2.15, 2.45);
      amb.group.position.set(lerp(-90, AMB_AT.x, easeOut(a)), 0, lerp(1.75, AMB_AT.z, pull));
      amb.group.rotation.y = -0.28 * Math.sin(pull * Math.PI);
      amb.lights(s > 1.8 && s < 4.7, false);
      const siren = s > 1.8 && s < 4.6;
      const ph = Math.sin(t * 11) > 0;
      beacons.forEach(({ b, red }) => (b.visible = siren && ph === red));
      sirenR.intensity = siren && ph ? (small ? 14 : 24) : 0;
      sirenB.intensity = siren && !ph ? (small ? 18 : 30) : 0;
      sirenR.position.set(amb.group.position.x, 3.4, amb.group.position.z + 1.8);
      sirenB.position.set(amb.group.position.x, 3.4, amb.group.position.z - 1.8);
      rearLight.intensity = s > 2.8 && s < 4.6 ? 5 : 0;
      rearLight.position.set(AMB_AT.x - 3.6, 2.2, AMB_AT.z);

      const walk = seg(s, 2.6, 3.15);
      driver.group.visible = s > 2.55;
      const leg1 = clamp(walk / 0.55);
      const leg2 = clamp((walk - 0.55) / 0.45);
      const p = leg1 < 1 ? from.clone().lerp(kerbAt, leg1) : kerbAt.clone().lerp(to, leg2);
      driver.group.position.copy(p);
      const dir = leg1 < 1 ? kerbAt.clone().sub(from) : to.clone().sub(kerbAt);
      driver.group.rotation.y = Math.atan2(-dir.z, dir.x);
      driver.walk(dt, walk > 0 && walk < 1 ? 0.9 : 0);

      /* 4: your own car loses its colour: not on this policy */
      const g = seg(s, 3.55, 3.85);
      ego.fade(g);
      if (g > 0.5) ego.lights(false);
      dashed.position.set(ego.group.position.x, 0, ego.group.position.z);
      dashed.scale.setScalar(Math.max(0.001, g));
      dashed.rotation.y = t * 0.15;

      /* rings for what the policy pays, and a pulse when it all comes together */
      const pulse = 1 + 0.05 * Math.sin(t * 3) + 0.1 * seg(s, 4.5, 5);
      marks.forEach(({ h, at }, i) => {
        const grow = seg(s, at, at + 0.15);
        if (i === 0) h.position.set(ox, other.group.position.y, oz);
        if (i === 2)
          h.position.set(driver.group.position.x, driver.group.position.y, driver.group.position.z);
        h.scale.setScalar(Math.max(0.001, grow * pulse));
        h.visible = grow > 0.01;
      });

      rain.rate = (1 - 0.6 * seg(s, 4.35, 4.9)) * (small ? 600 : 1300);
      sparks.update(dt);
      bits.update(dt);
      burst.update(dt);
      rain.update(dt);
      last = s;
    };
  });
};

export default init;
