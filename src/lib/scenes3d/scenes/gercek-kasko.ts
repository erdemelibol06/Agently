/**
 * Kasko, realistic night take ("Gerçek Gece"): the Gece Kavşağı story with real car and person
 * models, photographed wet asphalt, lit apartment blocks, street lamps and glow.
 * Stations: 0 opening, 1 collision, 2 fire, 3 theft, 4 flood and hail, 5 closing.
 */
import {
  BackSide,
  BufferAttribute,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type PointsMaterial,
  SphereGeometry,
  SpotLight,
} from 'three';
import type { SceneInit } from '../core';
import {
  box,
  bump,
  flicker,
  Journey,
  type Key,
  lerp,
  makeFire,
  makeRain,
  makeShield,
  makeSmoke,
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
  modelBase,
  nightEnvironment,
  puddles,
  realCar,
  realPerson,
  streetLamp,
  trafficLight,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import { cinema } from '../sinema/run';

/** Night sky: deep blue overhead, city glow at the horizon. */
function sky(): Mesh {
  const g = new SphereGeometry(320, 24, 12);
  const pos = g.getAttribute('position');
  const top = new Color(0x05070d);
  const mid = new Color(0x111a2e);
  const low = new Color(0x3a2c2a);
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

/** Flood water: smooth, glossy, rippling; normals follow the waves. */
class Flood {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly base: Float32Array;
  constructor(w: number, d: number) {
    const g = new PlaneGeometry(w, d, 36, 48);
    g.rotateX(-Math.PI / 2);
    this.base = Float32Array.from(g.getAttribute('position').array);
    this.mesh = new Mesh(
      g,
      new MeshStandardMaterial({
        color: 0x3d5256,
        roughness: 0.04,
        metalness: 0.2,
        transparent: true,
        opacity: 0.9,
      }),
    );
  }
  update(t: number, level: number) {
    const a = this.mesh.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const x = this.base[i * 3] ?? 0;
      const z = this.base[i * 3 + 2] ?? 0;
      a.setY(i, Math.sin(x * 1.3 + t * 1.9) * 0.035 + Math.cos(z * 1.7 - t * 1.4) * 0.03);
    }
    a.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.position.y = level;
    this.mesh.visible = level > -0.05;
  }
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-kasko');
  return cinema(env, { bg: 0x070b14, fog: [70, 230], exposure: 1.05, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    nightEnvironment(world, 0.16);
    addBloom(world, small ? 0.6 : 0.8, 0.45, 0.85);
    const mirror = !small;
    if (mirror) addWetMirror(world, 260);
    scene.add(sky());

    // moonlight and the city's sky glow
    const moon = new DirectionalLight(0x8aa2d8, 0.35);
    moon.position.set(-60, 90, 40);
    scene.add(moon, new HemisphereLight(0x52648c, 0x0b0a0a, 0.55));

    /* ---------------------------------------------------------- streets */
    const road = new Mesh(new PlaneGeometry(260, 260), asphalt(BASE, 34, mirror));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    scene.add(road);
    const paint = new MeshStandardMaterial({ color: 0xc9c5b8, roughness: 0.55 });
    for (let i = -3; i <= 3; i++) {
      scene.add(box(0.6, 0.02, 2.6, paint, i * 1.25, 0.03, 7.3));
      scene.add(box(0.6, 0.02, 2.6, paint, i * 1.25, 0.03, -7.3));
      scene.add(box(2.6, 0.02, 0.6, paint, 7.3, 0.03, i * 1.25));
      scene.add(box(2.6, 0.02, 0.6, paint, -7.3, 0.03, i * 1.25));
    }
    for (let x = -120; x < 120; x += 7) {
      if (Math.abs(x) < 10) continue;
      scene.add(box(3, 0.02, 0.14, paint, x, 0.028, 0));
      scene.add(box(0.14, 0.02, 3, paint, 0, 0.028, x));
    }
    // pavements: a strip of interlocking pavers between the kerb and the building fronts;
    // behind them the asphalt reads as yards and parking lots
    const paveX = pavers(BASE, 124, 3.9);
    const paveZ = pavers(BASE, 3.9, 124);
    const kerb = worn(BASE, 124.6, 0.6, 0xa4a4a2);
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      scene.add(box(124, 0.16, 3.9, paveX, x * 69, 0.08, z * 8.8));
      scene.add(box(3.9, 0.16, 124, paveZ, x * 8.8, 0.08, z * 69));
      scene.add(box(124.6, 0.18, 0.3, kerb, x * 69, 0.09, z * 6.85));
      scene.add(box(0.3, 0.18, 124.6, kerb, x * 6.85, 0.09, z * 69));
    }
    scene.add(puddles(small ? 10 : 18, [0, 0, 60, 12], 3));
    scene.add(puddles(small ? 6 : 12, [0, -30, 12, 50], 9));

    const KEYS: Key[] = [
      { at: 0, pos: [-50, 28, 44], look: [0, 0, -8] },
      { at: 0.5, pos: [-26, 10, 22], look: [-4, 1, 2] },
      { at: 1, pos: [-8.5, 2.6, 10.5], look: [0, 0.9, 1.8] },
      { at: 1.5, pos: [10, 5, 9], look: [10, 1, -6] },
      { at: 2, pos: [20, 3.2, -4.5], look: [28.5, 1.4, -14] },
      { at: 2.5, pos: [4, 7, -18], look: [-14, 1.2, -22] },
      { at: 3, pos: [-17, 2.6, -18.5], look: [-26, 1, -22] },
      { at: 3.5, pos: [-5, 8, -31], look: [0, 0.6, -42] },
      { at: 4, pos: [-4.5, 3.6, -33.5], look: [0, 0.6, -42] },
      { at: 4.5, pos: [-16, 22, -8], look: [0, 0, -20] },
      { at: 5, pos: [-44, 50, 18], look: [0, 0, -18] },
    ];
    const path = new Journey(KEYS);

    /* ---------------------------------------------------------- blocks */
    // a block never stands where the camera flies (keys and the halfway points between them)
    const route = KEYS.flatMap((k, n) => {
      const nx = KEYS[n + 1];
      const mid = nx
        ? [[(k.pos[0] + nx.pos[0]) / 2, (k.pos[1] + nx.pos[1]) / 2, (k.pos[2] + nx.pos[2]) / 2]]
        : [];
      return [k.pos, ...mid] as [number, number, number][];
    });
    const inTheWay = (x: number, z: number, w: number, d: number, h: number) =>
      route.some(
        ([px, py, pz]) =>
          Math.abs(px - x) < w / 2 + 5 && Math.abs(pz - z) < d / 2 + 5 && py < h + 4,
      );
    // keep the fire lot, the alley and the underpass open (footprint overlap, metres)
    const OPEN = [
      [16, 42, -26, -6],
      [-42, -10, -34, -10],
      [-18, 18, -62, -24],
    ] as const;
    const open = (x0: number, x1: number, z0: number, z1: number) =>
      OPEN.some(([a, b, c, d]) => x0 < b && x1 > a && z0 < d && z1 > c);
    const r = rng(23);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    const reach = small ? 46 : 64;
    let style = 0;
    // rows of attached apartment blocks along both avenues, fronts 10 m from the centre line
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const low = sx < 0 && sz > 0; // the camera's side: low-rise so the opening shot sees the crossing
      for (const along of ['x', 'z'] as const) {
        let at = along === 'x' ? 10 : 25;
        while (at < 120) {
          const nw = 3 + Math.floor(r() * 3);
          const nd = 4 + Math.floor(r() * 2);
          const floors = low ? 3 + Math.floor(r() * 2) : 4 + Math.floor(r() * 5);
          const w = nw * 3;
          const d = nd * 3;
          const c = at + w / 2;
          const x = along === 'x' ? sx * c : sx * (10 + d / 2);
          const z = along === 'x' ? sz * (10 + d / 2) : sz * c;
          const fx = along === 'x' ? w : d;
          const fz = along === 'x' ? d : w;
          at += w;
          if (open(x - fx / 2, x + fx / 2, z - fz / 2, z + fz / 2)) continue;
          if (inTheWay(x, z, fx, fz, floors * 3)) {
            at += 3; // a side street
            continue;
          }
          const spec = {
            x,
            z,
            nx: fx / 3,
            nz: fz / 3,
            floors: at - w < reach ? floors : floors + 2,
            style: style++,
          };
          (at - w < reach ? near : far).push(spec);
        }
      }
      // a taller second row behind, seen over the roofs
      for (let k = 0; k < 4; k++) {
        const x = sx * (34 + k * 22);
        const z = sz * (40 + r() * 20);
        if (!open(x - 9, x + 9, z - 9, z + 9) && !inTheWay(x, z, 18, 18, 36))
          far.push({ x, z, nx: 6, nz: 6, floors: 9 + Math.floor(r() * 5), style: style++ });
      }
    }
    // the alley: a narrow block on the avenue and the back of the next street
    near.push(
      { x: -27, z: -13, nx: 10, nz: 2, floors: 5, style: 2 },
      { x: -30, z: -33, nx: 8, nz: 2, floors: 6, style: 4 },
    );
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, world.renderer, near, far, sees);
    blocks.position.y = 0.16;
    scene.add(blocks);

    /* ---------------------------------------------------------- lamps */
    for (const [x, z, ry] of [
      [-10, 8.2, -Math.PI / 2],
      [10, -8.2, Math.PI / 2],
      [-34, 8.2, -Math.PI / 2],
      [34, -8.2, Math.PI / 2],
      [8.2, 30, Math.PI],
      [-8.2, -28, 0],
      [21, -8.2, Math.PI / 2],
      [-21, -8.2, Math.PI / 2],
    ] as const) {
      const l = streetLamp();
      l.position.set(x, 0.16, z);
      l.rotation.y = ry;
      scene.add(l);
    }
    for (const [x, z] of [
      [-10, 8.2],
      [10, -8.2],
      [-21, -8.2],
      [21, -8.2],
    ] as const) {
      const l = new PointLight(0xffd29a, 70, 30, 1.6);
      l.position.set(x + (x < 0 ? 1.5 : -1.5), 7.2, z + (z > 0 ? -1.5 : 1.5));
      scene.add(l);
    }
    const signals = [
      [-7.6, 7.6],
      [7.6, -7.6],
    ].map(([x, z], i) => {
      const s = trafficLight();
      s.group.position.set(x ?? 0, 0.16, z ?? 0);
      s.group.rotation.y = i === 0 ? 0 : Math.PI;
      scene.add(s.group);
      return s;
    });

    /* ---------------------------------------------- parked cars along the kerbs */
    for (const [m, x, z, ry] of [
      ['minivan', -26, 5.2, 0],
      ['pickup', 40, -5.2, Math.PI],
      ['sedan', 52, 5.2, 0],
      ['hatchback', -5.2, 34, Math.PI / 2],
      ['wagon', 5.2, 46, -Math.PI / 2],
    ] as const) {
      const c = realCar(BASE, m);
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
    }

    /* ---------------------------------------------- 1. the collision */
    // A drives +x in the near lane, B drives -z; A's nose meets B's side at the crossing.
    const carA = realCar(BASE, 'sedan', true);
    const carB = realCar(BASE, 'hatchback', true);
    carA.group.position.set(-40, 0, 2.2);
    carB.group.rotation.y = Math.PI / 2;
    scene.add(carA.group, carB.group);
    const hit = new Vector3(-1.05, 0.75, 2.2);
    const sparks = makeSparks(() => hit, small ? 110 : 220);
    const shards = makeSparks(() => hit, small ? 50 : 100, 0xbfe4ff);
    const steam = makeSmoke(new Vector3(-1.2, 1, 2.2), small ? 30 : 60, 0x9a9ea6);
    scene.add(sparks.points, shards.points, steam.points);
    let crashed = false;

    /* ---------------------------------------------- 2. the fire */
    const fireAt = new Vector3(28, 0, -14);
    const carF = realCar(BASE, 'suv');
    carF.group.position.copy(fireAt);
    carF.group.rotation.y = 0.18;
    scene.add(carF.group);
    const flames = makeFire(
      new Vector3(fireAt.x + 1.3, 1.0, fireAt.z - 0.2),
      1.9,
      1.5,
      small ? 140 : 240,
      small ? 0.95 : 0.85,
    );
    const core = makeFire(
      new Vector3(fireAt.x + 1.5, 0.9, fireAt.z - 0.2),
      1.1,
      0.9,
      small ? 50 : 90,
      0.5,
    );
    const smoke = makeSmoke(new Vector3(fireAt.x + 1.2, 2.6, fireAt.z), small ? 70 : 140, 0x262626);
    scene.add(flames.points, core.points, smoke.points);
    const fireLight = new PointLight(0xff6a1a, 0, 34, 1.3);
    fireLight.position.set(fireAt.x + 1.4, 2.4, fireAt.z + 1.2);
    const fireGlow = glow(0xff7a2a, 3.5, 0.7);
    fireGlow.position.set(fireAt.x + 1.4, 1.6, fireAt.z);
    scene.add(fireLight, fireGlow);

    /* ---------------------------------------------- 3. the theft attempt */
    const alley = new Vector3(-26, 0, -22);
    const carT = realCar(BASE, 'wagon');
    carT.group.position.copy(alley);
    scene.add(carT.group);
    const thief = realPerson(BASE, 'insan', 0.42);
    scene.add(thief.group);
    const torch = new SpotLight(0xfff2cf, 0, 9, 0.35, 0.5, 2);
    torch.position.set(0.35, 1.25, 0.25);
    torch.target.position.set(2.4, 0.6, -0.2);
    thief.group.add(torch, torch.target);
    const torchSpot = glow(0xfff2cf, 0.25, 3);
    torchSpot.position.set(0.4, 1.25, 0.25);
    thief.group.add(torchSpot);
    const alleyLamp = new PointLight(0xffd8a0, 60, 24, 1.4);
    alleyLamp.position.set(-21, 6.5, -19.5);
    const alleyGlow = glow(0xffd8a0, 1.6, 1.6);
    alleyGlow.position.copy(alleyLamp.position);
    const alarm = new PointLight(0xffa21a, 0, 20, 1.5);
    alarm.position.set(alley.x, 2.4, alley.z + 1.5);
    scene.add(alleyLamp, alleyGlow, alarm);

    /* ---------------------------------------------- 4. flood and hail */
    const pit = new Vector3(0, 0, -42);
    const carW = realCar(BASE, 'compact');
    carW.group.position.copy(pit);
    carW.group.rotation.y = Math.PI / 2;
    scene.add(carW.group);
    const wallM = worn(BASE, 20, 7, 0x8a8a88);
    scene.add(
      box(2, 7, 20, wallM, -7.5, 3.5, pit.z - 2),
      box(2, 7, 20, wallM, 7.5, 3.5, pit.z - 2),
    );
    const deck = new Group();
    deck.add(box(17, 1.4, 6, wallM, 0, 7.4, pit.z - 8));
    deck.add(box(17, 0.6, 0.3, kerb, 0, 8.4, pit.z - 5.1));
    scene.add(deck);
    // tunnel lamps under the deck and street lamps on both banks light the water
    for (const [x, y, z, c] of [
      [-5.5, 5.9, pit.z - 6, 0xcfe0ff],
      [5.5, 5.9, pit.z - 6, 0xcfe0ff],
      [-9.5, 7.6, pit.z + 6, 0xffd29a],
      [9.5, 7.6, pit.z + 4, 0xffd29a],
    ] as const) {
      const l = new PointLight(c, 26, 20, 1.5);
      l.position.set(x, y, z);
      scene.add(l);
    }
    const water = new Flood(13, 24);
    water.mesh.position.copy(pit);
    scene.add(water.mesh);
    const hail = makeRain(() => pit, small ? 320 : 760, true);
    // real hailstones are small: keep them from fogging the lens near the camera
    const stones = hail.points.material as PointsMaterial;
    stones.size = 0.13;
    stones.color.setScalar(0.75);
    scene.add(hail.points);

    /* ---------------------------------------------- 5. shields */
    const insured = [carA, carB, carF, carT, carW];
    const shields = insured.map(() => {
      const d = makeShield(3.9, 0xffc15e);
      d.scale.setScalar(0.001);
      scene.add(d);
      return d;
    });

    let last = 0;
    return ({ s, t, dt }) => {
      path.apply(camera, s);

      /* signals: green for A until it runs the crossing, then all red */
      signals.forEach((g, i) => {
        g.set(s < 0.95 && i === 0 ? 2 : 0);
      });

      /* 1: drive in with lights on, impact at s = 0.95, then the cars settle */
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
      carA.lights(true, s < 0.95);
      carB.lights(true, s < 0.95);
      if (s >= 0.95 && last < 0.95 && !crashed) {
        sparks.burst(small ? 90 : 180);
        shards.burst(small ? 40 : 80);
        crashed = true;
      }
      if (s < 0.9) crashed = false;
      steam.rate = bump(s, 0.95, 1.05, 1.6, 2.2) * (small ? 8 : 16);
      const hazard = s > 0.95 && s < 2.6 && Math.sin(t * 9) > 0;
      carA.blink(hazard);
      carB.blink(hazard);

      /* 2: the parked car catches fire and burns out */
      const burn = bump(s, 1.35, 1.8, 2.55, 3);
      flames.rate = burn * (small ? 140 : 240);
      core.rate = burn * (small ? 50 : 90);
      smoke.rate = burn * (small ? 20 : 40);
      flicker(fireLight, t, burn * 110, 0.45);
      fireGlow.visible = burn > 0.02;
      fireGlow.scale.setScalar(3.5 + Math.sin(t * 13) * 0.4);
      carF.burn(seg(s, 1.6, 2.3) * (s < 4.8 ? 1 : 0));

      /* 3: the thief walks in, tries the door, the alarm goes off and he runs */
      const come = seg(s, 2.3, 2.85);
      const run = seg(s, 3.1, 3.6);
      thief.group.visible = s > 2.2 && s < 3.7;
      thief.group.position.set(lerp(-40, -25.4, come) + run * -14, 0.16, alley.z + 1.5 + run * 0.4);
      thief.group.rotation.y = run > 0 ? Math.PI : 0;
      const moving = come < 1 || run > 0;
      thief.walk(dt, moving ? (run > 0 ? 1.9 : 1) : 0);
      const trying = bump(s, 2.8, 2.9, 3.0, 3.1);
      thief.group.position.x += Math.sin(t * 18) * 0.03 * trying;
      const torchOn = s > 2.3 && s < 3.15;
      torch.intensity = torchOn ? 40 : 0;
      torchSpot.visible = torchOn;
      const ringing = s > 3.02 && s < 3.9;
      const pulse = ringing && Math.sin(t * 12) > 0;
      alarm.intensity = pulse ? 70 : 0;
      carT.blink(pulse);
      carT.lights(pulse);

      /* 4: water rises in the underpass while hail falls */
      water.update(t, lerp(-0.2, 0.9, seg(s, 3.35, 3.95)) - lerp(0, 1.2, seg(s, 4.5, 4.9)));
      // the stranded car's hazard lights blink above the water
      carW.blink(s > 3.5 && s < 4.6 && Math.sin(t * 7) > 0);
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
      steam.update(dt);
      flames.update(dt);
      core.update(dt);
      smoke.update(dt);
      hail.update(dt);
      last = s;
    };
  });
};

export default init;
