/**
 * Trafik, one take down a rainy boulevard at night: your car brakes too late and hits the car
 * waiting at the red light → that car is pushed onto the pavement into a shop window → an
 * ambulance arrives for the other driver → the camera comes back to your own car, which turns
 * grey: it is not on this policy. Whatever the policy pays for gets a hi-vis ring of light.
 * Stations: 0 opening, 1 other car, 2 shop window, 3 injured person, 4 your own car, 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  RingGeometry,
  SRGBColorSpace,
  type Material,
  type PerspectiveCamera,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  clamp,
  CylinderGeometry,
  DoubleSide,
  glowMat,
  Group,
  Journey,
  lerp,
  makeCar,
  makeFigure,
  makeRain,
  makeSparks,
  makeTower,
  mat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  rng,
  seg,
  SphereGeometry,
  Vector3,
} from '../kit';
import { cinema } from '../run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  /** What the shot is about. */
  subj: P3;
  /** Screen side for the subject on wide screens (+1 right, -1 left), away from the caption. */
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
  const tall = make(0, 1.15, 0.12);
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

/** A painted sign: text on a coloured board, lit from inside. */
function sign(text: string, color: string, w: number): Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#05080c';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = color;
    g.font = '700 38px Oswald, "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 34);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const m = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: t,
    emissiveIntensity: 1.6,
  });
  return new Mesh(new PlaneGeometry(w, w / 4), m);
}

const HIVIS = 0xc6f03a;

/** The mark of "this policy pays": a ring of light on the ground with a soft column. */
function halo(radius: number, color: number) {
  const g = new Group();
  const ring = new Mesh(
    new RingGeometry(radius * 0.9, radius, 64),
    new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const column = new Mesh(
    new CylinderGeometry(radius, radius, 3.2, 64, 1, true),
    new MeshBasicMaterial({
      color,
      alphaMap: gradientTexture([
        [0, '#000'],
        [1, '#fff'],
      ]),
      transparent: true,
      opacity: 0.28,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  column.position.y = 1.6;
  g.add(ring, column);
  g.scale.setScalar(0.001);
  return { group: g, ring, column };
}

/** Light smeared on the wet road under a lamp or a sign. */
function streak(color: number, x: number, z: number, len: number, w = 1.1): Mesh {
  const m = new Mesh(
    new PlaneGeometry(w, len),
    new MeshBasicMaterial({
      color,
      alphaMap: gradientTexture([
        [0, '#fff'],
        [1, '#000'],
      ]),
      transparent: true,
      opacity: 0.38,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.035, z - len / 2);
  return m;
}

const easeOut = (v: number) => 1 - (1 - clamp(v)) * (1 - clamp(v));

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x0a141c, fog: [22, 120], exposure: 1.2 }, ({ scene, camera, small }) => {
    addLights(scene, 0x5d7a92, 0x06090c, 0xa9c4ff, 0.55);

    // night sky: deep blue over a sodium-orange city glow at the horizon
    const sky = new Mesh(
      new SphereGeometry(300, 24, 12),
      new MeshBasicMaterial({
        map: gradientTexture([
          [0, '#03060b'],
          [0.4, '#0a1622'],
          [0.5, '#0a141c'],
          [1, '#0a141c'],
        ]),
        side: BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    scene.add(sky);

    /* ---------------------------------------------------- the boulevard */
    const ground = new Mesh(new PlaneGeometry(420, 420), mat(0x0b1015, 1));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    // wet asphalt: dark and glossy, so every lamp leaves a highlight
    const wet = new MeshStandardMaterial({ color: 0x141a20, roughness: 0.2, metalness: 0.55 });
    const road = new Mesh(new PlaneGeometry(400, 14), wet);
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    scene.add(road);
    const paint = mat(0xd8dccf, 0.5);
    for (let x = -150; x < 150; x += 6) {
      scene.add(box(2.8, 0.02, 0.14, paint, x, 0.025, 0));
      scene.add(box(2.8, 0.02, 0.12, paint, x + 3, 0.025, 3.5));
      scene.add(box(2.8, 0.02, 0.12, paint, x + 3, 0.025, -3.5));
    }
    scene.add(
      box(300, 0.02, 0.14, paint, 0, 0.025, 6.7),
      box(300, 0.02, 0.14, paint, 0, 0.025, -6.7),
    );
    for (let i = -5; i <= 5; i++) scene.add(box(2.6, 0.02, 0.6, paint, 28, 0.026, i * 1.2));
    const kerbM = mat(0x2a3138, 0.85);
    const paveM = new MeshStandardMaterial({ color: 0x1d242b, roughness: 0.35, metalness: 0.3 });
    scene.add(
      box(300, 0.15, 4.6, paveM, 0, 0.075, 9.3),
      box(300, 0.15, 4.6, paveM, 0, 0.075, -9.3),
    );
    scene.add(
      box(300, 0.18, 0.25, kerbM, 0, 0.09, 7.05),
      box(300, 0.18, 0.25, kerbM, 0, 0.09, -7.05),
    );

    /* shops along the pavement, with the one whose window breaks at x = 20 */
    const r = rng(29);
    const neon: [string, string, number][] = [
      ['KAFE', '#ff6fb1', 0xff6fb1],
      ['ÇİÇEKÇİ', '#7cf0c8', 0x7cf0c8],
      ['KIRTASİYE', '#ffd26a', 0xffd26a],
      ['BERBER', '#8fb4ff', 0x8fb4ff],
      ['FIRIN', '#ffb36a', 0xffb36a],
      ['TERZİ', '#c9a0ff', 0xc9a0ff],
    ];
    for (let i = 0; i < 12; i++) {
      const x = -36 + i * 8.5;
      const tower = makeTower(8, 10 + r() * 16, 8, 0x151b24, i % 2 ? '#ffd9a0' : '#cfe0ff', 40 + i);
      tower.position.set(x, tower.position.y, 16);
      scene.add(tower);
      if (Math.abs(x - 19) < 1) continue;
      const n = neon[i % neon.length] ?? neon[0];
      if (!n) continue;
      scene.add(box(7, 2.8, 0.05, glowMat(i % 3 ? 0x3a2a1a : 0x1a2a3a, 0.6), x, 1.65, 11.95));
      const sg = sign(n[0], n[1], 5);
      sg.position.set(x, 3.75, 11.9);
      sg.rotation.y = Math.PI;
      scene.add(sg);
      scene.add(streak(n[2], x, 11.5, 12, 3));
    }
    // the far side of the boulevard
    for (let i = 0; i < (small ? 12 : 20); i++) {
      const x = -60 + i * 9 + r() * 3;
      const t = makeTower(7, 5 + r() * 9, 8, 0x121820, '#ffcf8f', 80 + i);
      t.position.set(x, t.position.y, -17 - r() * 4);
      scene.add(t);
    }
    // the skyline far away
    for (let i = 0; i < (small ? 10 : 18); i++) {
      const t = makeTower(10, 30 + r() * 40, 10, 0x0f141b, '#ffd59a', 120 + i);
      t.position.set(-80 + i * 14, t.position.y, (i % 2 ? -1 : 1) * (60 + r() * 20));
      scene.add(t);
    }

    /* the hero shop: glass front, a lit display, a warm interior */
    const shopX = 20;
    scene.add(box(7.6, 3.2, 0.06, glowMat(0xffc58a, 0.9), shopX, 1.75, 11.98));
    const cakes = new Group();
    for (let i = 0; i < 5; i++) {
      const c = new Mesh(
        new CylinderGeometry(0.32, 0.32, 0.36, 14),
        mat([0xf5d1e0, 0xfff1d6, 0xc98a5a][i % 3] ?? 0xffffff, 0.6),
      );
      c.position.set(shopX - 2.6 + i * 1.3, 1.25, 11.72);
      cakes.add(c);
    }
    cakes.add(box(7, 0.12, 0.5, mat(0xe9e0d4, 0.5), shopX, 1.0, 11.72));
    scene.add(cakes);
    const glass = new Mesh(
      new PlaneGeometry(7.4, 3),
      new MeshStandardMaterial({
        color: 0xa9d6ff,
        transparent: true,
        opacity: 0.22,
        roughness: 0.05,
        metalness: 0.6,
      }),
    );
    glass.position.set(shopX, 1.7, 11.45);
    glass.rotation.y = Math.PI;
    scene.add(glass);
    const shopSign = sign('PASTANE', '#ffb36a', 5.5);
    shopSign.position.set(shopX, 3.85, 11.9);
    shopSign.rotation.y = Math.PI;
    scene.add(shopSign, streak(0xffb36a, shopX, 11.4, 13, 3.4));
    const shopLight = new PointLight(0xffc48a, 26, 14, 1.6);
    shopLight.position.set(shopX, 2.6, 10.2);
    scene.add(shopLight);

    /* street lamps and the traffic light */
    const poleM = mat(0x2a323b, 0.5, 0.5);
    const lampM = glowMat(0xffe2b0, 3.2);
    for (const [x, z] of [
      [-30, 7.6],
      [-6, 7.6],
      [6, -7.6],
      [38, 7.6],
      [30, -7.6],
      [-20, -7.6],
    ] as const) {
      const pole = new Mesh(new CylinderGeometry(0.07, 0.1, 6, 6), poleM);
      pole.position.set(x, 3, z);
      const arm = box(0.08, 0.08, 1.6, poleM, x, 6, z - Math.sign(z) * 0.8);
      const head = box(0.5, 0.12, 0.3, lampM, x, 5.92, z - Math.sign(z) * 1.6);
      scene.add(pole, arm, head, streak(0xffd9a0, x, z - Math.sign(z) * 1.6 + 4, 8, 1.4));
    }
    for (const [x, z] of [
      [-6, 6],
      [6, -6],
      [38, 6],
    ] as const) {
      const l = new PointLight(0xffd29a, 34, 22, 1.5);
      l.position.set(x, 5.6, z);
      scene.add(l);
    }
    const tl = new Group();
    tl.add(new Mesh(new CylinderGeometry(0.08, 0.1, 4.4, 6), poleM));
    tl.children[0]?.position.set(0, 2.2, 0);
    tl.add(box(0.4, 1.3, 0.45, mat(0x111418, 0.6), 0, 4.2, 0));
    [0xff3b30, 0xffb020, 0x34d27a].forEach((c, i) => {
      const l = new Mesh(
        new SphereGeometry(0.13, 10, 8),
        i === 0 ? glowMat(c, 3.4) : mat(0x23282e),
      );
      l.position.set(-0.24, 4.6 - i * 0.38, 0);
      tl.add(l);
    });
    tl.position.set(24, 0, 7.6);
    scene.add(tl, streak(0xff3b30, 24, 8.5, 9, 0.8));

    /* ------------------------------------------------------- the cars */
    const EGO = 0xe9edf1;
    const ego = makeCar(EGO, 'sedan');
    ego.group.position.set(-62, 0, 3.5);
    const other = makeCar(0x2c6fe0, 'hatch');
    other.group.position.set(14, 0, 3.5);
    scene.add(ego.group, other.group);
    const egoPaint = mat(EGO, 0.35, 0.35);
    const grey = mat(0x4b5158, 0.85);
    const egoParts = ego.body.children.filter(
      (c): c is Mesh => c instanceof Mesh && c.material === egoPaint,
    );

    const hit = new Vector3(12, 0.8, 3.5);
    const sparks = makeSparks(() => hit, small ? 100 : 200);
    const shards = makeSparks(() => hit, small ? 50 : 90, 0xbfe4ff);
    const glassAt = new Vector3(shopX, 1.4, 11.3);
    const vitrine = makeSparks(() => glassAt, small ? 90 : 180, 0xd6efff);
    scene.add(sparks.points, shards.points, vitrine.points);

    // traffic in the far lanes keeps passing
    const passing = [0xb33a3a, 0x9aa4ad, 0x3d4652].map((c, i) => {
      const car = makeCar(c, i === 1 ? 'suv' : 'sedan');
      car.group.rotation.y = Math.PI;
      car.group.position.z = -3.5;
      scene.add(car.group);
      return car;
    });

    /* --------------------------------------------- the ambulance */
    const amb = makeCar(0xf2f2ee, 'van');
    amb.body.add(box(4.85, 0.26, 2.0, mat(0xd8262e, 0.5), 0, 1.05, 0));
    amb.body.add(box(4.85, 0.1, 2.0, mat(0x1d6fe0, 0.5), 0, 1.3, 0));
    const red = glowMat(0xff2a2a, 3);
    const blue = glowMat(0x2a6bff, 3);
    const barR = box(0.32, 0.18, 0.7, red, 0.7, 2.47, 0.45);
    const barB = box(0.32, 0.18, 0.7, blue, 0.7, 2.47, -0.45);
    amb.body.add(barR, barB);
    scene.add(amb.group);
    const sirenR = new PointLight(0xff2a2a, 0, 34, 1.3);
    const sirenB = new PointLight(0x3a6bff, 0, 34, 1.3);
    scene.add(sirenR, sirenB);

    // the other driver, sitting at the open back of the ambulance, and a paramedic
    const ambAt = new Vector3(30, 0, 4.4);
    const patient = makeFigure(0x5d6b8a, 0xc99a78);
    patient.group.children[2]?.rotation.set(0, 0, Math.PI / 2);
    patient.group.children[3]?.rotation.set(0, 0, Math.PI / 2);
    patient.group.children[4]?.rotation.set(0, 0, 0.5);
    patient.group.children[5]?.rotation.set(0, 0, 0.5);
    const blanket = new Mesh(new CylinderGeometry(0.34, 0.42, 0.75, 10), mat(0xd6b25a, 0.25, 0.9));
    blanket.position.y = 1.18;
    patient.group.add(blanket);
    patient.group.position.set(ambAt.x + 3.0, -0.12, ambAt.z + 0.3);
    const medic = makeFigure(0x2e7f62, 0xb58463);
    medic.group.add(box(0.5, 0.08, 0.56, mat(HIVIS, 0.4), 0, 1.25, 0));
    medic.group.position.set(ambAt.x + 3.9, 0, ambAt.z - 0.9);
    medic.group.rotation.y = 2.2;
    medic.group.children[4]?.rotation.set(0, 0, -1.1);
    const step = box(0.8, 0.12, 1.6, mat(0x9aa2aa, 0.4, 0.6), ambAt.x + 2.65, 0.55, ambAt.z);
    scene.add(patient.group, medic.group, step);

    /* ------------------------------------------- marks of the policy */
    const marks = [
      { h: halo(3.1, HIVIS), at: 0.9 },
      { h: halo(4.6, HIVIS), at: 1.85 },
      { h: halo(2.0, HIVIS), at: 2.9 },
    ];
    marks.forEach((m) => scene.add(m.h.group));
    marks[1]?.h.group.position.set(shopX, 0.15, 10.2);
    marks[2]?.h.group.position.set(ambAt.x + 3.2, 0, ambAt.z);
    // your own car: a broken grey ring, no light
    const dashed = new Group();
    const dashM = mat(0xa3acb5, 0.9);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const d = box(0.75, 0.04, 0.22, dashM, Math.cos(a) * 3.2, 0.05, Math.sin(a) * 3.2);
      d.rotation.y = -a + Math.PI / 2;
      dashed.add(d);
    }
    dashed.scale.setScalar(0.001);
    scene.add(dashed);

    const rainAt = new Vector3();
    const rain = makeRain(() => rainAt, small ? 700 : 1500);
    scene.add(rain.points);

    const move = framed([
      { at: 0, pos: [-58, 15, -3], subj: [0, 0, 6] },
      { at: 0.5, pos: [-40, 3.4, -4], subj: [-16, 1.2, 3.5] },
      { at: 1, pos: [3, 2.2, -4.5], subj: [12.5, 0.9, 3.8], side: 1 },
      { at: 1.5, pos: [9, 5.5, -5], subj: [17, 1, 8.5] },
      { at: 2, pos: [12.5, 3, 0.5], subj: [19.5, 1.5, 10.2], side: -1 },
      { at: 2.5, pos: [22, 5, -4], subj: [27, 1, 5] },
      { at: 3, pos: [42, 3.4, -4], subj: [32.6, 1.1, 4.2], side: 1 },
      { at: 3.5, pos: [24, 6.5, -9], subj: [13, 1, 3.5] },
      { at: 4, pos: [5.5, 2.6, -2.8], subj: [9.6, 0.8, 3.5], side: -1 },
      { at: 4.5, pos: [-6, 16, -22], subj: [16, 0, 5] },
      { at: 5, pos: [4, 44, -12], subj: [21, 0, 13] },
    ]);

    let last = 0;
    let broke = false;
    let crashed = false;
    const fwd = new Vector3();
    return ({ s, t, dt }) => {
      move(camera, s);
      // a jolt at the moment of impact
      const jolt = Math.max(0, 1 - Math.abs(s - 1) * 12);
      camera.position.y += Math.sin(t * 60) * 0.05 * jolt;
      camera.getWorldDirection(fwd);
      sky.position.copy(camera.position);
      rainAt.copy(camera.position).addScaledVector(fwd, 14);
      rainAt.y = 0;

      /* 1: you brake too late and hit the car at the red light */
      const k = seg(s, 0.08, 0.95);
      const ex = lerp(-62, 9.85, k) - 0.55 * seg(s, 0.95, 1.2);
      ego.roll(ex - ego.group.position.x);
      ego.group.position.x = ex;
      ego.group.rotation.y = 0.05 * seg(s, 0.95, 1.2);
      if (s >= 0.95 && last < 0.95 && !crashed) {
        sparks.burst(small ? 80 : 170);
        shards.burst(small ? 40 : 80);
        crashed = true;
      }
      if (s < 0.9) crashed = false;

      /* 2: the other car is pushed onto the pavement, into the shop window */
      const u = easeOut((s - 0.95) / 0.8);
      const ox = lerp(14, 18.8, u);
      const oz = lerp(3.5, 9.7, u * u);
      other.roll(Math.hypot(ox - other.group.position.x, oz - other.group.position.z));
      other.group.position.set(ox, 0.15 * seg(oz, 6.9, 7.8), oz);
      other.group.rotation.y = -0.95 * u;
      other.body.scale.x = 1 - 0.06 * seg(s, 0.95, 1.0);
      if (u > 0.93 && !broke) {
        vitrine.burst(small ? 80 : 170);
        broke = true;
      }
      if (u < 0.85) broke = false;
      glass.visible = u < 0.93;
      cakes.rotation.x = -0.08 * seg(u, 0.93, 1);
      const hazard = s > 0.98 && Math.sin(t * 9) > 0;
      other.blink(hazard);
      ego.blink(hazard && s < 3.7);

      /* traffic keeps going on the far side until the ambulance comes */
      passing.forEach((c, i) => {
        const x = 90 - ((t * 14 + i * 47) % 190);
        const slow = s > 2.1 && s < 3.4;
        c.group.position.x = slow ? c.group.position.x : x;
        c.group.visible = !slow || c.group.position.x < 10 || c.group.position.x > 50;
        if (!slow) c.roll(-14 * dt);
      });

      /* 3: the ambulance comes in from the far lane and stops behind the crash */
      const a = seg(s, 2.05, 2.85);
      const cross = seg(s, 2.45, 2.85);
      amb.group.position.set(lerp(92, ambAt.x, a), 0, lerp(-3.5, ambAt.z, cross));
      amb.group.rotation.y = Math.PI + 0.35 * Math.sin(cross * Math.PI);
      amb.roll(-(a - seg(last, 2.05, 2.85)) * (92 - ambAt.x));
      const siren = s > 2.0 && s < 4.6 ? 1 : 0;
      const ph = Math.sin(t * 11) > 0;
      barR.visible = siren > 0 && ph;
      barB.visible = siren > 0 && !ph;
      sirenR.intensity = siren && ph ? 70 : 0;
      sirenB.intensity = siren && !ph ? 80 : 0;
      sirenR.position.set(amb.group.position.x, 3.2, amb.group.position.z + 1.6);
      sirenB.position.set(amb.group.position.x, 3.2, amb.group.position.z - 1.6);
      const there = s > 2.82;
      patient.group.visible = there;
      medic.group.visible = there;
      step.visible = there;

      /* 4: your own car loses its colour: not on this policy */
      const g = seg(s, 3.55, 3.85);
      egoParts.forEach((m) => (m.material = (g > 0.5 ? grey : egoPaint) as Material));
      ego.head.forEach((h) => (h.visible = g < 0.5));
      ego.tail.forEach((h) => (h.visible = g < 0.5));
      dashed.position.set(ego.group.position.x, 0, ego.group.position.z);
      dashed.scale.setScalar(Math.max(0.001, g));
      dashed.rotation.y = t * 0.15;

      /* rings for what the policy pays, and a pulse when it all comes together */
      const pulse = 1 + 0.06 * Math.sin(t * 3) + 0.12 * seg(s, 4.5, 5);
      marks.forEach(({ h, at }, i) => {
        const grow = seg(s, at, at + 0.15);
        if (i === 0) h.group.position.set(ox, other.group.position.y, oz);
        h.group.scale.setScalar(Math.max(0.001, grow * pulse));
        h.group.visible = grow > 0.01;
      });

      rain.rate = (1 - seg(s, 4.35, 4.9)) * (small ? 600 : 1300);
      sparks.update(dt);
      shards.update(dt);
      vitrine.update(dt);
      rain.update(dt);
      last = s;
    };
  });

export default init;
