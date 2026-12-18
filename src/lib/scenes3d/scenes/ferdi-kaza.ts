/**
 * Ferdi kaza, one follow shot through a day: the camera walks with a person from their front
 * door to the beach. At every stop a small accident happens to an object, never to the person
 * (a ladder tips over, a bicycle slips, a flowerpot falls, a gust takes the beach umbrella);
 * the object freezes in mid-air while the caption is read and the camera circles it, then the
 * moment finishes. The sky goes from morning to evening; at the end the day's route glows.
 * Stations: 0 opening, 1 ladder, 2 bicycle, 3 flowerpot, 4 umbrella, 5 closing.
 */
import {
  AdditiveBlending,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  type Material,
  type MeshStandardMaterial,
  TetrahedronGeometry,
  TorusGeometry,
  TubeGeometry,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Journey,
  type Key,
  lerp,
  makeCar,
  makeFigure,
  makeGround,
  makeHouse,
  makeRoad,
  makeTower,
  makeTree,
  mat,
  Mesh,
  MeshBasicMaterial,
  rng,
  seg,
  SphereGeometry,
  Swarm,
  Vector3,
  Water,
} from '../kit';
import { cinema } from '../run';

const init: SceneInit = (env) =>
  cinema(env, { bg: 0xf8d3b0, fog: [45, 160], exposure: 1.05, fov: 44 }, (world) => {
    const { scene, camera, small } = world;
    const { hemi, key } = addLights(scene, 0xfff1dc, 0x8a6f4a, 0xffe2b8, 1);

    /* ---------------------------------------------------------- the town */
    scene.add(makeGround(0xb7cd84, 520));
    const road = makeRoad(96, 5, 0xfff4d6);
    road.position.set(14, 0, 11.5);
    scene.add(road);
    const walkway = mat(0xeadcc5, 0.95);
    scene.add(box(66, 0.06, 2.6, walkway, 28, 0.03, 7.6));
    scene.add(box(2.2, 0.06, 4.4, walkway, 0.6, 0.03, 4.6));

    const sand = new Mesh(new CircleGeometry(80, 40), mat(0xf1d9a4, 1));
    sand.rotation.x = -Math.PI / 2;
    sand.scale.set(0.7, 1, 1);
    sand.position.set(104, 0.02, 10);
    scene.add(sand);
    const sea = new Water(70, 200, 0x55c3dc, 0.92);
    sea.mesh.position.set(128, 0.05, 10);
    const seaM = sea.mesh.material as MeshStandardMaterial;
    seaM.emissive.set(0x2b95b5);
    seaM.emissiveIntensity = 0.45;
    scene.add(sea.mesh);

    // home: the person steps out of this door
    const home = makeHouse(0xf6dcb7, 0xd0623f);
    scene.add(home.group);
    const nightGlass: MeshStandardMaterial[] = [];
    const collect = (meshes: Mesh[]) => {
      meshes.forEach((w) => {
        const m = w.material as MeshStandardMaterial;
        if (!nightGlass.includes(m)) nightGlass.push(m);
      });
    };
    collect(home.windows);
    const fence = mat(0xffffff, 0.8);
    for (let x = -5; x <= 5; x += 0.8)
      if (Math.abs(x) > 1.4) scene.add(box(0.12, 0.9, 0.12, fence, x, 0.45, 6));
    scene.add(box(4, 0.1, 0.08, fence, -3.4, 0.75, 6), box(4, 0.1, 0.08, fence, 3.4, 0.75, 6));

    const houseColors: [number, number][] = [
      [0xcfe3e8, 0x3f6f8a],
      [0xf4e1a6, 0xb8553a],
      [0xe9c9c0, 0x6c5a8a],
      [0xd9e8c4, 0xa2482f],
      [0xf6eee0, 0x37736a],
    ];
    const r = rng(23);
    [-13, 13, 24, 33].forEach((x, i) => {
      const [w, rf] = houseColors[i % houseColors.length] ?? [0xffffff, 0x999999];
      const h = makeHouse(w, rf);
      h.group.position.set(x, 0, -1);
      h.group.scale.setScalar(0.9 + r() * 0.2);
      collect(h.windows);
      scene.add(h.group);
    });
    for (let x = -24; x <= 60; x += 11) {
      const [w, rf] = houseColors[Math.floor(r() * 5)] ?? [0xffffff, 0x999999];
      const h = makeHouse(w, rf);
      h.group.position.set(x, 0, 21);
      h.group.rotation.y = Math.PI;
      collect(h.windows);
      scene.add(h.group);
    }
    for (let i = 0; i < (small ? 26 : 44); i++) {
      const x = -30 + r() * 95;
      const z = (r() < 0.5 ? -1 : 1) * (6 + r() * 30);
      if (z > 3 && z < 16) continue;
      if (Math.abs(x - 44) < 7 && z < 4) continue;
      const t = makeTree(0.9 + r() * 0.8, r() < 0.5 ? 0x6fa24a : 0x8bb052);
      t.position.set(x, 0, z + (z > 0 ? 8 : -4));
      scene.add(t);
    }
    const parked = [
      makeCar(0x5aa0c8, 'hatch'),
      makeCar(0xf2efe6, 'sedan'),
      makeCar(0xe3a33a, 'van'),
    ];
    parked.forEach((c, i) => {
      c.group.position.set([-12, 8, 54][i] ?? 0, 0, 13.2);
      c.blink(false);
      c.head.forEach((h) => (h.visible = false));
      scene.add(c.group);
    });

    // the office with a balcony of flowerpots
    const office = makeTower(9, 14, 7, 0xe6d5bf, '#ffd59a', 7);
    office.position.set(45, 7, -1);
    const officeGlow = office.material as MeshStandardMaterial;
    scene.add(office);
    const stone = mat(0xf4ece0, 0.8);
    scene.add(box(5, 0.25, 1.2, stone, 43, 6.4, 3.1));
    for (const x of [40.7, 45.3]) scene.add(box(0.1, 0.9, 1.1, stone, x, 6.95, 3.1));
    scene.add(box(4.7, 0.08, 0.08, stone, 43, 7.4, 3.65));
    scene.add(box(2.2, 2.6, 0.2, mat(0x8fb6c8, 0.2, 0.4), 46.5, 1.3, 2.6));

    // palms and parasols on the beach
    const trunkM = mat(0x9a6b43, 0.9);
    const frondM = mat(0x4f9a52, 0.85);
    for (const [x, z, lean] of [
      [70, 4, 0.18],
      [88, 24, -0.22],
      [66, 22, 0.12],
      [92, -4, 0.2],
    ] as const) {
      const p = new Group();
      const tr = new Mesh(new CylinderGeometry(0.18, 0.3, 5.5, 7), trunkM);
      tr.position.y = 2.75;
      p.add(tr);
      for (let i = 0; i < 6; i++) {
        const f = new Mesh(new SphereGeometry(1, 8, 6), frondM);
        f.scale.set(1.9, 0.12, 0.45);
        f.position.set(
          Math.cos((i / 6) * Math.PI * 2) * 1.4,
          5.5,
          Math.sin((i / 6) * Math.PI * 2) * 1.4,
        );
        f.rotation.y = -(i / 6) * Math.PI * 2;
        f.rotation.z = -0.35;
        p.add(f);
      }
      p.position.set(x, 0, z);
      p.rotation.z = lean;
      scene.add(p);
    }

    // a few soft clouds
    const cloudM = mat(0xffffff, 1).clone();
    cloudM.emissive.set(0xfff4ea);
    cloudM.emissiveIntensity = 0.55;
    for (let i = 0; i < 9; i++) {
      const c = new Group();
      for (let j = 0; j < 4; j++) {
        const b = new Mesh(new DodecahedronGeometry(2 + r() * 1.5, 0), cloudM);
        b.position.set(j * 2.4 - 3.6, r() * 1.2, r() * 1.6);
        c.add(b);
      }
      c.position.set(-40 + i * 18 + r() * 8, 26 + r() * 10, -40 + r() * 30);
      scene.add(c);
    }

    /* ----------------------------------------------------- the person */
    const person = makeFigure(0x2c8a95, 0xc98e6a);
    scene.add(person.group);
    const haloM = new MeshBasicMaterial({
      color: 0xffb45e,
      transparent: true,
      opacity: 0.55,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const halo = new Mesh(new TorusGeometry(0.75, 0.035, 6, 40), haloM);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    person.group.add(halo);
    const waveM = haloM.clone();
    const wave = new Mesh(new TorusGeometry(1, 0.03, 6, 48), waveM);
    wave.rotation.x = -Math.PI / 2;
    scene.add(wave);

    // the walk, leg by leg: door → ladder → bicycle → office → beach
    const stops = [
      new Vector3(0, 0, 3.3),
      new Vector3(3.9, 0, 5.4),
      new Vector3(24.6, 0, 7.4),
      new Vector3(41.6, 0, 6),
      new Vector3(75.5, 0, 15.2),
    ];
    const via: [number, number][][] = [
      [[1.6, 4.9]],
      [
        [7.5, 7.3],
        [15, 7.7],
      ],
      [[33, 7.2]],
      [
        [52, 7.6],
        [61, 10.5],
        [68, 13.6],
      ],
    ];
    const legs = via.map((mid, i) => {
      const a = stops[i] ?? new Vector3();
      const b = stops[i + 1] ?? new Vector3();
      return new CatmullRomCurve3([a, ...mid.map(([x, z]) => new Vector3(x, 0, z)), b]);
    });
    // where the person looks while standing at each stop
    const watch = [0.35, 2.2, 1.75, 2.4, 0.35];

    /* ------------------------------------------------- 1. the ladder */
    const ladder = new Group();
    const rail = mat(0xb98a55, 0.7);
    ladder.add(box(0.08, 4.4, 0.08, rail, -0.26, 2.2, 0), box(0.08, 4.4, 0.08, rail, 0.26, 2.2, 0));
    for (let y = 0.35; y < 4.3; y += 0.42) ladder.add(box(0.52, 0.05, 0.07, rail, 0, y, 0));
    ladder.position.set(2.4, 0, 3.75);
    scene.add(ladder);
    const bucket = new Group();
    bucket.add(new Mesh(new CylinderGeometry(0.2, 0.16, 0.34, 12), mat(0xf5f5f0, 0.5)));
    const paintTop = new Mesh(new CircleGeometry(0.18, 12), mat(0x4fb0d9, 0.4));
    paintTop.rotation.x = -Math.PI / 2;
    paintTop.position.y = 0.16;
    bucket.add(paintTop);
    scene.add(bucket);
    const spill = new Mesh(new CircleGeometry(1, 20), mat(0x4fb0d9, 0.35));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(4.3, 0.04, 2.9);
    scene.add(spill);

    /* ------------------------------------------------ 2. the bicycle */
    const bike = new Group();
    const frameM = mat(0xe0603a, 0.45, 0.3);
    const tyre = mat(0x23252a, 0.9);
    const rod = (a: Vector3, b: Vector3, rad: number, m: Material) => {
      const d = b.clone().sub(a);
      const c = new Mesh(new CylinderGeometry(rad, rad, d.length(), 6), m);
      c.position.copy(a).add(b).multiplyScalar(0.5);
      c.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      return c;
    };
    const wheelG = new TorusGeometry(0.4, 0.05, 8, 24);
    const rearW = new Mesh(wheelG, tyre);
    rearW.position.set(-0.56, 0.42, 0);
    const frontW = new Group();
    frontW.add(new Mesh(wheelG, tyre));
    frontW.add(
      box(0.76, 0.03, 0.03, mat(0xcfd4da, 0.3, 0.8)),
      box(0.03, 0.76, 0.03, mat(0xcfd4da, 0.3, 0.8)),
    );
    frontW.position.set(0.56, 0.42, 0);
    bike.add(rearW, frontW);
    const R = new Vector3(-0.56, 0.42, 0);
    const F = new Vector3(0.56, 0.42, 0);
    const C = new Vector3(0, 0.4, 0);
    const S = new Vector3(-0.16, 1.0, 0);
    const H = new Vector3(0.42, 1.02, 0);
    bike.add(rod(R, C, 0.03, frameM), rod(C, S, 0.035, frameM), rod(S, R, 0.03, frameM));
    bike.add(rod(S, H, 0.035, frameM), rod(H, C, 0.04, frameM), rod(H, F, 0.03, frameM));
    bike.add(rod(new Vector3(0.44, 1.18, -0.3), new Vector3(0.44, 1.18, 0.3), 0.025, tyre));
    bike.add(box(0.32, 0.07, 0.16, tyre, -0.18, 1.06, 0));
    const bikeAt = new Vector3(26.6, 0, 8.7);
    scene.add(bike);
    const puddle = new Mesh(new CircleGeometry(1, 24), mat(0x9fd0e6, 0.08, 0.5));
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(1.7, 1.1, 1);
    puddle.position.set(27, 0.07, 9.1);
    scene.add(puddle);

    /* ---------------------------------------------- 3. the flowerpot */
    const pot = new Group();
    const clay = mat(0xc8673c, 0.85);
    const leaf = mat(0x4e9a48, 0.85);
    pot.add(new Mesh(new CylinderGeometry(0.28, 0.2, 0.42, 10), clay));
    const plant = new Mesh(new DodecahedronGeometry(0.36, 0), leaf);
    plant.position.y = 0.42;
    pot.add(plant);
    scene.add(pot);
    for (const x of [41.6, 44.4]) {
      const p2 = pot.clone();
      p2.position.set(x, 6.74, 3.3);
      scene.add(p2);
    }
    const potFrom = new Vector3(43, 6.74, 3.3);
    const potTo = new Vector3(42.3, 0.2, 4.1);
    const shards = Array.from({ length: 9 }, (_, i) => {
      const m = new Mesh(new TetrahedronGeometry(0.13 + (i % 3) * 0.04), i < 6 ? clay : leaf);
      const a = (i / 9) * Math.PI * 2 + 0.3;
      m.userData.dir = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(
        0.7 + (i % 4) * 0.25,
      );
      m.userData.h = 0.4 + (i % 3) * 0.25;
      scene.add(m);
      return m;
    });

    /* ----------------------------------------------- 4. the umbrella */
    const umbrella = new Group();
    const canopyM = mat(0xef6a4b, 0.7).clone();
    canopyM.side = DoubleSide;
    const canopy = new Mesh(new ConeGeometry(1.7, 0.7, 12, 1, true), canopyM);
    canopy.position.y = 2.35;
    umbrella.add(canopy, new Mesh(new CylinderGeometry(0.04, 0.04, 2.5, 6), mat(0xf4efe6, 0.6)));
    (umbrella.children[1] as Mesh).position.y = 1.2;
    const umbAt = new Vector3(79.4, 0, 12.9);
    scene.add(umbrella);
    const chair = new Group();
    const towelM = mat(0x3d8fbf, 0.9);
    chair.add(box(1.7, 0.08, 0.7, towelM, 0, 0.35, 0));
    const back = new Group();
    back.add(box(0.9, 0.08, 0.7, towelM, 0.45, 0, 0));
    back.position.set(-0.85, 0.35, 0);
    back.rotation.z = -2.3;
    chair.add(back);
    chair.position.set(78, 0, 11.4);
    scene.add(chair);
    const ball = new Mesh(new SphereGeometry(0.32, 12, 10), mat(0xffd23f, 0.5));
    scene.add(ball);
    const ballBand = new Mesh(new TorusGeometry(0.32, 0.05, 6, 16), mat(0xe2463a, 0.5));
    ball.add(ballBand);

    /* -------------------------------------------------------- particles */
    const splash = new Swarm(
      small ? 60 : 120,
      0.22,
      (p) => {
        const a = Math.random() * Math.PI * 2;
        const sp = 1 + Math.random() * 2.5;
        p.x = bike.position.x + 0.4;
        p.y = 0.1;
        p.z = bikeAt.z + 0.7;
        p.vx = Math.cos(a) * sp;
        p.vy = 2 + Math.random() * 3;
        p.vz = Math.sin(a) * sp;
        p.max = 0.8;
      },
      (age, out) => out.setRGB(0.75, 0.9, 1).multiplyScalar(1 - age),
      false,
      -12,
    );
    const soil = new Swarm(
      small ? 60 : 120,
      0.2,
      (p) => {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.6 + Math.random() * 2;
        p.x = potTo.x;
        p.y = 0.25;
        p.z = potTo.z;
        p.vx = Math.cos(a) * sp;
        p.vy = 1 + Math.random() * 2.5;
        p.vz = Math.sin(a) * sp;
        p.max = 1.1;
      },
      (_, out) => out.setRGB(0.36, 0.24, 0.15),
      false,
      -10,
    );
    const gust = new Swarm(
      small ? 90 : 200,
      0.16,
      (p) => {
        p.x = umbAt.x - 6 + Math.random() * 4;
        p.y = 0.1 + Math.random() * 1.2;
        p.z = umbAt.z - 4 + Math.random() * 8;
        p.vx = 6 + Math.random() * 3;
        p.vy = 0.3 + Math.random() * 0.6;
        p.vz = 2.5 + Math.random();
        p.max = 1.2;
      },
      (age, out) => out.setRGB(0.95, 0.86, 0.66).multiplyScalar(1 - age * 0.5),
      false,
    );
    scene.add(splash.points, soil.points, gust.points);

    /* ------------------------------------------- 5. the day's route */
    const route = new CatmullRomCurve3(
      legs.flatMap((l, i) => (i ? l.points.slice(1) : l.points)).map((v) => v.clone().setY(0.12)),
    );
    const tube = new TubeGeometry(route, 360, 0.34, 6, false);
    const trace = new Mesh(
      tube,
      new MeshBasicMaterial({ color: 0xff7a2e, transparent: true, opacity: 0.95 }),
    );
    scene.add(trace);
    const traceAll = tube.index?.count ?? 0;
    const pins = stops.slice(1).map((p) => {
      const ring = new Mesh(new TorusGeometry(1.8, 0.16, 6, 40), haloM);
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(p).setY(0.15);
      scene.add(ring);
      return ring;
    });

    /* ----------------------------------------------------- the light */
    const skies = [0xf8d3b0, 0xd4e7ee, 0xb7dcef, 0xf4dcb0, 0xf7b48b, 0xf09a86].map(
      (c) => new Color(c),
    );
    const sky = new Color();
    const sunCol = [0xffd2a0, 0xfff2dc, 0xffffff, 0xffe7bf, 0xffb27a, 0xff9466].map(
      (c) => new Color(c),
    );
    const colorAt = (list: Color[], s: number, out: Color) => {
      const i = Math.min(list.length - 2, Math.max(0, Math.floor(s)));
      const a = list[i] ?? list[0];
      const b = list[i + 1] ?? list[0];
      if (a && b) out.copy(a).lerp(b, Math.min(1, Math.max(0, s - i)));
      return out;
    };
    const bg = scene.background as Color;

    // Each key names the subject; `shift` moves it right (+) or left (-) of the frame centre,
    // away from the caption card. Phones keep the subject centred above the caption.
    const wide = !matchMedia('(max-width: 759px)').matches;
    const shot = (
      at: number,
      pos: [number, number, number],
      subj: [number, number, number],
      shift = 0,
    ): Key => {
      const d = new Vector3(subj[0] - pos[0], 0, subj[2] - pos[2]).normalize();
      const k = (wide ? shift : shift * 0.2) * -1;
      // phones: step back a little and aim lower, so the subject sits above the caption
      const far = wide || !shift ? 1 : 1.2;
      const p: [number, number, number] = [
        subj[0] + (pos[0] - subj[0]) * far,
        subj[1] + (pos[1] - subj[1]) * far,
        subj[2] + (pos[2] - subj[2]) * far,
      ];
      const y = subj[1] - (wide || !shift ? 0 : 1.1);
      return { at, pos: p, look: [subj[0] - d.z * k, y, subj[2] + d.x * k] };
    };
    const path = new Journey([
      shot(0, [-17, 12, 27], [5, 1.6, 2]),
      shot(0.45, [-5, 4.5, 14], [2.6, 1.4, 4.6]),
      shot(0.75, [8, 3.2, 13.5], [3.6, 1.9, 4.4], 1.2),
      shot(1, [10.5, 2.8, 12], [3.8, 1.9, 4.2], 2),
      shot(1.2, [10, 3.8, 3], [3.8, 1.4, 4.4], 1.4),
      shot(1.5, [6.5, 2.8, 10.5], [16, 1.4, 7.5]),
      shot(1.8, [19.5, 2.6, 4.6], [26, 0.8, 8.4], -1.5),
      shot(2, [22.5, 2.2, 15.5], [26, 0.8, 8.4], -2),
      shot(2.2, [31, 2.4, 13.5], [26, 0.8, 8.4], -1.5),
      shot(2.5, [27, 3, 9.6], [37, 1.5, 5.6]),
      shot(2.78, [37, 1.6, 12.5], [42.6, 3.6, 4.2], 1.5),
      shot(3, [48.5, 1.5, 12.5], [42.6, 3.4, 4.4], 2),
      shot(3.2, [50, 2.5, 9], [42.4, 1.8, 4.4], 1.5),
      shot(3.5, [52, 4.5, 15.5], [63, 1.5, 10]),
      shot(3.78, [69.5, 3.2, 21.5], [79.5, 2, 15], -1.5),
      shot(4, [75, 2.6, 25.5], [79.5, 2.2, 15.6], -2.2),
      shot(4.2, [85, 3, 24], [80, 1.8, 15], -1.5),
      shot(4.55, [70, 15, 36], [56, 1, 10]),
      shot(5, [30, 52, 74], [40, 0, 6]),
    ]);

    /** An accident in slow motion: falls to the middle, hangs while the caption is read. */
    const moment = (s: number, k: number) => {
      if (s <= k - 0.32) return 0;
      if (s < k - 0.08) return ((s - (k - 0.32)) / 0.24) * 0.5;
      if (s < k + 0.1) return 0.5 + ((s - (k - 0.08)) / 0.18) * 0.05;
      if (s < k + 0.3) return 0.55 + ((s - (k + 0.1)) / 0.2) * 0.45;
      return 1;
    };
    const tmp = new Vector3();
    const tan = new Vector3();
    let last = 0;
    let spin = 0;

    return ({ s, t, dt }) => {
      path.apply(camera, s);
      const still = [1, 2, 3, 4].some((k) => s > k - 0.08 && s < k + 0.1);
      const pdt = still ? dt * 0.04 : dt;

      /* light: morning → noon → evening */
      colorAt(skies, s, sky);
      bg.copy(sky);
      scene.fog?.color.copy(sky);
      colorAt(sunCol, s, key.color);
      const sunA = lerp(-1.1, 1.25, s / 5);
      key.position.set(Math.sin(sunA) * 60, Math.cos(sunA) * 46 + 6, 24);
      key.intensity = 1.7 - seg(s, 3.6, 5) * 0.5;
      hemi.intensity = 1.15 - seg(s, 3.8, 5) * 0.3;
      const night = seg(s, 3.9, 4.8);
      nightGlass.forEach((m) => (m.emissiveIntensity = 0.12 + night * 1.5));
      officeGlow.emissiveIntensity = 0.1 + night * 0.9;

      /* the person: stands at each stop, walks between them */
      let leg = -1;
      let along = 0;
      for (let k = 0; k < 4; k++) {
        const a = k === 0 ? 0.05 : k + 0.32;
        const b = k === 0 ? 0.55 : k + 0.66;
        if (s >= a && s <= b) {
          leg = k;
          along = (s - a) / (b - a);
        }
      }
      if (leg >= 0) {
        const curve = legs[leg];
        if (curve) {
          const u = along * along * (3 - 2 * along);
          curve.getPointAt(u, tmp);
          curve.getTangentAt(u, tan);
          person.group.position.copy(tmp);
          person.group.rotation.y = -Math.atan2(tan.z, tan.x);
          person.walk(t * 8, 0.55 * Math.min(1, Math.sin(along * Math.PI) * 4));
        }
      } else {
        const k = s < 0.05 ? 0 : Math.min(4, Math.round(s));
        const at = stops[k] ?? stops[0];
        if (at) person.group.position.copy(at);
        // a small step back once the moment is over
        const back = k > 0 ? seg(s, k + 0.1, k + 0.25) * 0.45 : 0;
        const yaw = watch[k] ?? 0;
        person.group.position.x -= Math.cos(yaw) * back;
        person.group.position.z += Math.sin(yaw) * back;
        person.group.rotation.y = yaw;
        person.walk(t * 6, back > 0 && back < 0.44 ? 0.3 : 0);
      }
      // a warm ring spreads from the person after each moment
      let w = 0;
      for (let k = 1; k <= 4; k++)
        w = Math.max(w, s > k + 0.25 && s < k + 0.7 ? (s - k - 0.25) / 0.45 : 0);
      wave.visible = w > 0;
      wave.position.copy(person.group.position).setY(0.06);
      wave.scale.setScalar(0.8 + w * 5);
      waveM.opacity = 0.7 * (1 - w);
      haloM.opacity = 0.35 + 0.25 * Math.sin(t * 2.4);

      /* 1: the ladder tips over, the paint bucket falls and spills */
      const m1 = moment(s, 1);
      const fall = 1 - (1 - m1) ** 1.7;
      ladder.rotation.set(-0.27 * (1 - m1), 0, -1.53 * fall);
      bucket.position.set(2.45 + 1.9 * m1, Math.max(0.17, 4.05 - 3.9 * fall), 2.85 + 0.1 * m1);
      bucket.rotation.z = -m1 * 1.57;
      spill.scale.setScalar(Math.max(0.001, seg(s, 1.28, 1.6) * 0.9));
      spill.visible = s > 1.28;

      /* 2: the bicycle slips on the puddle and slides */
      const m2 = moment(s, 2);
      bike.position.set(bikeAt.x + m2 * 1.1, 0, bikeAt.z + m2 * 0.35);
      bike.rotation.set(-0.12 + 1.55 * m2, 0, 0);
      if (s > 2.1) spin += dt * (s > 2.3 ? 3 : 9);
      frontW.rotation.z = -spin;
      rearW.rotation.z = -spin * 0.4;
      if (s >= 2.28 && last < 2.28) splash.burst(small ? 50 : 100);

      /* 3: the pot slides off the balcony, falls and breaks */
      const m3 = moment(s, 3);
      const off = seg(m3, 0, 0.12);
      const drop = Math.max(0, (m3 - 0.08) / 0.92);
      pot.visible = m3 < 1;
      pot.position.set(
        lerp(potFrom.x, potTo.x, drop),
        lerp(potFrom.y, potTo.y, drop ** 1.25),
        lerp(potFrom.z, potTo.z, drop) + off * 0.5,
      );
      pot.rotation.set(off * 0.6 + drop * 1.6, 0, drop * 2.4);
      const q = seg(s, 3.3, 3.52);
      shards.forEach((m) => {
        m.visible = s > 3.3;
        const d = m.userData.dir as Vector3;
        const h = m.userData.h as number;
        m.position.set(potTo.x + d.x * q, 0.1 + Math.sin(Math.PI * q) * h, potTo.z + d.z * q);
        m.rotation.set(q * 5, q * 3, 0);
      });
      if (s >= 3.3 && last < 3.3) soil.burst(small ? 50 : 100);

      /* 4: a gust lifts the umbrella and rolls the ball */
      const m4 = moment(s, 4);
      umbrella.position.set(
        umbAt.x + m4 * 4.6,
        Math.sin(Math.PI * m4) * 3.2 + m4 * 0.25,
        umbAt.z + m4 * 6.4,
      );
      umbrella.rotation.set(0.15 + m4 * Math.PI * 2.4, m4 * 1.5, m4 * 1.2);
      back.rotation.z = lerp(-2.3, -3.1, seg(m4, 0.2, 0.5));
      ball.position.set(80.5 + m4 * 5.5, 0.32, 11 + m4 * 4);
      ball.rotation.set(0, 0, -m4 * 17);
      gust.rate = (s > 3.65 && s < 4.35 ? 1 : 0) * (small ? 70 : 160);
      sea.update(t, 0.05, 0.06);

      /* 5: the route of the day lights up */
      const glow = seg(s, 4.35, 4.95);
      trace.visible = glow > 0.001;
      tube.setDrawRange(0, Math.floor((traceAll * glow) / 36) * 36);
      pins.forEach((p, i) => {
        p.scale.setScalar(Math.max(0.001, seg(glow, 0.15 + i * 0.22, 0.32 + i * 0.22)));
      });

      splash.update(pdt);
      soil.update(pdt);
      gust.update(pdt);
      last = s;
    };
  });

export default init;
