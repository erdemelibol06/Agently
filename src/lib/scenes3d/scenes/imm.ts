/**
 * İMM, one take along a highway at dawn. Two giant glass gauges stand by the road: "maddi" and
 * "bedeni". A chain collision fills the first one like water; when the level passes the coral
 * line (the trafik limit) the part above turns coral (left to you) → then İMM fills it in its
 * own blue → the bus passengers fill the second gauge, again topped up by İMM.
 * Stations: 0 opening, 1 chain collision, 2 limit reached, 3 İMM above, 4 bodily, 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  PCFShadowMap,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  type PerspectiveCamera,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  BoxGeometry,
  bump,
  clamp,
  Color,
  ConeGeometry,
  CylinderGeometry,
  glowMat,
  Group,
  Journey,
  lerp,
  makeCar,
  makeFigure,
  makeSparks,
  makeTree,
  mat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  profile,
  rng,
  seg,
  SphereGeometry,
  Vector3,
  Water,
} from '../kit';
import { cinema } from '../run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  subj: P3;
  side?: number;
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away and higher up, above the caption at the bottom.
 */
function framed(shots: Shot[], amount = 0.27) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number) =>
    new Journey(
      shots.map((sh) => {
        const q = new Vector3(...sh.subj);
        const p = new Vector3(...sh.pos).sub(q).multiplyScalar(pull).add(q);
        const d = q.clone().sub(p);
        const right = d.clone().normalize().cross(up).normalize();
        const look = q
          .clone()
          .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
          .addScaledVector(up, -d.length() * lift);
        return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
      }),
    );
  const wide = make(amount, 1, 0);
  const tall = make(0, 1.18, 0.12);
  return (camera: PerspectiveCamera, s: number) => {
    (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
  };
}

function gradientTexture(stops: [number, string][], w = 4, h = 256): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createLinearGradient(0, 0, 0, h);
    stops.forEach(([o, col]) => {
      gr.addColorStop(o, col);
    });
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A floating word in the landscape; redrawn once the design font has loaded. */
function label(text: string, color: string, height: number, bg = 'rgba(255,250,246,0.92)') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const draw = () => {
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 512, 128);
    g.font = '800 56px Anybody, system-ui, sans-serif';
    const w = Math.min(500, g.measureText(text).width + 56);
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect((512 - w) / 2, 24, w, 80, 40);
    g.fill();
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 67);
    tex.needsUpdate = true;
  };
  draw();
  void document.fonts.load('800 56px Anybody').then(draw, () => undefined);
  const sp = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(height * 4, height, 1);
  return sp;
}

/** A coach about 12 long, facing +x. */
function makeBus() {
  const g = new Group();
  const cream = mat(0xf3efe4, 0.5, 0.1);
  const dark = mat(0x1d2433, 0.15, 0.6);
  g.add(box(12, 2.7, 2.5, cream, 0, 1.85, 0));
  g.add(box(11.0, 0.95, 2.54, dark, -0.4, 2.45, 0));
  g.add(box(0.12, 1.5, 2.2, dark, 6.02, 2.3, 0));
  g.add(box(12.04, 0.28, 2.54, mat(0x1f8a8a, 0.5), 0, 1.25, 0));
  const wg = new CylinderGeometry(0.55, 0.55, 0.4, 14);
  wg.rotateX(Math.PI / 2);
  const tyre = mat(0x16181c, 0.9);
  for (const x of [-4.2, 4.1])
    for (const z of [1.1, -1.1]) {
      const w = new Mesh(wg, tyre);
      w.position.set(x, 0.55, z);
      g.add(w);
    }
  const lamp = glowMat(0xfff3d6, 2);
  g.add(box(0.06, 0.2, 0.4, lamp, 6.05, 0.95, 0.85), box(0.06, 0.2, 0.4, lamp, 6.05, 0.95, -0.85));
  return g;
}

/** A low, wide sports car, about 4.7 long, facing +x. */
function makeSports(color: number) {
  const g = new Group();
  const paint = mat(color, 0.25, 0.55);
  g.add(
    profile(
      [
        [-2.35, 0.3],
        [2.4, 0.3],
        [2.45, 0.58],
        [1.2, 0.82],
        [-2.2, 0.88],
        [-2.4, 0.62],
      ],
      1.95,
      paint,
      0.08,
    ),
  );
  g.add(
    profile(
      [
        [-1.3, 0.82],
        [0.7, 0.82],
        [-0.05, 1.22],
        [-1.0, 1.24],
      ],
      1.6,
      mat(0x151a24, 0.1, 0.7),
      0.05,
    ),
  );
  const wg = new CylinderGeometry(0.36, 0.36, 0.3, 14);
  wg.rotateX(Math.PI / 2);
  for (const x of [1.55, -1.5])
    for (const z of [0.9, -0.9]) {
      const w = new Mesh(wg, mat(0x16181c, 0.9));
      w.position.set(x, 0.36, z);
      w.add(box(0.3, 0.3, 0.31, mat(0xc9ced6, 0.2, 0.9)));
      g.add(w);
    }
  g.add(box(0.05, 0.08, 1.4, glowMat(0xff2a2a, 1.6), -2.42, 0.68, 0));
  return g;
}

interface Gauge {
  group: Group;
  low: Mesh;
  high: Mesh;
  highMat: MeshStandardMaterial;
  water: Water;
  waterMat: MeshStandardMaterial;
  band: Group;
  set: (level: number, t: number, over: Color) => void;
}

const W = 4.4;
const H = 20;
const LIMIT = 9;
const SLATE = new Color(0x7f93ad);
const CORAL = new Color(0xe0574a);
const INDIGO = new Color(0x3242d8);

/** A glass column: below the coral line the trafik limit, above it what is left over. */
function makeGauge(name: string): Gauge {
  const group = new Group();
  const glass = new Mesh(
    new BoxGeometry(W, H, W),
    new MeshStandardMaterial({
      color: 0xeaf1ff,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  glass.position.y = H / 2 + 0.6;
  const edges = new LineSegments(
    new EdgesGeometry(new BoxGeometry(W, H, W)),
    new LineBasicMaterial({ color: 0x3b3656, transparent: true, opacity: 0.55 }),
  );
  edges.position.copy(glass.position);
  group.add(box(W + 1.2, 0.6, W + 1.2, mat(0xe8ddd0, 0.8), 0, 0.3, 0), glass, edges);
  const fill = (c: Color) =>
    new MeshStandardMaterial({
      color: c,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
      emissive: c,
      emissiveIntensity: 0.18,
    });
  const lowMat = fill(SLATE);
  const highMat = fill(CORAL);
  const unit = new BoxGeometry(W - 0.2, 1, W - 0.2);
  unit.translate(0, 0.5, 0);
  const low = new Mesh(unit, lowMat);
  const high = new Mesh(unit, highMat);
  low.position.y = 0.6;
  high.position.y = 0.6 + LIMIT;
  group.add(low, high);
  const water = new Water(W - 0.2, W - 0.2, 0x7f93ad, 0.95);
  const waterMat = water.mesh.material as MeshStandardMaterial;
  group.add(water.mesh);
  // the coral line: a glowing frame around the glass at the limit
  const band = new Group();
  const coral = glowMat(0xff5a48, 1.6);
  for (const [w, d, x, z] of [
    [W + 0.3, 0.16, 0, W / 2 + 0.07],
    [W + 0.3, 0.16, 0, -W / 2 - 0.07],
    [0.16, W + 0.3, W / 2 + 0.07, 0],
    [0.16, W + 0.3, -W / 2 - 0.07, 0],
  ] as const)
    band.add(box(w, 0.22, d, coral, x, 0, z));
  band.position.y = 0.6 + LIMIT;
  group.add(band);
  const tag = label(name, '#19152e', 1.3);
  tag.position.set(0, 1.9, W / 2 + 1.2);
  group.add(tag);
  return {
    group,
    low,
    high,
    highMat,
    water,
    waterMat,
    band,
    set(level, t, over) {
      const l = Math.max(0.001, Math.min(level, LIMIT));
      const h = Math.max(0, level - LIMIT);
      low.scale.y = l;
      low.visible = level > 0.02;
      high.scale.y = Math.max(0.001, h);
      high.visible = h > 0.02;
      highMat.color.copy(over);
      highMat.emissive.copy(over);
      waterMat.color.copy(h > 0.02 ? over : SLATE);
      water.update(t, 0.6 + level + 0.02, 0.06);
      water.mesh.visible = level > 0.05;
    },
  };
}

const init: SceneInit = (env) =>
  cinema(env, { bg: 0xf1d6c2, fog: [90, 330], exposure: 1.0, fov: 40 }, (world) => {
    const { scene, camera, small, renderer } = world;
    const { key, hemi } = addLights(scene, 0xcfd9ff, 0xb79a7c, 0xffc89a, 0.95);
    hemi.intensity = 1.05;
    key.intensity = 2.6;
    key.position.set(70, 26, -55);
    if (!small) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      const sc = key.shadow.camera;
      sc.left = -55;
      sc.right = 55;
      sc.top = 45;
      sc.bottom = -45;
      sc.near = 1;
      sc.far = 220;
      key.shadow.bias = -0.0008;
    }

    // dawn sky: soft blue overhead, peach at the horizon, and a low sun
    const sky = new Mesh(
      new SphereGeometry(300, 24, 12),
      new MeshBasicMaterial({
        map: gradientTexture([
          [0, '#7d96cf'],
          [0.3, '#c7b8d8'],
          [0.46, '#f5c7a6'],
          [0.5, '#f1d6c2'],
          [1, '#f1d6c2'],
        ]),
        side: BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    const sun = new Mesh(
      new SphereGeometry(9, 24, 12),
      new MeshBasicMaterial({ color: 0xfff0d2, fog: false }),
    );
    // a radial glow around the sun
    const halo = document.createElement('canvas');
    halo.width = halo.height = 128;
    const hg = halo.getContext('2d');
    if (hg) {
      const rg = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
      rg.addColorStop(0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.25, 'rgba(255,255,255,0.35)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      hg.fillStyle = rg;
      hg.fillRect(0, 0, 128, 128);
    }
    const glow = new Sprite(
      new SpriteMaterial({
        map: new CanvasTexture(halo),
        color: 0xffd8a8,
        transparent: true,
        opacity: 0.6,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    glow.scale.set(120, 120, 1);
    sky.add(sun, glow);
    const sunDir = new Vector3(70, 14, -55).normalize();
    sun.position.copy(sunDir).multiplyScalar(260);
    glow.position.copy(sunDir).multiplyScalar(250);
    scene.add(sky);

    /* ---------------------------------------------------- landscape */
    const land = new PlaneGeometry(520, 520, 64, 64);
    land.rotateX(-Math.PI / 2);
    const lp = land.getAttribute('position');
    const r = rng(17);
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i);
      const z = lp.getZ(i);
      const far = clamp((Math.abs(z) - 22) / 60);
      lp.setY(i, far * (Math.sin(x * 0.03) * 6 + Math.cos(z * 0.05 + x * 0.01) * 5 + 4) - 0.05);
    }
    land.computeVertexNormals();
    const ground = new Mesh(land, mat(0x98a074, 1));
    ground.receiveShadow = true;
    scene.add(ground);
    for (let i = 0; i < 16; i++) {
      const m = new Mesh(
        new ConeGeometry(30 + r() * 30, 30 + r() * 30, 5),
        mat(i % 2 ? 0x9c8fb4 : 0xa99bbd, 1),
      );
      m.position.set(-180 + i * 26 + r() * 10, 10, -150 - r() * 60);
      scene.add(m);
    }

    const asphalt = mat(0x45444c, 0.9);
    const road = new Mesh(new PlaneGeometry(500, 15), asphalt);
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.02;
    road.receiveShadow = true;
    scene.add(road);
    const white = mat(0xf4f1ea, 0.6);
    for (let x = -240; x < 240; x += 7) {
      scene.add(box(3.2, 0.02, 0.15, white, x, 0.04, 3.5));
      scene.add(box(3.2, 0.02, 0.15, white, x, 0.04, -3.5));
    }
    scene.add(
      box(480, 0.02, 0.18, white, 0, 0.04, 7.1),
      box(480, 0.02, 0.18, white, 0, 0.04, -7.1),
    );
    // median barrier and guardrails
    scene.add(box(480, 0.8, 0.5, mat(0xd9d2c6, 0.9), 0, 0.4, 0));
    const rail = mat(0xb4b9c1, 0.35, 0.7);
    scene.add(box(480, 0.3, 0.08, rail, 0, 0.75, 7.8), box(480, 0.3, 0.08, rail, 0, 0.75, -7.8));
    for (let x = -200; x < 200; x += 4) {
      scene.add(box(0.1, 0.75, 0.1, rail, x, 0.37, 7.8), box(0.1, 0.75, 0.1, rail, x, 0.37, -7.8));
    }
    for (let i = 0; i < (small ? 40 : 80); i++) {
      const tr = makeTree(1.4 + r() * 1.4, i % 3 ? 0x6f7d4c : 0x8a8a52);
      const side = r() < 0.5 ? -1 : 1;
      tr.position.set(-150 + r() * 300, 0, side * (12 + r() * 50));
      if (Math.abs(tr.position.x - 3) < 12 && side < 0 && tr.position.z > -24) continue;
      scene.add(tr);
    }

    /* ---------------------------------------------------- the gauges */
    const maddi = makeGauge('MADDİ');
    maddi.group.position.set(-2, 0, -17);
    const bedeni = makeGauge('BEDENİ');
    bedeni.group.position.set(8, 0, -17);
    scene.add(maddi.group, bedeni.group);
    const limitTag = label('TRAFİK LİMİTİ', '#c23a2e', 1.5);
    limitTag.position.set(-8.6, LIMIT + 0.6, -15);
    const immTag = label('İMM', '#ffffff', 1.6, 'rgba(50,66,216,0.95)');
    immTag.position.set(-7.4, LIMIT + 8.1, -15);
    const leftTag = label('SANA KALAN', '#ffffff', 1.5, 'rgba(208,72,60,0.95)');
    leftTag.position.set(-8.6, LIMIT + 3.6, -15);
    scene.add(limitTag, immTag, leftTag);
    // İMM's own limit: a blue frame high up on both gauges
    const immCaps = [maddi, bedeni].map((gg) => {
      const cap = new Group();
      const m = glowMat(0x4b5cff, 1.4);
      for (const [w, d, x, z] of [
        [W + 0.3, 0.16, 0, W / 2 + 0.07],
        [W + 0.3, 0.16, 0, -W / 2 - 0.07],
        [0.16, W + 0.3, W / 2 + 0.07, 0],
        [0.16, W + 0.3, -W / 2 - 0.07, 0],
      ] as const)
        cap.add(box(w, 0.22, d, m, x, 0, z));
      cap.position.y = 0.6 + LIMIT + 7.5;
      cap.scale.setScalar(0.001);
      gg.group.add(cap);
      return cap;
    });

    /* ---------------------------------------------------- the queue */
    const bus = makeBus();
    bus.position.set(22, 0, 3.5);
    const sports = makeSports(0x9b1b30);
    sports.position.set(11.5, 0, 3.5);
    const sedan = makeCar(0x4f6a7a, 'sedan');
    sedan.group.position.set(5, 0, 3.5);
    const ego = makeCar(0xf2b33d, 'hatch');
    ego.group.position.set(-70, 0, 3.5);
    scene.add(bus, sports, sedan.group, ego.group);
    // passengers wait by the guardrail
    const people = [0x3b4a6b, 0x8d5a4a, 0x4e7a6a, 0x6b4f7a, 0x7a6a4e].map((c, i) => {
      const f = makeFigure(c, [0xd9a57f, 0xa8775a, 0xe2b896][i % 3]);
      f.group.position.set(17 + i * 1.6, 0, 8.6 + (i % 2) * 0.6);
      f.group.rotation.y = Math.PI / 2 + (i % 2 ? 0.4 : -0.3);
      f.group.visible = false;
      scene.add(f.group);
      return f;
    });
    const triangle = new Mesh(new TorusGeometry(0.42, 0.06, 4, 3), glowMat(0xff3b2a, 1.4));
    triangle.position.set(-8, 0.42, 3.5);
    triangle.rotation.set(0, Math.PI / 2, Math.PI / 2);
    scene.add(triangle);

    const hits = [
      new Vector3(2.9, 0.8, 3.5),
      new Vector3(9.2, 0.7, 3.5),
      new Vector3(15.8, 0.7, 3.5),
    ];
    const sparks = hits.map((h) => {
      const sp = makeSparks(() => h, small ? 70 : 140);
      scene.add(sp.points);
      return sp;
    });
    const fired = [false, false, false];

    if (!small)
      scene.traverse((o) => {
        if (
          o instanceof Mesh &&
          o !== ground &&
          o !== road &&
          !(o.geometry instanceof PlaneGeometry)
        ) {
          const m = o.material as MeshStandardMaterial;
          if (!m.transparent && o.parent !== sky) o.castShadow = true;
          o.receiveShadow = !m.transparent;
        }
      });

    const move = framed([
      { at: 0, pos: [-52, 15, 34], subj: [4, 5, -6] },
      { at: 0.5, pos: [-28, 4, 15], subj: [-6, 1, 3.5] },
      { at: 1, pos: [-4, 3, 13.5], subj: [8, 1, 3.5], side: 1 },
      { at: 1.5, pos: [8, 6, 18], subj: [8, 5, -6] },
      { at: 2, pos: [26, 6, 17], subj: [6, 7, -10], side: -1 },
      { at: 2.5, pos: [14, 12, 10], subj: [-2, 11, -17] },
      { at: 3, pos: [15, 14, 9], subj: [-3, 12.5, -17], side: 1 },
      { at: 3.5, pos: [22, 10, 6], subj: [8, 9, -17] },
      { at: 4, pos: [32, 10, 28], subj: [12, 5, -4], side: -1 },
      { at: 4.5, pos: [-8, 22, 34], subj: [4, 6, -8] },
      { at: 5, pos: [-36, 30, 48], subj: [4, 8, -10] },
    ]);

    const over = new Color();
    let last = 0;
    return ({ s, t, dt }) => {
      move(camera, s);
      sky.position.copy(camera.position);

      /* 1: you hit the sedan, the sedan hits the sports car, the sports car hits the bus */
      const e = seg(s, 0.05, 0.9);
      const ex = lerp(-70, 0.8, e) - 0.4 * seg(s, 0.9, 1.05);
      ego.roll(ex - ego.group.position.x);
      ego.group.position.x = ex;
      const p1 = seg(s, 0.9, 1.05);
      sedan.group.position.x = lerp(5, 7, p1);
      sedan.group.rotation.y = 0.06 * p1;
      const p2 = seg(s, 1.05, 1.2);
      sports.position.x = lerp(11.5, 13.3, p2);
      sports.rotation.y = -0.1 * p2;
      const p3 = seg(s, 1.2, 1.35);
      bus.position.x = 22 + 0.3 * p3;
      bus.rotation.y = 0.03 * p3;
      [0.9, 1.05, 1.2].forEach((at, i) => {
        if (s >= at && last < at && !fired[i]) {
          sparks[i]?.burst(small ? 60 : 120);
          fired[i] = true;
        }
        if (s < at - 0.05) fired[i] = false;
      });
      const hazard = s > 0.95 && Math.sin(t * 8) > 0;
      ego.blink(hazard);
      sedan.blink(hazard);
      triangle.visible = s > 1.4;

      /* the maddi gauge: each hit adds, then the expensive repairs push it past the limit */
      const m1 = 3 * seg(s, 0.9, 1.0) + 2.5 * seg(s, 1.05, 1.15) + 1.8 * seg(s, 1.2, 1.32);
      const m2 = 6.2 * seg(s, 1.5, 2.0);
      const toImm = seg(s, 2.5, 2.9);
      over.copy(CORAL).lerp(INDIGO, toImm);
      maddi.set(m1 + m2, t, over);
      leftTag.visible = s > 1.75 && s < 2.75;
      leftTag.material.opacity = bump(s, 1.75, 1.9, 2.55, 2.75);
      immTag.visible = s > 2.6;
      immTag.material.opacity = seg(s, 2.6, 2.85);
      limitTag.material.opacity = 0.35 + 0.65 * seg(s, 1.4, 1.6);
      // the coral line flashes when the level reaches it
      const flash = s > 1.62 && s < 2.4 && Math.sin(t * 10) > 0 ? 1.12 : 1;
      maddi.band.scale.set(flash, 1, flash);
      immCaps.forEach((c, i) => {
        c.scale.setScalar(Math.max(0.001, seg(s, i ? 3.5 : 2.55, i ? 3.75 : 2.85)));
      });

      /* 4: the bus passengers step out; the bedeni gauge fills, İMM tops it up */
      people.forEach((f, i) => {
        f.group.visible = s > 3.2;
        f.walk(s > 3.2 && s < 3.6 ? t * 6 + i : 0, 0.4);
      });
      bedeni.set(LIMIT * seg(s, 3.35, 3.7) + 3.6 * seg(s, 3.7, 4.05), t, INDIGO);

      sparks.forEach((sp) => {
        sp.update(dt);
      });
      last = s;
    };
  });

export default init;
