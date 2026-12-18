/**
 * İMM, realistic dawn take ("Gerçek Limit"): the Limit Seviyesi story on a city avenue with real
 * car, bus, ambulance and person models, photographed asphalt and pavers, the facade-kit blocks
 * and a low sun. A chain collision at the bus stop: your car → a sedan → a sports car → a city
 * bus. Two glass gauges on the median show the damage like a water level: when it passes the
 * coral line (the trafik limit) the part above turns coral (left to you) → İMM fills it in its
 * own blue → the bus passengers and the ambulance: the bodily gauge, again topped up by İMM.
 * Stations: 0 opening, 1 chain collision, 2 limit reached, 3 İMM above, 4 bodily, 5 closing.
 */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  type PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from 'three';
import type { SceneInit } from '../core';
import { box, bump, Journey, lerp, makeSparks, PointLight, rng, seg, Vector3 } from '../sinema/kit';
import {
  addBloom,
  asphalt,
  glow,
  modelBase,
  nightEnvironment,
  realCar,
  realPerson,
  streetLamp,
  trafficLight,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import { shards } from '../sinema/esya';
import { cinema } from '../sinema/run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  /** What the shot is about. */
  subj: P3;
  /** Screen side for the subject on wide screens (+1 right, -1 left), away from the caption. */
  side?: number;
  /** Tall screens only: a different position and subject, e.g. to keep big cars small. */
  tall?: { pos: P3; subj: P3 };
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away and higher up, above the caption at the bottom.
 */
function framed(shots: Shot[], amount = 0.25) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number, isTall: boolean) =>
    shots.map((sh) => {
      const own = isTall ? sh.tall : undefined;
      const q = new Vector3(...(own?.subj ?? sh.subj));
      const p = new Vector3(...(own?.pos ?? sh.pos));
      if (!own) p.sub(q).multiplyScalar(pull).add(q);
      // low shots stay on the avenue: never inside the row of blocks behind the pavement
      if (p.y < 26) p.z = Math.max(p.z, -12.9);
      const d = q.clone().sub(p);
      const right = d.clone().normalize().cross(up).normalize();
      const look = q
        .clone()
        .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
        .addScaledVector(up, -d.length() * lift);
      return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
    });
  const wideKeys = make(amount, 1, 0, false);
  const tallKeys = make(0, 1.12, 0.1, true);
  const wide = new Journey(wideKeys);
  const tall = new Journey(tallKeys);
  return {
    keys: [...wideKeys, ...tallKeys],
    apply(camera: PerspectiveCamera, s: number) {
      (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
    },
  };
}

/** Low morning sun along the avenue. */
const SUN = new Vector3(0.84, 0.2, -0.5).normalize();

/** Dawn sky: soft blue overhead, peach at the horizon, warmest around the sun. */
function sky(): Mesh {
  const R = 320;
  const g = new SphereGeometry(R, 32, 16);
  const pos = g.getAttribute('position');
  const top = new Color(0x5f7fb8);
  const mid = new Color(0xb9b3cf);
  const low = new Color(0xf0c6a4);
  const sun = new Color(0xffd9a6);
  const c = new Float32Array(pos.count * 3);
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).divideScalar(R);
    const y = v.y;
    const col =
      y > 0.12
        ? mid.clone().lerp(top, Math.min(1, (y - 0.12) / 0.6))
        : low.clone().lerp(mid, Math.max(0, y + 0.05) / 0.17);
    col.lerp(sun, Math.pow(Math.max(0, v.dot(SUN)), 6) * 0.75);
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return new Mesh(
    g,
    new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }),
  );
}

/** A word in the scene (gauge names, limits): a rounded tag that always faces the camera. */
function tag(text: string, ink: string, bg: string, height: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const draw = () => {
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 512, 128);
    g.font = '800 54px "Inter Tight", Arial, sans-serif';
    const w = Math.min(500, g.measureText(text).width + 60);
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect((512 - w) / 2, 26, w, 76, 38);
    g.fill();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66);
    tex.needsUpdate = true;
  };
  draw();
  void document.fonts.load('800 54px "Inter Tight"').then(draw, () => undefined);
  // a touch under white: the glow pass leaves the letters sharp
  const sp = new Sprite(
    new SpriteMaterial({
      map: tex,
      color: 0xd8d8d8,
      transparent: true,
      depthWrite: false,
      // a label is an overlay: the glass column never hides part of it
      depthTest: false,
      fog: false,
    }),
  );
  sp.scale.set(height * 4, height, 1);
  return sp;
}

/* ---------------------------------------------------------------- gauges */

const GW = 2.0;
const GH = 12;
const LIMIT = 5.5;
const IMM_TOP = LIMIT + 5;
const PLINTH = 0.5;
const SLATE = new Color(0x56709a);
const CORAL = new Color(0xe0574a);
const INDIGO = new Color(0x3d4ee0);

/** A thin glowing frame around the column at height y. */
function ring(color: number, strength: number): Group {
  const g = new Group();
  const m = new MeshBasicMaterial({
    color: new Color(color).multiplyScalar(strength),
    toneMapped: false,
  });
  const o = GW / 2 + 0.05;
  for (const [w, d, x, z] of [
    [GW + 0.16, 0.07, 0, o],
    [GW + 0.16, 0.07, 0, -o],
    [0.07, GW + 0.16, o, 0],
    [0.07, GW + 0.16, -o, 0],
  ] as const)
    g.add(box(w, 0.09, d, m, x, 0, z));
  return g;
}

interface Gauge {
  group: Group;
  limit: Group;
  cap: Group;
  label: Sprite;
  set: (level: number, over: Color) => void;
}

/** A glass column on a concrete plinth: below the coral line the trafik limit. */
function gauge(base: string, name: string): Gauge {
  const group = new Group();
  const plinth = box(GW + 0.7, PLINTH, GW + 0.7, worn(base, GW + 0.7, PLINTH, 0xb9b4ac));
  plinth.position.y = PLINTH / 2;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  const shell = new BoxGeometry(GW, GH, GW);
  const glass = new Mesh(
    shell,
    new MeshStandardMaterial({
      color: 0xf4f8ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
    }),
  );
  glass.position.y = PLINTH + GH / 2;
  const edges = new LineSegments(
    new EdgesGeometry(shell),
    new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }),
  );
  edges.position.copy(glass.position);
  // level marks every metre on the front face
  const tick = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
  for (let y = 1; y < GH; y++)
    group.add(box(y % 5 ? 0.18 : 0.36, 0.025, 0.01, tick, -GW / 2 + 0.12, PLINTH + y, GW / 2));
  const fill = (c: Color) =>
    new MeshStandardMaterial({
      color: c,
      roughness: 0.3,
      metalness: 0,
      transparent: true,
      opacity: 0.88,
      emissive: c,
      emissiveIntensity: 0.18,
    });
  const lowMat = fill(SLATE);
  const highMat = fill(CORAL);
  const unit = new BoxGeometry(GW - 0.12, 1, GW - 0.12);
  unit.translate(0, 0.5, 0);
  const low = new Mesh(unit, lowMat);
  const high = new Mesh(unit, highMat);
  low.position.y = PLINTH;
  high.position.y = PLINTH + LIMIT;
  const limit = ring(0xff5a48, 1.25);
  limit.position.y = PLINTH + LIMIT;
  const cap = ring(0x6d7bff, 1.25);
  cap.position.y = PLINTH + IMM_TOP;
  cap.scale.setScalar(0.001);
  const label = tag(name, '#19152e', 'rgba(255,250,246,0.92)', 0.9);
  label.position.set(0, PLINTH + 1.0, -GW / 2 - 0.9);
  label.renderOrder = 3;
  group.add(plinth, low, high, glass, edges, limit, cap, label);
  return {
    group,
    limit,
    cap,
    label,
    set(level, over) {
      const l = Math.max(0.001, Math.min(level, LIMIT));
      const h = Math.max(0, level - LIMIT);
      low.scale.y = l;
      low.visible = level > 0.02;
      high.scale.y = Math.max(0.001, h);
      high.visible = h > 0.02;
      highMat.color.copy(over);
      highMat.emissive.copy(over);
    },
  };
}

/** A warning triangle on its little stand, facing -x (towards traffic behind the crash). */
function warningTriangle(): Group {
  const g = new Group();
  const red = new MeshStandardMaterial({
    color: 0xd8261c,
    roughness: 0.35,
    emissive: 0x5a0804,
    emissiveIntensity: 0.6,
  });
  const frame = new Mesh(new TorusGeometry(0.26, 0.035, 4, 3), red);
  frame.rotation.set(0, Math.PI / 2, Math.PI / 2);
  frame.position.y = 0.2;
  const leg = new MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.6 });
  g.add(frame, box(0.03, 0.02, 0.36, leg, 0, 0.01, 0), box(0.2, 0.02, 0.03, leg, 0, 0.01, 0));
  return g;
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-imm');
  return cinema(env, { bg: 0xe7bf9f, fog: [110, 360], exposure: 0.95, fov: 40 }, (world) => {
    const { scene, camera, small, renderer } = world;
    nightEnvironment(world, 0.55);
    // daylight: only real light sources (lamps, beacons, sparks) are bright enough to glow
    addBloom(world, small ? 0.3 : 0.35, 0.4, 1.7);
    const sky0 = sky();
    scene.add(sky0);
    // the low sun: a soft disc and halo at the end of the avenue
    const sunDisc = glow(0xffe2b0, 34, 1.15);
    sunDisc.material.fog = false;
    sunDisc.position.copy(SUN).multiplyScalar(300);
    sky0.add(sunDisc);

    const sun = new DirectionalLight(0xffbd85, 3.1);
    sun.position
      .copy(SUN)
      .multiplyScalar(80)
      .add(new Vector3(6, 0, -3));
    sun.target.position.set(6, 0, -3);
    scene.add(sun, sun.target, new HemisphereLight(0xaab8dc, 0x5a4636, 0.8));
    if (!small) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const sc = sun.shadow.camera;
      sc.left = -38;
      sc.right = 38;
      sc.top = 30;
      sc.bottom = -30;
      sc.near = 20;
      sc.far = 160;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.03;
    }

    /* ------------------------------------------------------------ the avenue */
    // eastbound lanes z -8.5..-1.5, a raised median, westbound z 1.5..8.5
    const LANE = -6.4;
    const road = new Mesh(new PlaneGeometry(320, 320), asphalt(BASE, 42, false));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    road.receiveShadow = true;
    scene.add(road);
    const paint = new MeshStandardMaterial({ color: 0xb4b0a6, roughness: 0.75 });
    for (let x = -150; x < 150; x += 9) {
      if (x > 28 && x < 42) continue;
      scene.add(box(4.5, 0.02, 0.14, paint, x, 0.025, -5));
      scene.add(box(4.5, 0.02, 0.14, paint, x, 0.025, 5));
    }
    for (const z of [-8.2, 8.2]) {
      scene.add(box(120, 0.02, 0.14, paint, -31, 0.025, z));
      scene.add(box(110, 0.02, 0.14, paint, 97, 0.025, z));
    }
    // stop line and a zebra crossing before the side street
    scene.add(box(0.4, 0.02, 7, paint, 24.6, 0.026, -5));
    for (let z = -8; z <= 8; z += 1.1) scene.add(box(3.2, 0.02, 0.55, paint, 27, 0.026, z));
    // the median: a kerbed strip with pavers
    const kerb = worn(BASE, 120, 0.6, 0xb4b0a8);
    const medTop = pavers(BASE, 54, 2.7);
    const median = box(54, 0.16, 2.7, medTop, -2, 0.08, 0);
    median.receiveShadow = true;
    scene.add(
      median,
      box(54.4, 0.18, 0.3, kerb, -2, 0.09, 1.4),
      box(54.4, 0.18, 0.3, kerb, -2, 0.09, -1.4),
    );
    scene.add(box(0.3, 0.18, 3.1, kerb, 25, 0.09, 0), box(0.3, 0.18, 3.1, kerb, -29, 0.09, 0));
    // pavements: wide on the bus-stop side, then the blocks; a side street at x 30..42
    const PAVE_Y = 0.16;
    for (const [z0, z1] of [
      [-13.5, -8.5],
      [8.5, 12.5],
    ] as const) {
      const d = z1 - z0;
      const z = (z0 + z1) / 2;
      const edge = z < 0 ? z1 - 0.15 : z0 + 0.15;
      for (const [x0, x1] of [
        [-150, 30],
        [42, 150],
      ] as const) {
        const w = x1 - x0;
        const p = box(w, PAVE_Y, d, pavers(BASE, w, d), (x0 + x1) / 2, PAVE_Y / 2, z);
        p.receiveShadow = true;
        scene.add(p, box(w, 0.18, 0.3, kerb, (x0 + x1) / 2, 0.09, edge));
      }
      // at the side street the pavement ends in a kerb with a ramp down to the road
      for (const [x, dir] of [
        [30, 1],
        [42, -1],
      ] as const) {
        scene.add(box(0.3, 0.18, d, kerb, x - dir * 0.15, 0.09, z));
        const ramp = box(1.2, 0.04, 1.8, kerb, x + dir * 0.6, 0.075, z < 0 ? z1 - 1.4 : z0 + 1.4);
        ramp.rotation.z = dir * Math.atan2(0.16, 1.2);
        ramp.receiveShadow = true;
        scene.add(ramp);
      }
    }

    /* ------------------------------------------------------------ camera */
    const path = framed([
      { at: 0, pos: [-52, 19, -5], subj: [8, 2.5, -3] },
      { at: 0.5, pos: [-34, 4.5, -12.4], subj: [-14, 1.2, LANE] },
      { at: 1, pos: [-11, 2.1, -10.4], subj: [4, 1.1, LANE], side: 1 },
      { at: 1.5, pos: [4, 5, -12.9], subj: [2, 4, -1] },
      {
        at: 2,
        pos: [13, 6, -12.9],
        subj: [2, 5.4, -0.5],
        side: -1,
        // phones: from higher up and behind the ego car, the whole column, the cars below it
        tall: { pos: [-20, 15, -12.9], subj: [3, 6.2, -0.5] },
      },
      { at: 2.5, pos: [2, 9, -12.9], subj: [2, 8, 0] },
      {
        at: 3,
        pos: [-9, 8.6, -12.9],
        subj: [2, 7.6, -0.5],
        side: 1,
        tall: { pos: [-18, 16, -12.9], subj: [2.5, 7, -0.5] },
      },
      { at: 3.5, pos: [26, 6, -11], subj: [16, 3, -4] },
      { at: 4, pos: [38, 3.6, -7.5], subj: [21, 1.8, -6.5], side: -1 },
      { at: 4.5, pos: [26, 14, -7], subj: [8, 4, -2] },
      { at: 5, pos: [-28, 40, -1], subj: [30, 0, -3] },
    ]);

    /* ------------------------------------------------------------ blocks */
    const route = path.keys.flatMap((k, n) => {
      const nx = path.keys[n + 1];
      const mid =
        nx && nx.at > k.at
          ? [[(k.pos[0] + nx.pos[0]) / 2, (k.pos[1] + nx.pos[1]) / 2, (k.pos[2] + nx.pos[2]) / 2]]
          : [];
      return [k.pos, ...mid] as P3[];
    });
    // a block never stands where the camera flies
    const inTheWay = (x: number, z: number, w: number, d: number, h: number) =>
      route.some(
        ([px, py, pz]) =>
          Math.abs(px - x) < w / 2 + 0.3 && Math.abs(pz - z) < d / 2 + 0.3 && py < h + 3,
      );
    const r = rng(31);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    const reach = small ? 50 : 75;
    let style = 0;
    for (const side of [-1, 1] as const) {
      const front = side < 0 ? 13.5 : 12.5;
      let at = -120;
      while (at < 140) {
        const nw = 3 + Math.floor(r() * 3);
        const nd = 4 + Math.floor(r() * 2);
        const w = nw * 3;
        const d = nd * 3;
        const x = at + w / 2;
        const z = side * (front + d / 2);
        const floors = 4 + Math.floor(r() * 4);
        at += w;
        if (x + w / 2 > 29 && x - w / 2 < 43) continue; // the side street
        if (inTheWay(x, z, w, d, floors * 3)) continue;
        const spec = { x, z, nx: nw, nz: nd, floors, style: style++ };
        (Math.abs(x - 5) < reach ? near : far).push(spec);
      }
      // a taller second row behind, seen over the roofs
      for (let k = 0; k < 9; k++) {
        const x = -110 + k * 28 + r() * 8;
        const z = side * (40 + r() * 16);
        if (!inTheWay(x, z, 18, 18, 40))
          far.push({ x, z, nx: 6, nz: 6, floors: 8 + Math.floor(r() * 6), style: style++ });
      }
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, renderer, near, far, sees);
    blocks.position.y = PAVE_Y;
    scene.add(blocks);

    /* ------------------------------------------------------------ street furniture */
    for (let x = -100; x < 120; x += 26) {
      if (x > 26 && x < 44) continue;
      for (const [z, ry] of [
        [-9.1, -Math.PI / 2],
        [9.1, Math.PI / 2],
      ] as const) {
        const l = streetLamp();
        l.position.set(x + (z > 0 ? 13 : 0), PAVE_Y, z);
        l.rotation.y = ry;
        // still on at dawn, but the daylight outshines them
        l.traverse((o) => {
          if (o instanceof Sprite) o.material.color.multiplyScalar(0.3);
          else if (o instanceof Mesh) {
            const m = o.material as MeshStandardMaterial;
            if (m.emissiveIntensity > 1) {
              o.material = m.clone();
              (o.material as MeshStandardMaterial).emissiveIntensity = 1.2;
            }
          }
        });
        scene.add(l);
      }
    }
    const signal = trafficLight();
    signal.group.position.set(24.6, PAVE_Y, -1.0);
    signal.group.rotation.y = Math.PI;
    signal.set(0);
    scene.add(signal.group);
    // the bus stop: a pole with a sign plate
    const pole = new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.6 });
    const stop = new Group();
    stop.add(box(0.08, 2.8, 0.08, pole, 0, 1.4, 0));
    stop.add(
      box(0.04, 0.5, 0.6, new MeshStandardMaterial({ color: 0x2c4f8c, roughness: 0.5 }), 0, 2.5, 0),
    );
    stop.position.set(20.5, PAVE_Y, -9.0);
    scene.add(stop);

    /* ------------------------------------------------------------ parked cars */
    for (const [m, x, z, ry] of [
      ['wagon', -26, 6.9, Math.PI],
      ['sedan', -64, 6.9, Math.PI],
      ['hatchback', 52, 6.9, Math.PI],
    ] as const) {
      const c = realCar(BASE, m);
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
    }

    /* ------------------------------------------------------------ the queue */
    const bus = realCar(BASE, 'otobus');
    // the doors face the pavement: right-hand traffic
    const busInner = bus.group.children[0];
    if (busInner) busInner.scale.z = -1;
    const BUS_X = 15;
    bus.group.position.set(BUS_X, 0, LANE - 0.3);
    const sport = realCar(BASE, 'spor');
    sport.group.scale.setScalar(1.12);
    const SPORT_X = 6.6;
    sport.group.position.set(SPORT_X, 0, LANE);
    const sedan = realCar(BASE, 'sedan');
    const SEDAN_X = 0.8;
    sedan.group.position.set(SEDAN_X, 0, LANE);
    const ego = realCar(BASE, 'compact');
    ego.group.position.set(-80, 0, LANE);
    scene.add(bus.group, sport.group, sedan.group, ego.group);

    const hits = [
      new Vector3(-1.4, 0.7, LANE),
      new Vector3(4.4, 0.6, LANE),
      new Vector3(9.7, 0.7, LANE),
    ];
    const sparks = hits.map((h) => {
      const sp = makeSparks(() => h, small ? 70 : 140);
      scene.add(sp.points);
      return sp;
    });
    const fired = [false, false, false];
    const HIT_AT = [0.7, 0.78, 0.86];
    // glass and plastic on the road where each car hit the next
    const debris = hits.map((h, i) => {
      const d = shards(small ? 40 : 70, h.x - 0.2, h.z, 1.6, i % 2 ? 1 : -1, 11 + i);
      d.position.y = 0.012;
      d.visible = false;
      scene.add(d);
      return d;
    });
    // bumper covers and a grille knocked off on contact, lying flat beside the cars
    const plastic = new MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.55 });
    const paintOf = [0x8b8f96, 0xb3261e, 0x5e6670];
    const parts = hits.map((h, i) => {
      const g = new Group();
      const pr = rng(70 + i);
      const body = new MeshStandardMaterial({
        color: paintOf[i] ?? 0x8b8f96,
        roughness: 0.35,
        metalness: 0.4,
      });
      const pieces: [number, number, number, MeshStandardMaterial][] = [
        [1.7, 0.08, 0.32, body],
        [0.9, 0.06, 0.26, plastic],
        [0.45, 0.05, 0.3, plastic],
      ];
      pieces.forEach(([w, hh, dd, m], n) => {
        const side = n % 2 ? 1 : -1;
        const piece = box(
          w,
          hh,
          dd,
          m,
          h.x + (pr() - 0.5) * 2.2,
          hh / 2 + 0.01,
          h.z + side * (1.15 + pr() * 0.6),
        );
        piece.rotation.y = (pr() - 0.5) * 2.4;
        piece.rotation.z = (pr() - 0.5) * 0.08;
        piece.castShadow = true;
        g.add(piece);
      });
      g.visible = false;
      scene.add(g);
      return g;
    });
    const triangle = warningTriangle();
    triangle.position.set(-14, 0.012, LANE);
    triangle.visible = false;
    scene.add(triangle);

    /* ------------------------------------------------------------ gauges */
    const maddi = gauge(BASE, 'MADDİ');
    maddi.group.position.set(2, PAVE_Y, 0);
    const bedeni = gauge(BASE, 'BEDENİ');
    bedeni.group.position.set(12, PAVE_Y, 0);
    scene.add(maddi.group, bedeni.group);
    const limitTag = tag('TRAFİK LİMİTİ', '#ffffff', 'rgba(200,58,46,0.95)', 0.85);
    limitTag.position.set(4.2, PAVE_Y + PLINTH + LIMIT, -1.2);
    const leftTag = tag('SANA KALAN', '#ffffff', 'rgba(25,21,46,0.88)', 0.85);
    leftTag.position.set(4.2, PAVE_Y + PLINTH + LIMIT + 2, -1.2);
    const immTag = tag('İMM', '#ffffff', 'rgba(61,78,224,0.96)', 0.95);
    immTag.position.set(-0.4, PAVE_Y + PLINTH + IMM_TOP - 1.6, -1.2);
    const immTag2 = tag('İMM', '#ffffff', 'rgba(61,78,224,0.96)', 0.95);
    immTag2.position.set(14.2, PAVE_Y + PLINTH + IMM_TOP - 1.6, -1.2);
    for (const t of [limitTag, leftTag, immTag, immTag2]) {
      t.renderOrder = 3;
      scene.add(t);
    }

    /* ------------------------------------------------------------ the bodily side */
    const amb = realCar(BASE, 'ambulans');
    // it comes up the inner lane and stops ahead of the bus
    const AMB_X = 21.8;
    const AMB_Z = -3.3;
    amb.group.position.set(-110, 0, AMB_Z);
    scene.add(amb.group);
    const beacons = [
      [1.3, 2.5, 1.2, 0xff2a2a],
      [1.3, 2.5, -1.2, 0x2a6bff],
      [-3.25, 2.45, 1.2, 0xff2a2a],
      [-3.25, 2.45, -1.2, 0x2a6bff],
      [3.3, 0.95, 0.45, 0x2a6bff],
      [3.3, 0.95, -0.45, 0xff2a2a],
    ].map(([x = 0, y = 0, z = 0, c = 0]) => {
      const b = glow(c, 0.75, 2.2);
      b.position.set(x, y, z);
      amb.group.add(b);
      return { b, red: c === 0xff2a2a };
    });
    const siren = new PointLight(0x5a7bff, 0, 22, 1.5);
    scene.add(siren);
    // the passengers step off at the front door and wait on the pavement
    const door = new Vector3(BUS_X + 3.8, PAVE_Y, -8.9);
    const spots = [
      new Vector3(BUS_X + 6.2, PAVE_Y, -10.5),
      new Vector3(BUS_X + 4.4, PAVE_Y, -11.6),
    ];
    const people = spots.map((_, i) => {
      const p = realPerson(BASE, 'insan', [1, 0.5][i] ?? 1, true);
      p.group.visible = false;
      scene.add(p.group);
      return { p, last: new Vector3() };
    });

    /* ------------------------------------------------------------ shadows */
    // models arrive later: mark them as casters once their meshes exist
    const casters: Object3D[] = [
      bus.group,
      sport.group,
      sedan.group,
      ego.group,
      amb.group,
      triangle,
      ...people.map((p) => p.p.group),
    ];
    let shadowChecks = 0;
    const markShadows = () => {
      for (const o of casters)
        o.traverse((m) => {
          if (m instanceof Mesh) {
            const mt = m.material as MeshStandardMaterial;
            m.castShadow = !mt.transparent;
          }
        });
    };

    const over = new Color();
    const AT = new Vector3();
    let last = 0;
    return ({ s, t, dt }) => {
      path.apply(camera, s);
      sky0.position.copy(camera.position);
      if (!small && shadowChecks < 40 && Math.floor(t * 2) > shadowChecks) {
        shadowChecks++;
        markShadows();
      }

      /* 1: you drive in and hit the sedan, the sedan the sports car, the sports car the bus */
      const e = seg(s, 0.05, 0.7);
      const ex = lerp(-80, -3.36, e * (1.25 - 0.25 * e)) - 0.3 * seg(s, 0.7, 0.8);
      ego.roll(ex - ego.group.position.x);
      ego.group.position.x = ex;
      // each car is shoved and twisted a little: they end askew, not in a neat queue
      ego.group.rotation.y = 0.12 * seg(s, 0.7, 0.8);
      ego.lights(false);
      const p1 = seg(s, 0.7, 0.8);
      const sx = SEDAN_X + 1.35 * p1;
      sedan.roll(sx - sedan.group.position.x);
      sedan.group.position.x = sx;
      sedan.group.rotation.y = -0.15 * p1;
      const p2 = seg(s, 0.78, 0.88);
      const px = SPORT_X + 0.9 * p2;
      sport.roll(px - sport.group.position.x);
      sport.group.position.x = px;
      sport.group.rotation.y = 0.18 * p2;
      const p3 = seg(s, 0.86, 0.95);
      bus.group.position.x = BUS_X + 0.3 * p3;
      bus.group.rotation.y = -0.03 * p3;
      HIT_AT.forEach((at, i) => {
        if (s >= at && last < at && !fired[i]) {
          sparks[i]?.burst(small ? 60 : 120);
          fired[i] = true;
        }
        if (s < at - 0.05) fired[i] = false;
        const d = debris[i];
        if (d) d.visible = s > at;
        const pc = parts[i];
        if (pc) pc.visible = s > at;
        // torn metal keeps crackling for a while after the cars stop
        const sp = sparks[i];
        if (sp) sp.rate = s > at + 0.08 && s < 1.45 ? (small ? 10 : 18) : 0;
      });
      // the gauge names belong to the money part of the story
      // in chapter 4 only the bodily gauge speaks; the material tags rest until the closing view
      const material = s > 1.3 && (s < 3.3 || s > 4.4);
      maddi.label.visible = material;
      bedeni.label.visible = s > 1.3;
      const hazard = s > 0.8 && Math.sin(t * 8) > 0;
      ego.blink(hazard);
      sedan.blink(hazard);
      sport.blink(hazard);
      bus.blink(s > 0.95 && Math.sin(t * 8 + 1) > 0);
      triangle.visible = s > 1.3;

      /* 2–3: the material gauge: each hit adds, the repairs push it past the limit */
      const m1 = 1.8 * seg(s, 0.7, 0.8) + 1.6 * seg(s, 0.78, 0.88) + 1.5 * seg(s, 0.86, 0.96);
      const m2 = 3.9 * seg(s, 1.35, 1.9);
      const toImm = seg(s, 2.45, 2.85);
      over.copy(CORAL).lerp(INDIGO, toImm);
      maddi.set(m1 + m2, over);
      limitTag.visible = s > 1.2 && material;
      limitTag.material.opacity = seg(s, 1.2, 1.5);
      leftTag.visible = s > 1.7 && s < 2.8;
      leftTag.material.opacity = bump(s, 1.7, 1.85, 2.5, 2.75);
      immTag.visible = s > 2.5 && material;
      immTag.material.opacity = seg(s, 2.5, 2.8);
      // the coral line pulses while the level is above it and nobody pays the rest
      const pulse = s > 1.75 && s < 2.5 ? 1 + 0.08 * Math.max(0, Math.sin(t * 7)) : 1;
      maddi.limit.scale.set(pulse, 1, pulse);
      maddi.cap.scale.setScalar(Math.max(0.001, seg(s, 2.45, 2.75)));

      /* 4: the ambulance comes, the passengers wait; the bodily gauge fills, İMM tops it up */
      const a = seg(s, 3.05, 3.7);
      const ease = 1 - (1 - a) * (1 - a);
      const axp = lerp(-110, AMB_X, ease);
      amb.roll(axp - amb.group.position.x);
      amb.group.position.x = axp;
      amb.lights(s > 3.0 && s < 4.8);
      const on = s > 3.0 && s < 4.8;
      const ph = Math.sin(t * 11) > 0;
      beacons.forEach(({ b, red }) => (b.visible = on && ph === red));
      siren.intensity = on ? (ph ? 0 : small ? 10 : 18) : 0;
      siren.position.set(amb.group.position.x, 3.2, AMB_Z - 1.8);
      people.forEach(({ p, last: prev }, i) => {
        const k = seg(s, 3.15 + i * 0.12, 3.55 + i * 0.12);
        const to = spots[i] ?? door;
        AT.copy(door).lerp(to, k);
        p.group.visible = s > 3.12 + i * 0.12;
        p.group.position.copy(AT);
        const moved = AT.distanceTo(prev);
        if (k > 0 && k < 1) p.group.rotation.y = Math.atan2(-(to.z - door.z), to.x - door.x);
        else if (k >= 1) p.group.rotation.y = Math.atan2(-(AMB_Z - to.z), AMB_X - to.x) * 0.6;
        p.walk(dt, moved > 0.0005 ? 1 : 0);
        prev.copy(AT);
      });
      bedeni.set(LIMIT * seg(s, 3.3, 3.7) + 2.6 * seg(s, 3.7, 3.98), INDIGO);
      bedeni.cap.scale.setScalar(Math.max(0.001, seg(s, 3.6, 3.85)));
      immTag2.visible = s > 3.7;
      immTag2.material.opacity = seg(s, 3.7, 3.95);

      sparks.forEach((sp) => {
        sp.update(dt);
      });
      last = s;
    };
  });
};

export default init;
