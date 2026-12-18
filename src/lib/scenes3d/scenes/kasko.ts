/**
 * Kasko, one take through a city at dusk: two cars collide at a crossing → the camera turns to
 * a parked car that catches fire → down an alley a thief tries a door and the alarm scares him
 * off → an underpass floods under hail → the camera rises and every car gets its shield.
 * Stations: 0 opening, 1 collision, 2 fire, 3 theft, 4 flood and hail, 5 closing.
 */
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  bump,
  ConeGeometry,
  CylinderGeometry,
  flicker,
  glowMat,
  Group,
  Journey,
  lerp,
  makeCar,
  makeFigure,
  makeFire,
  makeGround,
  makeRain,
  makeRoad,
  makeShield,
  makeSmoke,
  makeSparks,
  makeTower,
  mat,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  rng,
  seg,
  SphereGeometry,
  Vector3,
  Water,
} from '../kit';
import { cinema } from '../run';

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x0d1220, fog: [40, 150], exposure: 1.15 }, ({ scene, camera, small }) => {
    addLights(scene, 0x6f82b8, 0x0b0c12, 0xffd2a8, 0.8);

    /* ---------------------------------------------------------- city */
    scene.add(makeGround(0x141821, 420));
    const roadX = makeRoad(300, 10);
    const roadZ = makeRoad(300, 10);
    roadZ.rotation.y = Math.PI / 2;
    roadZ.position.y = 0.002;
    scene.add(roadX, roadZ);
    const zebra = mat(0xd9d4c4, 0.7);
    for (let i = -3; i <= 3; i++) {
      scene.add(box(0.6, 0.02, 2.4, zebra, i * 1.2, 0.03, 7));
      scene.add(box(0.6, 0.02, 2.4, zebra, i * 1.2, 0.03, -7));
      scene.add(box(2.4, 0.02, 0.6, zebra, 7, 0.03, i * 1.2));
      scene.add(box(2.4, 0.02, 0.6, zebra, -7, 0.03, i * 1.2));
    }
    const kerb = mat(0x2c313c, 0.9);
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const)
      scene.add(box(140, 0.18, 140, kerb, x * 76, 0.09, z * 76));

    const r = rng(11);
    const lit = ['#ffd9a0', '#ffe8c4', '#cfe3ff', '#ffc27a'];
    for (let i = 0; i < (small ? 34 : 54); i++) {
      const x = (r() < 0.5 ? -1 : 1) * (12 + r() * 70);
      const z = (r() < 0.5 ? -1 : 1) * (12 + r() * 70);
      // keep the fire lot, the alley and the underpass open
      if (x > 18 && x < 40 && z < -6 && z > -24) continue;
      if (x < -12 && x > -40 && z < -12 && z > -32) continue;
      if (Math.abs(x) < 16 && z < -26 && z > -60) continue;
      // low-rise on the camera's side so the opening shot sees the crossing
      const h = x < 0 && z > 0 ? 3 + r() * 5 : 7 + r() * 28;
      const t = makeTower(5 + r() * 6, h, 5 + r() * 6, 0x1c2230, lit[i % 4] ?? '#ffd9a0', i + 5);
      t.position.x = x;
      t.position.z = z;
      scene.add(t);
    }

    const poleM = mat(0x2b3040, 0.6, 0.4);
    const lampM = glowMat(0xffd38a, 3);
    for (const [x, z] of [
      [-9, 7.5],
      [9, -7.5],
      [-34, 7.5],
      [34, -7.5],
      [7.5, 30],
      [-7.5, -26],
      [22, -6],
      [-22, -13],
    ] as const) {
      const pole = new Mesh(new CylinderGeometry(0.08, 0.1, 5.6, 6), poleM);
      pole.position.set(x, 2.8, z);
      const head = new Mesh(new SphereGeometry(0.3, 10, 8), lampM);
      head.position.set(x, 5.7, z);
      scene.add(pole, head);
    }
    for (const [x, z] of [
      [-9, 7.5],
      [9, -7.5],
    ] as const) {
      const l = new PointLight(0xffc77a, 40, 26, 1.6);
      l.position.set(x, 5.4, z);
      scene.add(l);
    }

    /* ---------------------------------------------- 1. the collision */
    // A drives +x in the near lane, B drives -z; A's nose meets B's side at the crossing.
    const carA = makeCar(0xe9edf2, 'sedan');
    const carB = makeCar(0xc8242c, 'hatch');
    carA.group.position.set(-40, 0, 2.2);
    carB.group.rotation.y = Math.PI / 2;
    scene.add(carA.group, carB.group);
    const hit = new Vector3(-1.1, 0.8, 2.2);
    const sparks = makeSparks(() => hit, small ? 110 : 220);
    const shards = makeSparks(() => hit, small ? 50 : 100, 0x9fd7ff);
    scene.add(sparks.points, shards.points);
    let crashed = false;

    /* ---------------------------------------------- 2. the fire */
    const fireAt = new Vector3(28, 0, -14);
    const carF = makeCar(0x2d4a6e, 'suv');
    carF.group.position.copy(fireAt);
    carF.group.rotation.y = 0.18;
    scene.add(carF.group);
    const fire = makeFire(
      new Vector3(fireAt.x + 1.4, 1.1, fireAt.z - 0.2),
      1.8,
      1.4,
      small ? 160 : 300,
      small ? 1.1 : 0.95,
    );
    const smoke = makeSmoke(new Vector3(fireAt.x + 1.2, 2.4, fireAt.z), small ? 60 : 120);
    scene.add(fire.points, smoke.points);
    const fireLight = new PointLight(0xff7a2a, 0, 28, 1.4);
    fireLight.position.set(fireAt.x + 1.4, 2.6, fireAt.z + 1);
    scene.add(fireLight);
    const char = mat(0x1d1f24, 0.95);
    const paintF = carF.body.children
      .filter((c): c is Mesh => c instanceof Mesh)
      .map((m) => ({ m, base: m.material }));

    /* ---------------------------------------------- 3. the theft attempt */
    const alley = new Vector3(-26, 0, -22);
    for (const z of [-15, -29.5]) {
      const wall = makeTower(26, 13, 3, 0x181c26, '#ffcf8f', 90 + Math.round(z));
      wall.position.set(-26, 6.5, z);
      scene.add(wall);
    }
    const carT = makeCar(0x101215, 'sedan', 0x0e1620);
    carT.group.position.copy(alley);
    scene.add(carT.group);
    const thief = makeFigure(0x3a3f4a, 0x8a6a55);
    scene.add(thief.group);
    const beam = new Mesh(
      new ConeGeometry(0.9, 4, 18, 1, true),
      new MeshBasicMaterial({
        color: 0xfff2c0,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
    );
    beam.geometry.translate(0, -2, 0);
    beam.rotation.z = Math.PI / 2 + 0.5;
    const torch = new Group();
    torch.add(beam);
    torch.position.set(0.35, 1.25, 0.25);
    thief.group.add(torch);
    const torchLight = new PointLight(0xfff0c8, 0, 8, 2);
    torchLight.position.set(1.2, 0.6, 0);
    torch.add(torchLight);
    const alleyLamp = new PointLight(0xffd8a0, 55, 24, 1.4);
    alleyLamp.position.set(-21, 6.5, -19);
    const moon = new PointLight(0x7f9cff, 30, 30, 1.2);
    moon.position.set(-32, 9, -24);
    scene.add(alleyLamp, moon);
    const alarm = new PointLight(0xffa21a, 0, 20, 1.5);
    alarm.position.set(alley.x, 2.4, alley.z + 1.5);
    scene.add(alarm);

    /* ---------------------------------------------- 4. flood and hail */
    const pit = new Vector3(0, 0, -42);
    const carW = makeCar(0x8a9099, 'hatch');
    carW.group.position.copy(pit);
    carW.group.rotation.y = Math.PI / 2;
    scene.add(carW.group);
    const concrete = mat(0x2a2f3b, 0.9);
    scene.add(box(2, 7, 22, concrete, -7, 3.5, pit.z), box(2, 7, 22, concrete, 7, 3.5, pit.z));
    scene.add(box(16, 1.4, 5, concrete, 0, 7.4, pit.z - 7));
    const water = new Water(12, 22, 0x3d6f8f, 0.8);
    water.mesh.position.copy(pit);
    scene.add(water.mesh);
    const hail = makeRain(() => pit, small ? 320 : 760, true);
    scene.add(hail.points);

    /* ---------------------------------------------- 5. shields */
    const insured = [carA, carB, carF, carT, carW];
    const shields = insured.map(() => {
      const d = makeShield(3.9, 0xffc15e);
      d.scale.setScalar(0.001);
      scene.add(d);
      return d;
    });

    const path = new Journey([
      { at: 0, pos: [-52, 30, 44], look: [0, 0, -8] },
      { at: 0.5, pos: [-26, 11, 22], look: [-4, 1, 2] },
      { at: 1, pos: [-8, 3.4, 11], look: [0, 0.9, 1.5] },
      { at: 1.5, pos: [10, 5.5, 9], look: [10, 1, -6] },
      { at: 2, pos: [19, 4, -4], look: [28.5, 1.7, -14] },
      { at: 2.5, pos: [4, 7.5, -18], look: [-14, 1.2, -22] },
      { at: 3, pos: [-16, 3.2, -18], look: [-26, 1.1, -22] },
      { at: 3.5, pos: [-12, 8, -30], look: [0, 0.6, -42] },
      { at: 4, pos: [-4.5, 4.2, -33], look: [0, 0.7, -42] },
      { at: 4.5, pos: [-24, 24, -6], look: [0, 0, -20] },
      { at: 5, pos: [-44, 54, 18], look: [0, 0, -18] },
    ]);

    let last = 0;
    return ({ s, t, dt }) => {
      path.apply(camera, s);

      /* 1: drive in, impact at s = 0.95, then the cars settle */
      const k = seg(s, 0.15, 0.95);
      const after = seg(s, 0.95, 1.25);
      const ax = lerp(-40, -3.3, k) + after * 0.3;
      carA.roll(ax - carA.group.position.x);
      carA.group.position.x = ax;
      carA.group.rotation.y = -0.14 * after;
      const bz = lerp(42, 2.2, k);
      carB.roll(Math.abs(bz - 1.2 * after - carB.group.position.z));
      carB.group.position.set(0.9 * after, 0, bz - 1.2 * after);
      carB.group.rotation.y = Math.PI / 2 + 0.45 * after;
      if (s >= 0.95 && last < 0.95 && !crashed) {
        sparks.burst(small ? 90 : 180);
        shards.burst(small ? 40 : 80);
        crashed = true;
      }
      if (s < 0.9) crashed = false;
      const hazard = s > 0.95 && s < 2.6 && Math.sin(t * 9) > 0;
      carA.blink(hazard);
      carB.blink(hazard);

      /* 2: the parked car catches fire */
      const burn = bump(s, 1.35, 1.8, 2.55, 3);
      fire.rate = burn * (small ? 160 : 300);
      smoke.rate = burn * (small ? 18 : 36);
      flicker(fireLight, t, burn * 90, 0.45);
      const charred = s > 1.9 && s < 4.8;
      paintF.forEach(({ m, base }) => (m.material = charred && m.position.y > 0.4 ? char : base));

      /* 3: the thief walks in, tries the door, the alarm goes off and he runs */
      const come = seg(s, 2.3, 2.85);
      const run = seg(s, 3.1, 3.6);
      thief.group.visible = s > 2.2 && s < 3.7;
      thief.group.position.set(lerp(-40, -25.2, come) + run * -14, 0, alley.z + 1.6 + run * 0.4);
      thief.group.rotation.y = run > 0 ? Math.PI : 0;
      const moving = come < 1 || run > 0;
      thief.walk(moving ? t * (run > 0 ? 12 : 7) : 0, moving ? 0.6 : 0);
      // a tug at the door while he tries it
      const trying = bump(s, 2.8, 2.9, 3.0, 3.1);
      thief.group.position.x += Math.sin(t * 18) * 0.04 * trying;
      const torchOn = s > 2.3 && s < 3.15;
      torchLight.intensity = torchOn ? 6 : 0;
      torch.visible = torchOn;
      const ringing = s > 3.02 && s < 3.9;
      const pulse = ringing && Math.sin(t * 12) > 0;
      alarm.intensity = pulse ? 60 : 0;
      carT.blink(pulse);
      carT.head.forEach((h) => (h.visible = !ringing || pulse));

      /* 4: water rises in the underpass while hail falls */
      water.update(t, lerp(-0.2, 0.95, seg(s, 3.35, 3.95)) - lerp(0, 1.2, seg(s, 4.5, 4.9)), 0.1);
      hail.rate = bump(s, 3.3, 3.6, 4.35, 4.7) * (small ? 260 : 600);

      /* 5: every car gets its shield */
      insured.forEach((c, i) => {
        const d = shields[i];
        if (!d) return;
        d.position.copy(c.group.position);
        d.scale.setScalar(Math.max(0.001, seg(s, 4.45 + i * 0.07, 4.8 + i * 0.07)));
        d.rotation.y = t * 0.2;
      });

      sparks.update(dt);
      shards.update(dt);
      fire.update(dt);
      smoke.update(dt);
      hail.update(dt);
      last = s;
    };
  });

export default init;
