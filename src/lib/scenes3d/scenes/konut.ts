/**
 * Konut, one take in a cul-de-sac at the blue hour. The camera flies in down the street and then
 * turns on the spot, house by house: a fire in the first → a burst pipe and rising flood water
 * in the second → an earthquake shakes the third → a burglar breaks into the fourth while the
 * owners are away. At dawn the camera rises and every house in the street gets its shield.
 * Stations: 0 opening, 1 fire, 2 water, 3 earthquake, 4 burglary, 5 closing.
 */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Points,
  PointsMaterial,
  SpotLight,
  SRGBColorSpace,
  type Material,
  type PerspectiveCamera,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  bump,
  Color,
  CylinderGeometry,
  flicker,
  glowMat,
  Group,
  Journey,
  lerp,
  makeFigure,
  makeFire,
  makeHouse,
  makeRain,
  makeShield,
  makeSmoke,
  makeSparks,
  makeTree,
  mat,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  rng,
  seg,
  SphereGeometry,
  Swarm,
  Vector3,
  Water,
  type HouseRig,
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
  const tall = make(0, 1.15, 0.12);
  return (camera: PerspectiveCamera, s: number) => {
    (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
  };
}

function skyMat(stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    stops.forEach(([o, col]) => {
      gr.addColorStop(o, col);
    });
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 256);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({
    map: t,
    side: BackSide,
    fog: false,
    depthWrite: false,
    transparent: true,
  });
}

const R = 19;
const CORAL = 0xff8a5c;
/** Where a house stands on the circle and which way it faces (towards the middle). */
function place(o: Group, angle: number, radius = R) {
  o.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  o.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
}
const dir = (a: number, d: number, y: number): P3 => [Math.cos(a) * d, y, Math.sin(a) * d];

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x2a2440, fog: [45, 160], exposure: 1.15 }, ({ scene, camera, small }) => {
    const { hemi, key } = addLights(scene, 0x8c8fd6, 0x2a1d2a, 0xffb48a, 0.75);

    const night = new Mesh(
      new SphereGeometry(300, 24, 12),
      skyMat([
        [0, '#0c0b1d'],
        [0.32, '#2a2350'],
        [0.47, '#6b4a6e'],
        [0.5, '#2a2440'],
        [1, '#2a2440'],
      ]),
    );
    const dawn = new Mesh(
      new SphereGeometry(299, 24, 12),
      skyMat([
        [0, '#41507e'],
        [0.3, '#9d8fb4'],
        [0.46, '#ffb08a'],
        [0.5, '#c99a95'],
        [1, '#c99a95'],
      ]),
    );
    const starG = new BufferGeometry();
    const sr = rng(5);
    const sp = new Float32Array(600 * 3);
    for (let i = 0; i < 600; i++) {
      const a = sr() * Math.PI * 2;
      const e = 0.15 + sr() * 1.3;
      sp[i * 3] = Math.cos(a) * Math.cos(e) * 280;
      sp[i * 3 + 1] = Math.sin(e) * 280;
      sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 280;
    }
    starG.setAttribute('position', new BufferAttribute(sp, 3));
    const stars = new Points(
      starG,
      new PointsMaterial({
        color: 0xfff4e0,
        size: 1.6,
        sizeAttenuation: false,
        fog: false,
        transparent: true,
      }),
    );
    const moon = new Mesh(
      new SphereGeometry(7, 20, 12),
      new MeshBasicMaterial({ color: 0xfff1da, fog: false, transparent: true }),
    );
    moon.position.set(-150, 120, -190);
    night.add(stars, moon);
    scene.add(night, dawn);

    /* ------------------------------------------------------- the street */
    const ground = new Mesh(new PlaneGeometry(420, 420), mat(0x2f3b2c, 1));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const asphalt = mat(0x34343c, 0.95);
    const disc = new Mesh(new CircleGeometry(12, 48), asphalt);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    const island = new Mesh(new CylinderGeometry(3.2, 3.4, 0.3, 32), mat(0x6f6a62, 0.9));
    island.position.y = 0.15;
    const lawn = new Mesh(new CylinderGeometry(3, 3, 0.34, 32), mat(0x3d5a34, 1));
    lawn.position.y = 0.17;
    const bigTree = makeTree(2.2, 0x46703c);
    bigTree.position.y = 0.3;
    scene.add(disc, island, lawn, bigTree);
    const exitA = (-3 * Math.PI) / 4;
    const street = new Mesh(new PlaneGeometry(9, 120), asphalt);
    street.rotation.set(-Math.PI / 2, 0, -exitA - Math.PI / 2);
    street.position.set(Math.cos(exitA) * 66, 0.015, Math.sin(exitA) * 66);
    scene.add(street);
    const pave = mat(0x56525a, 0.9);
    const kerb = new Mesh(new CylinderGeometry(13.6, 13.6, 0.12, 64, 1, true), pave);
    kerb.position.y = 0.06;
    const ring = new Mesh(new CircleGeometry(13.6, 64), pave);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(kerb, ring);

    /* the houses: four for the story, three neighbours, and a second ring behind them */
    const walls = [0xe9d8c4, 0xc9d6df, 0xd8c3cf, 0xd9d0b0, 0xc4d1c0, 0xe4c7b0, 0xcfc9e0];
    const roofs = [0x6b3a35, 0x3c4a63, 0x5a3b52, 0x5d4a33, 0x3e5541, 0x7a4a33, 0x48405f];
    const angles = [
      -Math.PI / 2,
      0,
      Math.PI / 2,
      Math.PI,
      -Math.PI / 4,
      Math.PI / 4,
      (3 * Math.PI) / 4,
    ];
    const houses: HouseRig[] = angles.map((a, i) => {
      const h = makeHouse(walls[i] ?? 0xe0d6c8, roofs[i] ?? 0x5a3b35, 0xffc47a);
      place(h.group, a);
      scene.add(h.group);
      // a fence and a path in front of every house
      const fence = new Group();
      const wood = mat(0xd9cdb8, 0.8);
      for (let x = -4.5; x <= 4.5; x += 0.6)
        if (Math.abs(x) > 0.8) fence.add(box(0.08, 0.8, 0.08, wood, x, 0.4, 5.4));
      fence.add(box(9.1, 0.07, 0.06, wood, 0, 0.62, 5.4));
      fence.add(box(1.2, 0.03, 3, mat(0x8a8178, 0.9), 0, 0.02, 4));
      h.group.add(fence);
      const tr = makeTree(1.2 + (i % 3) * 0.2, 0x3e6a3a);
      tr.position.set(i % 2 ? 4.4 : -4.4, 0, 3.6);
      h.group.add(tr);
      return h;
    });
    const r = rng(23);
    for (let i = 0; i < (small ? 12 : 20); i++) {
      const a = (i / 20) * Math.PI * 2 + 0.1;
      if (Math.abs(a - (exitA + Math.PI * 2)) < 0.35) continue;
      const h = makeHouse(walls[i % 7] ?? 0xe0d6c8, roofs[(i + 3) % 7] ?? 0x5a3b35, 0xffd08a);
      place(h.group, a, 36 + r() * 6);
      h.group.scale.setScalar(0.95);
      h.windows.forEach((w) => (w.visible = r() < 0.6));
      scene.add(h.group);
    }
    for (let i = 0; i < (small ? 26 : 50); i++) {
      const a = r() * Math.PI * 2;
      const t = makeTree(1.4 + r() * 1.6, r() < 0.5 ? 0x2f5634 : 0x46613a);
      const d = 27 + r() * 40;
      t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      if (Math.abs(a - (exitA + Math.PI * 2)) < 0.25 || Math.abs(a - exitA) < 0.25) continue;
      scene.add(t);
    }
    // street lamps around the circle
    const poleM = mat(0x2c2c34, 0.5, 0.5);
    const lampM = glowMat(0xffd59a, 3);
    angles.slice(4).forEach((a) => {
      const [x, , z] = dir(a, 13.2, 0);
      const pole = new Mesh(new CylinderGeometry(0.07, 0.09, 4.4, 6), poleM);
      pole.position.set(x, 2.2, z);
      const head = new Mesh(new SphereGeometry(0.28, 10, 8), lampM);
      head.position.set(x, 4.5, z);
      const l = new PointLight(0xffc98a, 26, 18, 1.5);
      l.position.set(x, 4.2, z);
      scene.add(pole, head, l);
    });

    const [hFire, hFlood, hQuake, hThief] = houses;
    if (!hFire || !hFlood || !hQuake || !hThief) return () => undefined;
    scene.updateMatrixWorld(true);
    const at = (h: HouseRig, x: number, y: number, z: number) =>
      h.group.localToWorld(new Vector3(x, y, z));

    /* ------------------------------------------------- 1. fire */
    const f1 = makeFire(at(hFire, 1.8, 1.0, 2.7), 1.0, 0.5, small ? 120 : 220, small ? 1.0 : 0.85);
    const f2 = makeFire(at(hFire, 1.8, 3.4, 2.7), 1.0, 0.5, small ? 110 : 200, small ? 1.0 : 0.85);
    const f3 = makeFire(at(hFire, 0.8, 5.6, 0.6), 2.4, 2.0, small ? 90 : 180, small ? 1.1 : 0.95);
    const smoke = makeSmoke(at(hFire, 0.8, 7, 0), small ? 50 : 100, 0x2d2a30);
    scene.add(f1.points, f2.points, f3.points, smoke.points);
    const fireLight = new PointLight(0xff7a2a, 0, 30, 1.4);
    fireLight.position.copy(at(hFire, 1.8, 2.6, 5));
    scene.add(fireLight);
    const ember = glowMat(0xff7a2a, 2.6);
    const sootM = mat(0x2a2426, 0.95);
    const fireWins = hFire.windows.filter((w) => w.position.x > 1);
    const winLit = fireWins.map((w) => w.material);
    const fireWalls = hFire.pieces.slice(0, 2);
    const fireWallM = fireWalls.map((p) => p.material);

    /* ------------------------------------------------- 2. water */
    const floodAt = at(hFlood, 0, 0, 1.5);
    const water = new Water(16, 16, 0x557f86, 0.82);
    water.mesh.position.copy(floodAt);
    water.mesh.rotation.y = hFlood.group.rotation.y;
    scene.add(water.mesh);
    const rainAt = at(hFlood, 0, 0, 2);
    const rain = makeRain(() => rainAt, small ? 500 : 1000);
    scene.add(rain.points);
    // the burst pipe: a jet of water out of the side wall
    const jetFrom = at(hFlood, 3.05, 0.7, 1.2);
    const jetDir = at(hFlood, 4.05, 0.7, 1.2).sub(jetFrom);
    const jetC = new Color(0xbfe4ff);
    const jet = new Swarm(
      small ? 120 : 220,
      0.22,
      (p) => {
        p.x = jetFrom.x;
        p.y = jetFrom.y;
        p.z = jetFrom.z;
        const sp2 = 3 + Math.random() * 1.5;
        p.vx = jetDir.x * sp2 + (Math.random() - 0.5) * 0.6;
        p.vy = 2.6 + Math.random() * 1.4;
        p.vz = jetDir.z * sp2 + (Math.random() - 0.5) * 0.6;
        p.max = 1 + Math.random() * 0.4;
      },
      (age, out) => out.copy(jetC).multiplyScalar(1 - age * 0.5),
      true,
      -9.8,
    );
    scene.add(jet.points);
    const floaters = [0xd8a24a, 0xd24d3c, 0x8fb0c9].map((c, i) => {
      const m =
        i === 1
          ? new Mesh(new SphereGeometry(0.3, 10, 8), mat(c, 0.6))
          : box(0.9, 0.25, 0.6, mat(c, 0.7));
      scene.add(m);
      return { m, home: at(hFlood, -3 + i * 2.6, 0, 5.2 - i * 0.6) };
    });

    /* ------------------------------------------------- 3. earthquake */
    const quakeRest = hQuake.group.position.clone();
    const upper = hQuake.pieces[1];
    const trim = hQuake.pieces[2];
    const chimney = hQuake.roof.children[1];
    const chimneyRest = chimney?.position.clone() ?? new Vector3();
    const crackM = mat(0x1d1a1f, 1);
    const cracks = [
      [-1.2, 1.6, 0.06, 1.3, 0.5],
      [1.3, 3.2, 0.06, 1.1, -0.6],
      [0.5, 0.7, 0.06, 0.9, 0.9],
      [-2.2, 3.6, 0.06, 0.8, -0.3],
    ].map(([x, y, w, h, rz]) => {
      const c = box(w ?? 0.06, h ?? 1, 0.04, crackM, x, y, 2.53);
      c.rotation.z = rz ?? 0;
      c.scale.y = 0.001;
      hQuake.group.add(c);
      return c;
    });
    const dust = makeSmoke(at(hQuake, 0, 0.3, 2.5), small ? 50 : 100, 0x9c8f80);
    scene.add(dust.points);
    const gapM = mat(0x15121a, 1);
    const gap = box(0.35, 0.03, 9, gapM, 0, 0.03, 0);
    gap.position.copy(at(hQuake, -1.5, 0.03, 8.5));
    gap.rotation.y = hQuake.group.rotation.y + 0.5;
    gap.scale.z = 0.001;
    scene.add(gap);

    /* ------------------------------------------------- 4. burglary */
    const dark = mat(0x161722, 0.4, 0.3);
    hThief.windows.forEach((w) => (w.material = dark));
    const thief = makeFigure(0x24262e, 0x8a6a55);
    const loot = box(0.8, 0.55, 0.25, mat(0x2a2d36, 0.4, 0.4), 0.35, 1.15, 0);
    thief.group.add(loot);
    hThief.group.add(thief.group);
    const target = hThief.windows.find((w) => w.position.x < -1 && w.position.y < 2);
    const winPos = target?.position.clone() ?? new Vector3(-1.8, 1.3, 2.52);
    const glassAt = at(hThief, winPos.x, winPos.y, winPos.z + 0.1);
    const shards = makeSparks(() => glassAt, small ? 50 : 100, 0xcfe6ff);
    scene.add(shards.points);
    const flood = new SpotLight(0xfff4d8, 0, 26, 0.7, 0.5, 1.2);
    flood.position.copy(at(hThief, 3.1, 4.6, 2.7));
    flood.target.position.copy(at(hThief, -2, 0, 5));
    scene.add(flood, flood.target);
    const floodLamp = box(0.4, 0.25, 0.25, glowMat(0xfff4d8, 0), 3.1, 4.6, 2.6);
    hThief.group.add(floodLamp);
    const floodLampM = floodLamp.material as typeof ember;

    /* ------------------------------------------------- 5. shields */
    const shields = houses.map((h, i) => {
      const d = makeShield(6.2, CORAL);
      d.position.copy(h.group.position);
      d.scale.setScalar(0.001);
      scene.add(d);
      const a = angles[i] ?? 0;
      return { d, delay: ((a - exitA + Math.PI * 4) % (Math.PI * 2)) / (Math.PI * 2) };
    });

    const A1 = -Math.PI / 2;
    const mid = (a: number) => dir(a, 19, 2.4);
    const move = framed([
      { at: 0, pos: dir(exitA, 50, 22), subj: [0, 2, 0] },
      { at: 0.45, pos: dir(exitA, 22, 6), subj: [0, 2, 0] },
      { at: 1, pos: dir(A1, 4, 3.2), subj: dir(A1, 19, 3.4), side: 1 },
      { at: 1.5, pos: dir(-Math.PI / 4, 1.5, 4.5), subj: mid(-Math.PI / 4) },
      { at: 2, pos: dir(0, 4, 3.0), subj: dir(0, 19, 2), side: -1 },
      { at: 2.5, pos: dir(Math.PI / 4, 1.5, 4.5), subj: mid(Math.PI / 4) },
      { at: 3, pos: dir(Math.PI / 2, 4, 3.4), subj: dir(Math.PI / 2, 19, 3.4), side: 1 },
      { at: 3.5, pos: dir((3 * Math.PI) / 4, 1.5, 4.5), subj: mid((3 * Math.PI) / 4) },
      { at: 4, pos: dir(Math.PI, 5, 2.8), subj: dir(Math.PI, 17, 2), side: -1 },
      { at: 4.5, pos: dir(Math.PI * 0.9, 6, 16), subj: [0, 0, 0] },
      { at: 5, pos: [30, 30, 36], subj: [0, 0, -2] },
    ]);

    const bg = new Color();
    const nightC = new Color(0x2a2440);
    const dawnC = new Color(0xc99a95);
    let last = 0;
    let broke = false;
    return ({ s, t, dt }) => {
      move(camera, s);
      night.position.copy(camera.position);
      dawn.position.copy(camera.position);

      /* the night deepens chapter by chapter, then dawn comes for the closing shot */
      const sunrise = seg(s, 4.35, 5);
      dawn.material.opacity = sunrise;
      bg.copy(nightC).lerp(dawnC, sunrise);
      if (scene.fog) scene.fog.color.copy(bg);
      hemi.intensity = lerp(lerp(1.0, 0.55, seg(s, 0, 4)), 1.35, sunrise);
      key.intensity = lerp(lerp(0.9, 0.35, seg(s, 0, 4)), 1.5, sunrise);

      /* 1: fire */
      const burn = bump(s, 0.45, 0.85, 1.5, 1.85);
      f1.rate = burn * (small ? 120 : 220);
      f2.rate = bump(s, 0.6, 0.95, 1.45, 1.8) * (small ? 110 : 200);
      f3.rate = bump(s, 0.75, 1.05, 1.4, 1.75) * (small ? 90 : 180);
      smoke.rate = bump(s, 0.5, 0.9, 1.9, 2.4) * (small ? 16 : 30);
      flicker(fireLight, t, burn * 50, 0.45);
      const scorched = s > 0.95;
      fireWins.forEach((w, i) => {
        w.material = (
          burn > 0.2 ? ember : scorched && sunrise < 0.5 ? sootM : winLit[i]
        ) as Material;
      });
      fireWalls.forEach((p, i) => {
        p.material = (s > 1.6 && sunrise < 0.5 ? sootM : fireWallM[i]) as Material;
      });

      /* 2: the pipe bursts, rain sets in and the water rises around the house */
      jet.rate = bump(s, 1.45, 1.6, 2.3, 2.6) * (small ? 110 : 200);
      rain.rate = bump(s, 1.5, 1.8, 2.5, 2.8) * (small ? 420 : 900);
      const level = lerp(-0.2, 0.95, seg(s, 1.55, 2.0)) - 1.3 * seg(s, 2.6, 3.0);
      water.update(t, level, 0.08);
      floaters.forEach(({ m, home }, i) => {
        m.visible = level > 0.1;
        m.position.set(
          home.x + Math.sin(t * 0.6 + i) * 0.4,
          level + 0.12 + Math.sin(t * 2 + i) * 0.05,
          home.z + Math.cos(t * 0.5 + i) * 0.4,
        );
        m.rotation.y = t * 0.3 + i;
      });

      /* 3: the ground shakes, the upper floor shifts, the chimney falls, cracks open */
      const quake = bump(s, 2.5, 2.7, 3.15, 3.4);
      const done = seg(s, 2.7, 3.1);
      const healed = seg(s, 4.4, 4.9);
      const harm = done * (1 - healed);
      hQuake.group.position.copy(quakeRest);
      if (quake > 0.01) {
        hQuake.group.position.x += Math.sin(t * 41) * 0.2 * quake + Math.sin(t * 17) * 0.1 * quake;
        hQuake.group.position.z += Math.cos(t * 37) * 0.15 * quake;
        camera.position.x += Math.sin(t * 53) * 0.08 * quake;
        camera.position.y += Math.sin(t * 47) * 0.06 * quake;
      }
      if (upper) {
        upper.position.x = 0.28 * harm;
        upper.rotation.z = -0.025 * harm;
      }
      if (trim) trim.position.x = 0.22 * harm;
      hQuake.roof.position.x = 0.38 * harm;
      hQuake.roof.rotation.z = -0.06 * harm;
      if (chimney) {
        const fall = seg(s, 2.85, 3.05) * (1 - healed);
        chimney.position.set(
          chimneyRest.x + 2.2 * fall,
          chimneyRest.y - 5.6 * fall,
          chimneyRest.z + 2.2 * fall,
        );
        chimney.rotation.set(1.3 * fall, 0, 0.9 * fall);
      }
      cracks.forEach(
        (c, i) =>
          (c.scale.y = Math.max(0.001, seg(s, 2.75 + i * 0.06, 2.95 + i * 0.06) * (1 - healed))),
      );
      gap.scale.z = Math.max(0.001, harm);
      dust.rate = bump(s, 2.65, 2.85, 3.2, 3.5) * (small ? 20 : 40);

      /* 4: the burglar walks up, breaks the window, climbs in, runs off with the loot */
      const come = seg(s, 3.3, 3.65);
      const out = seg(s, 3.88, 4.35);
      const inside = s > 3.72 && s < 3.88;
      thief.group.visible = s > 3.25 && s < 4.4 && !inside;
      loot.visible = s > 3.85;
      const tx = out > 0 ? lerp(winPos.x, 9, out) : lerp(-8, winPos.x, come);
      const tz = out > 0 ? lerp(winPos.z + 0.8, 7.5, out) : lerp(7, winPos.z + 0.8, come);
      thief.group.position.set(tx, 0, tz);
      thief.group.rotation.y = out > 0 ? -0.15 : come < 1 ? 0.6 : Math.PI / 2;
      const moving = (come > 0 && come < 1) || (out > 0 && out < 1);
      thief.walk(moving ? t * (out > 0 ? 13 : 7) : 0, moving ? 0.65 : 0);
      if (s >= 3.68 && last < 3.68 && !broke) {
        shards.burst(small ? 50 : 90);
        broke = true;
      }
      if (s < 3.6) broke = false;
      if (target) target.visible = s < 3.68 || healed > 0.5;
      const sensor = s > 3.86 && s < 4.9 ? 1 : 0;
      flood.intensity = sensor * 260;
      floodLampM.emissiveIntensity = sensor * 3;

      /* 5: dawn, and a shield over every house in the street */
      shields.forEach(({ d, delay }) => {
        d.scale.setScalar(Math.max(0.001, seg(s, 4.45 + delay * 0.35, 4.75 + delay * 0.35)));
        d.rotation.y = t * 0.15;
      });

      f1.update(dt);
      f2.update(dt);
      f3.update(dt);
      smoke.update(dt);
      jet.update(dt);
      rain.update(dt);
      dust.update(dt);
      shards.update(dt);
      last = s;
    };
  });

export default init;
