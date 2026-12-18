/**
 * İş yeri, realistic take ("Gerçek Cadde"): the Kepenk story moved to a modern pedestrian
 * shopping street of a big city, from dusk into the night. Five shops on the ground floor of
 * one apartment block, each with full shelves of real goods: the bookshop's fuse box catches
 * fire → the electronics shop's window is smashed and emptied → a pipe bursts above the
 * textile shop → a stray ball breaks the florist's window → an earthquake shakes the
 * decoration shop. Stations: 0 opening, 1 fire, 2 theft, 3 water, 4 glass, 5 earthquake,
 * 6 closing.
 */
import {
  BackSide,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  type InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  type PointsMaterial,
  RingGeometry,
  SphereGeometry,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { SceneInit } from '../core';
import {
  box,
  bump,
  flicker,
  Journey,
  type Key,
  lerp,
  makeFire,
  makeShield,
  makeSparks,
  PointLight,
  rng,
  seg,
  Swarm,
  Vector3,
} from '../sinema/kit';
import {
  addBloom,
  glow,
  modelBase,
  nightEnvironment,
  realPerson,
  streetLamp,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import {
  bookRows,
  brokenPane,
  crackTexture,
  prop,
  shards,
  shopGlass,
  signBoard,
  surface,
  textileStacks,
  wallCrackTexture,
} from '../sinema/esya';
import { cinema } from '../sinema/run';

/* ------------------------------------------------------------------ layout */

/** Shop fronts face +z at z = FRONT; the shops reach back to BACK. */
const FRONT = -8;
const BACK = -16;
/** Ceiling of the shops; the fascia covers the strip up to the first floor (4.2 m). */
const CEIL = 3.3;
const STREET_FLOOR = 4.2;
/** Shop centres, 9 m apart: books, electronics, textiles, flowers, decoration. */
const SHOP = [-18, -9, 0, 9, 18] as const;
/** Glass bays between the piers: three per shop. */
const BAY = 8.5 / 3;

/** Night sky with the city's warm glow at the horizon; `tint` brightens it at dusk. */
function sky(): Mesh<SphereGeometry, MeshBasicMaterial> {
  const g = new SphereGeometry(300, 24, 12);
  const pos = g.getAttribute('position');
  const top = new Color(0x060a14);
  const mid = new Color(0x15203a);
  const low = new Color(0x4a3a3a);
  const c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 300;
    const col =
      y > 0.15
        ? mid.clone().lerp(top, (y - 0.15) / 0.85)
        : low.clone().lerp(mid, Math.max(0, y + 0.1) / 0.25);
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false }));
}

/** Water on the shop floor: one level everywhere, glossy, gently rippling. */
class FloorWater {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly base: Float32Array;
  constructor(w: number, d: number) {
    const g = new PlaneGeometry(w, d, 56, 48);
    g.rotateX(-Math.PI / 2);
    this.base = Float32Array.from(g.getAttribute('position').array);
    this.mesh = new Mesh(
      g,
      // murky: dirty grey-brown water you cannot see the floor through
      new MeshStandardMaterial({
        color: 0x4b4636,
        roughness: 0.1,
        metalness: 0.15,
        transparent: true,
        opacity: 0.86,
      }),
    );
  }
  update(t: number, level: number, stir: number) {
    const a = this.mesh.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const x = this.base[i * 3] ?? 0;
      const z = this.base[i * 3 + 2] ?? 0;
      // rings spread from where the water falls (local x 1, z -1.5)
      const r = Math.hypot(x - 1, z + 1.5);
      const rings = Math.sin(r * 9 - t * 7) * 0.012 * stir * Math.exp(-r * 0.3);
      const chop = Math.sin(x * 3.1 + t * 1.7) * Math.cos(z * 2.7 - t * 1.3) * 0.004;
      a.setY(i, rings + chop);
    }
    a.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.position.y = 0.04 + level;
    this.mesh.visible = level > 0.004;
  }
}

/** Something that falls in the earthquake: from where it stands to where it lands. */
interface Faller {
  o: Object3D;
  from: Vector3;
  to: Vector3;
  rot: Vector3;
  at: number;
  /** Things that stay up only shift and tilt a little. */
  falls: boolean;
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-isyeri');
  return cinema(env, { bg: 0x0b1020, fog: [45, 170], exposure: 0.95, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    nightEnvironment(world, 0.12);
    addBloom(world, small ? 0.32 : 0.38, 0.3, 0.95);
    const dome = sky();
    scene.add(dome);
    const moon = new DirectionalLight(0x9ab0dc, 0.4);
    moon.position.set(-40, 80, 60);
    const hemi = new HemisphereLight(0x5a6c94, 0x14110e, 0.6);
    scene.add(moon, hemi);
    const r = rng(11);

    /* -------------------------------------------------------- the street */
    // a pedestrian street paved wall to wall, a drainage channel down the middle
    const paved = pavers(BASE, 150, 34);
    scene.add(box(150, 0.1, 34, paved, 0, -0.05, 0));
    const channel = worn(BASE, 150, 0.4, 0x6c6c6a);
    scene.add(box(150, 0.02, 0.4, channel, 0, 0.005, 0));

    /* -------------------------------------------------------- camera route */
    const KEYS: Key[] = [
      { at: 0, pos: [-28, 8.5, 6], look: [-2, 2, -9] },
      { at: 0.5, pos: [-22, 4.5, 4], look: [-17, 1.8, -10] },
      { at: 1, pos: [-15.6, 2.0, 0.2], look: [-16.0, 1.4, -12.5] },
      { at: 1.5, pos: [-12.5, 2.8, 4], look: [-9, 1.4, -8] },
      { at: 2, pos: [-4.6, 1.8, -2.2], look: [-9.4, 1.05, -8.6] },
      { at: 2.5, pos: [-2.5, 3, 3.5], look: [0, 1.4, -10] },
      { at: 3, pos: [0, 2.5, -4], look: [0.6, 0.4, -12.5] },
      { at: 3.5, pos: [2.6, 2.6, 1.6], look: [6, 1.4, -8] },
      { at: 4, pos: [3.4, 1.75, -2.4], look: [8, 1.2, -8.4] },
      { at: 4.5, pos: [17.2, 2.1, -3.2], look: [18.4, 1.5, -12] },
      { at: 5, pos: [17.6, 2.3, -8.6], look: [16.4, 0.85, -14.4] },
      { at: 5.5, pos: [14, 6.5, 4.5], look: [2, 2.6, -10] },
      { at: 6, pos: [30, 13, 5.5], look: [-2, 1.5, -9] },
    ];
    // tall phone screens: look straight at each subject
    const TALL: Record<number, Key['look']> = {
      1: [-15.0, 1.2, -13],
      2: [-9, 1.0, -8.2],
      3: [0.9, 0.3, -12.5],
      4: [6.2, 0.8, -8.2],
      5: [16.4, 0.25, -13.4],
    };
    const path = new Journey(KEYS);
    const tall = new Journey(KEYS.map((k) => ({ ...k, look: TALL[k.at] ?? k.look })));

    /* -------------------------------------------------------- the blocks */
    const route = KEYS.map((k) => k.pos);
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    // the shops' own block: the kit starts above the shop floor
    const hero = city(
      BASE,
      world.renderer,
      [{ x: 0, z: -12.5, nx: 15, nz: 3, floors: 6, style: 3, base: 1 }],
      [],
      sees,
    );
    hero.position.y = STREET_FLOOR - 3;
    scene.add(hero);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    let style = 0;
    // neighbours on the shops' side and the row across the street (fronts at z = ±8)
    // runs of attached blocks: [side, start, direction]; the shops' block fills -22.5 … 22.5
    for (const [side, start, dir] of [
      [-1, -22.5, -1],
      [-1, 22.5, 1],
      [1, -69, 1],
    ] as const) {
      let at = start;
      while (Math.abs(at) < 70) {
        const nx = 5 + Math.floor(r() * 3);
        const nz = 4 + Math.floor(r() * 2);
        const w = nx * 3;
        const x = at + (dir * w) / 2;
        at += dir * w;
        const spec: BuildingSpec = {
          x,
          z: side * (8 + (nz * 3) / 2),
          nx,
          nz,
          floors: 5 + Math.floor(r() * 3),
          style: style++,
        };
        (Math.abs(x) < (small ? 40 : 52) ? near : far).push(spec);
      }
    }
    for (let k = 0; k < 6; k++)
      far.push({
        x: -50 + k * 20,
        z: k % 2 ? -34 : 32,
        nx: 6,
        nz: 5,
        floors: 9 + (k % 3) * 2,
        style: style++,
      });
    scene.add(city(BASE, world.renderer, near, far, sees));

    /* -------------------------------------------------------- shop shells */
    const glassM = shopGlass();
    const stone = worn(BASE, 1, 4.2, 0x8f8a82);
    const metal = new MeshStandardMaterial({ color: 0x24272b, roughness: 0.4, metalness: 0.7 });
    const ceilingM = surface(BASE, {
      map: 'duvar',
      normal: 'duvar-n',
      repeat: [3, 3],
      color: 0xc9c5bd,
      roughness: 0.95,
    });
    const stripM = new MeshBasicMaterial({ color: new Color(1.0, 0.98, 0.93) });
    // polished stone tiles; wood planks in the bookshop and the florist
    const stoneFloor = surface(BASE, {
      map: 'zemin',
      normal: 'zemin-n',
      repeat: [4.5, 4],
      color: 0xb9b4ab,
      roughness: 0.3,
      normalScale: 0.6,
    });
    const plankFloor = surface(BASE, {
      map: 'laminat',
      repeat: [4, 3.5],
      color: 0xa89a88,
      roughness: 0.45,
    });
    // satin dark panels: lamps must not flare in them
    const fasciaM = new MeshStandardMaterial({ color: 0x22252a, roughness: 0.75, metalness: 0.3 });
    const fasciaLine = new MeshBasicMaterial({ color: new Color(1.3, 1.1, 0.85) });
    interface Shell {
      group: Group;
      panes: Mesh[];
      light: PointLight;
    }
    const shell = (
      c: number,
      wall: number,
      sign: string,
      door: number,
      lightColor = 0xfff0dc,
      planks = false,
    ): Shell => {
      const g = new Group();
      const wallM = surface(BASE, {
        map: 'duvar',
        normal: 'duvar-n',
        repeat: [3, 1.2],
        color: wall,
        roughness: 0.92,
      });
      g.add(box(9, 0.04, 8, planks ? plankFloor : stoneFloor, c, 0.02, -12));
      g.add(box(9, 0.06, 8, ceilingM, c, CEIL + 0.03, -12));
      for (const dx of [-2.2, 2.2]) g.add(box(0.14, 0.02, 6.4, stripM, c + dx, CEIL - 0.01, -12));
      g.add(box(9, CEIL, 0.1, wallM, c, CEIL / 2, BACK + 0.05));
      g.add(box(0.12, CEIL, 8, wallM, c - 4.38, CEIL / 2, -12));
      g.add(box(0.12, CEIL, 8, wallM, c + 4.38, CEIL / 2, -12));
      // stone-clad piers, the dark metal fascia with the sign, mullions, plinths
      g.add(box(0.5, STREET_FLOOR, 0.45, stone, c - 4.5, STREET_FLOOR / 2, FRONT + 0.05));
      if (c === SHOP[SHOP.length - 1])
        g.add(box(0.5, STREET_FLOOR, 0.45, stone, c + 4.5, STREET_FLOOR / 2, FRONT + 0.05));
      g.add(box(8.5, 1.2, 0.6, fasciaM, c, CEIL + 0.5, FRONT + 0.22));
      const s = signBoard(sign, 3.6, 0.5, '#fff4e2', 1.7);
      s.position.set(c, CEIL + 0.5, FRONT + 0.53);
      g.add(s);
      // a warm light line under the fascia, as modern shop fronts have
      g.add(box(8.3, 0.03, 0.04, fasciaLine, c, CEIL - 0.08, FRONT + 0.5));
      const panes: Mesh[] = [];
      for (let b = 0; b < 3; b++) {
        const bx = c - BAY + b * BAY;
        const isDoor = b === door;
        const y0 = isDoor ? 0.04 : 0.3;
        if (!isDoor) g.add(box(BAY, 0.3, 0.22, metal, bx, 0.15, FRONT + 0.02));
        const p = new Mesh(new PlaneGeometry(BAY - 0.08, CEIL - y0), glassM);
        p.position.set(bx, y0 + (CEIL - y0) / 2, FRONT);
        g.add(p);
        panes.push(p);
        if (isDoor) {
          g.add(box(BAY - 0.08, 0.06, 0.06, metal, bx, 2.5, FRONT));
          g.add(box(0.04, 1.1, 0.06, metal, bx + 0.25, 1.15, FRONT + 0.06));
        }
      }
      for (let b = 0; b <= 3; b++)
        g.add(box(0.07, CEIL, 0.14, metal, c - 4.25 + b * BAY, CEIL / 2, FRONT));
      const light = new PointLight(lightColor, 5.5, 12, 1.5);
      light.position.set(c, 2.3, -13.2);
      g.add(light);
      scene.add(g);
      return { group: g, panes, light };
    };
    const wood = surface(BASE, {
      map: 'mese',
      repeat: [1, 1],
      color: 0x7a5a42,
      roughness: 0.55,
      turn: true,
    });
    const oak = surface(BASE, { map: 'mese', repeat: [1, 1], roughness: 0.5, turn: true });
    // pale lacquered ash for the electronics and decoration fittings
    const white = surface(BASE, {
      map: 'mese',
      repeat: [1, 1],
      color: 0xd8d2c8,
      roughness: 0.4,
      turn: true,
    });
    /** A wall unit: two sides, a back and `n` boards; returns the board heights. */
    const unit = (
      g: Group,
      x: number,
      z: number,
      w: number,
      h: number,
      d: number,
      n: number,
      frame: MeshStandardMaterial,
      board = frame,
    ) => {
      const u = new Group();
      u.add(box(0.04, h, d, frame, -w / 2, h / 2, 0), box(0.04, h, d, frame, w / 2, h / 2, 0));
      u.add(box(w, h, 0.02, frame, 0, h / 2, -d / 2));
      const ys: number[] = [];
      for (let i = 0; i < n; i++) {
        const y = 0.08 + (i * (h - 0.12)) / (n - 1);
        u.add(box(w, 0.03, d, board, 0, y, 0));
        ys.push(y + 0.015);
      }
      u.position.set(x, 0, z);
      g.add(u);
      return { u, ys };
    };

    /* -------------------------------------------- 1. bookshop and the fire */
    const c1 = SHOP[0];
    const books = shell(c1, 0xd6cbb8, 'KİTAP', 0, 0xfff0dc, true);
    const rows: [number, number, number, number, number][] = [];
    for (const ux of [c1 - 2.9, c1 - 0.4, c1 + 2.1]) {
      const { ys } = unit(books.group, ux, BACK + 0.25, 2.4, 2.4, 0.36, 6, wood);
      for (const y of ys.slice(0, 5)) rows.push([ux - 1.18, ux + 1.18, y, BACK + 0.42, 1]);
    }
    // two tables of books down the middle, spines both ways
    for (const tz of [-13, -10.6]) {
      books.group.add(box(2.2, 0.76, 0.9, oak, c1 - 0.6, 0.38, tz));
      rows.push(
        [c1 - 1.6, c1 + 0.4, 0.77, tz + 0.02, 1],
        [c1 - 1.6, c1 + 0.4, 0.77, tz - 0.02, -1],
      );
    }
    books.group.add(bookRows(rows, 3));
    // the fuse box on the back wall: the fire starts here
    const fuse = prop(BASE, 'pano', { h: 0.55 });
    fuse.position.set(c1 + 3.85, 1.55, BACK + 0.16);
    books.group.add(fuse);
    const fuseAt = new Vector3(c1 + 3.85, 1.85, BACK + 0.45);
    const fuseSparks = makeSparks(() => fuseAt, small ? 60 : 120);
    const flames = makeFire(
      new Vector3(c1 + 3.2, 0.9, BACK + 0.5),
      1.4,
      0.5,
      small ? 120 : 230,
      small ? 0.5 : 0.6,
    );
    const flamesHigh = makeFire(
      new Vector3(c1 + 3.6, 1.7, BACK + 0.4),
      0.7,
      0.3,
      small ? 40 : 70,
      0.34,
    );
    const smokeC = new Color(0x2a2724);
    // smoke rises and spreads under the ceiling as a dark layer
    const smoke = new Swarm(
      small ? 90 : 170,
      small ? 2.6 : 3,
      (p) => {
        p.x = c1 + 3.2 + (Math.random() - 0.5) * 1.2;
        p.y = 1.8 + Math.random() * 0.6;
        p.z = BACK + 0.6 + Math.random() * 0.5;
        p.vx = -0.4 - Math.random() * 1.2;
        p.vy = 0.5 + Math.random() * 0.3;
        p.vz = 0.3 + Math.random() * 1.2;
        p.max = 3 + Math.random() * 2;
      },
      (age, out) => out.copy(smokeC).multiplyScalar(1 - age * 0.5),
      false,
    );
    scene.add(fuseSparks.points, flames.points, flamesHigh.points, smoke.points);
    const fireLight = new PointLight(0xff6a1a, 0, 16, 1.3);
    fireLight.position.set(c1 + 3, 1.6, BACK + 1.4);
    scene.add(fireLight);
    // soot creeps up the back wall behind the flames
    const soot = new Mesh(
      new PlaneGeometry(2.6, 2.6),
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }),
    );
    soot.position.set(c1 + 3.3, 2, BACK + 0.11);
    scene.add(soot);

    /* -------------------------------------------- 2. electronics and the theft */
    const c2 = SHOP[1];
    const tech = shell(c2, 0xc9cacb, 'ELEKTRONİK', 2, 0xf4f6ff);
    // back wall: boxed products on metal and ash shelves
    const boxWhite = new MeshStandardMaterial({ color: 0xc8c8c4, roughness: 0.45 });
    const boxGrey = new MeshStandardMaterial({ color: 0x6d7076, roughness: 0.5 });
    for (const ux of [c2 - 2.8, c2, c2 + 2.8]) {
      const { ys } = unit(tech.group, ux, BACK + 0.25, 2.6, 2.3, 0.4, 5, metal, white);
      for (const y of ys.slice(0, 4))
        for (let k = 0; k < 6; k++) {
          const bw = 0.26 + r() * 0.12;
          const bh = 0.22 + r() * 0.12;
          const m = k % 3 === 0 ? metal : k % 3 === 1 ? boxWhite : boxGrey;
          tech.group.add(box(bw, bh, 0.3, m, ux - 1.05 + k * 0.42, y + bh / 2, BACK + 0.32));
        }
    }
    const laptopPrep = (m: Object3D) => {
      // the screens glow with a calm wallpaper
      m.traverse((o) => {
        if (o instanceof Mesh) {
          const mt = o.material as MeshStandardMaterial;
          if (mt.name.includes('Screen')) {
            mt.emissive = new Color(0x5b86c8);
            mt.emissiveIntensity = 1.2;
            mt.color.set(0x1d2b44);
          }
        }
      });
    };
    // two tables of laptops
    for (const tz of [-13.4, -11]) {
      tech.group.add(box(3.2, 0.06, 1, oak, c2 - 0.2, 0.75, tz));
      tech.group.add(box(3, 0.72, 0.8, white, c2 - 0.2, 0.36, tz));
      for (let k = 0; k < 4; k++) {
        const l = prop(BASE, 'laptop', { w: 0.33 }, laptopPrep);
        l.position.set(c2 - 1.4 + k * 0.8, 0.78, tz + 0.1);
        l.rotation.y = (r() - 0.5) * 0.2;
        tech.group.add(l);
      }
    }
    // the window display: a white podium behind the middle pane, its goods on stands
    tech.group.add(box(BAY * 2.6, 0.62, 0.9, white, c2, 0.31, FRONT - 0.6));
    const display: Group[] = [];
    const stands: Group[] = [];
    for (let k = 0; k < 6; k++) {
      const x = c2 - 3.2 + k * 1.28;
      const st = new Group();
      st.add(box(0.26, 0.02, 0.26, metal, 0, 0.01, 0));
      st.add(box(0.03, k % 2 ? 0.36 : 0.12, 0.03, metal, 0, k % 2 ? 0.18 : 0.06, 0));
      if (k % 2 === 0) st.add(box(0.36, 0.02, 0.26, metal, 0, 0.13, 0));
      st.position.set(x, 0.62, FRONT - 0.6);
      tech.group.add(st);
      stands.push(st);
      const item =
        k % 2 ? prop(BASE, 'kulaklik', { h: 0.24 }) : prop(BASE, 'laptop', { w: 0.34 }, laptopPrep);
      item.position.set(x, k % 2 ? 0.86 : 0.76, FRONT - 0.6);
      item.rotation.y = k % 2 ? 0 : (r() - 0.5) * 0.4;
      tech.group.add(item);
      display.push(item);
    }
    const cam = prop(BASE, 'kamera', { h: 0.28 });
    cam.position.set(c2 + 3.9, CEIL - 0.25, FRONT - 0.15);
    cam.rotation.y = Math.PI * 0.85;
    tech.group.add(cam);
    const theftPane = tech.panes[1];
    // what is left in a broken frame: crazed, whiter than clear glass
    const crazed = glassM.clone();
    crazed.opacity = 0.42;
    crazed.color.set(0xd6e6ea);
    const theftHole = brokenPane(BAY - 0.08, CEIL - 0.3, 5, crazed);
    theftHole.position.set(c2, 0.3 + (CEIL - 0.3) / 2, FRONT);
    theftHole.visible = false;
    const theftShards = shards(small ? 60 : 130, c2, FRONT + 0.05, 1.6, 1, 21);
    const theftShardsIn = shards(small ? 25 : 60, c2, FRONT - 1.2, 0.6, 1, 22);
    theftShardsIn.position.y = 0.62;
    theftShards.visible = theftShardsIn.visible = false;
    scene.add(theftHole, theftShards, theftShardsIn);
    const theftAt = new Vector3(c2, 1.3, FRONT + 0.05);
    const theftBurst = makeSparks(() => theftAt, small ? 60 : 120, 0xcfeeff);
    scene.add(theftBurst.points);
    const thief = realPerson(BASE, 'insan', 0.08);
    scene.add(thief.group);
    const bag = box(0.42, 0.3, 0.2, new MeshStandardMaterial({ color: 0x15161a, roughness: 0.8 }));
    bag.position.set(0, 0.62, 0.3);
    bag.visible = false;
    thief.group.add(bag);
    // the alarm: a red beacon on the fascia
    const beaconAt = new Vector3(c2 - 3.6, CEIL + 0.5, FRONT + 0.6);
    const beacon = glow(0xff2a1a, 0.5, 1.6);
    beacon.position.copy(beaconAt);
    const alarm = new PointLight(0xff2a1a, 0, 18, 1.4);
    alarm.position.set(beaconAt.x, beaconAt.y - 0.3, beaconAt.z + 1);
    scene.add(beacon, alarm);

    /* -------------------------------------------- 3. textiles and the burst pipe */
    const c3 = SHOP[2];
    const textiles = shell(c3, 0xd2c9bd, 'EV TEKSTİLİ', 0);
    const stacks: [number, number, number, number][] = [];
    for (const ux of [c3 - 2.8, c3, c3 + 2.8]) {
      const { ys } = unit(textiles.group, ux, BACK + 0.25, 2.6, 2.3, 0.42, 5, oak);
      for (const y of ys.slice(0, 4))
        for (let k = 0; k < 5; k++)
          stacks.push([ux - 1.0 + k * 0.5, y, BACK + 0.3, 3 + Math.floor(r() * 3)]);
    }
    for (const tz of [-12.8, -10.4]) {
      textiles.group.add(box(2.4, 0.8, 1, oak, c3 - 1.2, 0.4, tz));
      for (let k = 0; k < 4; k++)
        for (const dz of [-0.22, 0.22])
          stacks.push([c3 - 2.1 + k * 0.6, 0.8, tz + dz, 2 + Math.floor(r() * 4)]);
    }
    const cloth = surface(BASE, {
      map: 'kumas',
      normal: 'kumas-n',
      repeat: [1, 1],
      roughness: 0.95,
      normalScale: 0.8,
    });
    textiles.group.add(textileStacks(stacks, 4, cloth));
    // stock still in its boxes at the back, on the floor
    const boxes: Group[] = [];
    for (const [x, y, z, ry] of [
      [c3 + 1.6, 0, -14.6, 0.1],
      [c3 + 2.1, 0, -14.1, -0.2],
      [c3 + 1.7, 0.34, -14.45, 0.4],
      [c3 + 3.4, 0, -12.6, 0.05],
      [c3 + 3.6, 0, -13.2, -0.1],
      // a delivery just unpacked, right where the water comes down
      [c3 + 0.3, 0, -13.1, 0.3],
      [c3 + 0.7, 0, -12.6, -0.25],
      [c3 + 0.45, 0.34, -12.9, 0.15],
    ] as const) {
      const b = prop(BASE, 'koli', { h: 0.34 });
      b.position.set(x, y + 0.04, z);
      b.rotation.y = ry;
      textiles.group.add(b);
      boxes.push(b);
    }
    // the ceiling tile that gives way, and the hole behind it
    const holeAt = new Vector3(c3 + 1, CEIL, -13.5);
    const hole = box(
      0.6,
      0.01,
      0.6,
      new MeshBasicMaterial({ color: 0x0a0a0a }),
      holeAt.x,
      CEIL - 0.005,
      holeAt.z,
    );
    hole.visible = false;
    const tile = new Group();
    tile.add(box(0.6, 0.02, 0.6, ceilingM, 0.3, 0, 0));
    tile.position.set(holeAt.x - 0.3, CEIL - 0.02, holeAt.z);
    scene.add(hole, tile);
    const dropC = new Color(0x9fb8c8);
    const stream = new Swarm(
      small ? 200 : 420,
      0.12,
      (p) => {
        p.x = holeAt.x + (Math.random() - 0.5) * 0.3;
        p.y = CEIL - 0.05;
        p.z = holeAt.z + (Math.random() - 0.5) * 0.3;
        p.vx = (Math.random() - 0.5) * 0.3;
        p.vy = -1 - Math.random() * 1.5;
        p.vz = (Math.random() - 0.5) * 0.3;
        p.max = 0.9;
      },
      (age, out) => out.copy(dropC).multiplyScalar(1 - age * 0.4),
      true,
      -9.8,
    );
    const splashAt = new Vector3(holeAt.x, 0.15, holeAt.z);
    const splash = makeSparks(() => splashAt, small ? 90 : 200, 0xb8ccd6);
    (splash.points.material as PointsMaterial).size = 0.1;
    // the jet itself: a column of water widening as it falls from the hole to the floor
    const jet = new Mesh(
      new CylinderGeometry(0.06, 0.15, CEIL - 0.04, 14, 1, true),
      new MeshStandardMaterial({
        color: 0xd8e6ec,
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
        emissive: 0x2c3a42,
        depthWrite: false,
      }),
    );
    // foam rings spreading on the surface where the jet hits
    const foamM = new MeshBasicMaterial({
      color: 0xdfe6e4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const foam = [0, 1, 2].map(() => {
      const f = new Mesh(new RingGeometry(0.16, 0.24, 28), foamM.clone());
      f.rotation.x = -Math.PI / 2;
      f.position.set(holeAt.x, 0, holeAt.z);
      scene.add(f);
      return f;
    });
    jet.position.set(holeAt.x, (CEIL - 0.04) / 2, holeAt.z);
    jet.visible = false;
    scene.add(jet, stream.points, splash.points);
    const water = new FloorWater(8.6, 7.8);
    water.mesh.position.set(c3, 0, -12);
    scene.add(water.mesh);
    // large screens: a small mirror under the ripples shows the shelves in the water
    const mirror = small
      ? null
      : new Reflector(new PlaneGeometry(8.6, 7.8), {
          textureWidth: 512,
          textureHeight: 512,
          color: new Color(0x4a4e48),
        });
    if (mirror) {
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.set(c3, 0, -12);
      mirror.visible = false;
      scene.add(mirror);
      water.mesh.material.opacity = 0.7;
    }

    /* -------------------------------------------- 4. florist and the ball */
    const c4 = SHOP[3];
    const florist = shell(c4, 0xbcc6b2, 'ÇİÇEK', 2, 0xfff3e2, true);
    // tiered stands of potted plants along the back wall: higher steps nearer the wall
    const plant = (x: number, y: number, z: number, big: boolean) => {
      const pl = prop(BASE, big ? 'bitki2' : 'bitki3', {
        h: big ? 0.5 + r() * 0.15 : 0.28 + r() * 0.06,
      });
      pl.position.set(x, y, z);
      pl.rotation.y = r() * 6;
      florist.group.add(pl);
    };
    const per = small ? 4 : 5;
    for (const ux of [c4 - 2.75, c4, c4 + 2.75]) {
      for (let k = 0; k < 3; k++) {
        const y = 0.3 + k * 0.4;
        const z = BACK + 1.25 - k * 0.42;
        florist.group.add(box(2.6, y, 0.42, wood, ux, y / 2, z));
        for (let j = 0; j < per; j++)
          plant(ux - 1.05 + (j * 2.1) / (per - 1), y, z + (r() - 0.5) * 0.08, (j + k) % 3 === 0);
      }
    }
    // tall plants on the floor along the side walls
    for (const [x, z] of [
      [c4 - 3.7, -9.4],
      [c4 - 3.75, -11.2],
      [c4 - 3.7, -13.1],
      [c4 + 3.75, -13.4],
    ] as const) {
      const pl = prop(BASE, 'bitki1', { h: 1.5 + r() * 0.4 });
      pl.position.set(x, 0.04, z);
      pl.rotation.y = r() * 6;
      florist.group.add(pl);
    }
    for (let k = 0; k < (small ? 3 : 6); k++)
      plant(c4 - 3.2 + (k % 2) * 0.5, 0.04, -10.2 - k * 0.55, true);
    // a display table in the middle
    florist.group.add(box(2.2, 0.75, 1.1, wood, c4 + 0.3, 0.375, -11.4));
    for (let k = 0; k < (small ? 6 : 10); k++)
      plant(c4 - 0.6 + (k % 5) * 0.45, 0.75, -11.65 + Math.floor(k / 5) * 0.5, k % 4 === 0);
    // a few plants outside by the door, as florists do
    for (let k = 0; k < 3; k++) {
      const pl = prop(BASE, k === 1 ? 'bitki2' : 'bitki3', { h: k === 1 ? 0.6 : 0.34 });
      pl.position.set(c4 + 2.6 + k * 0.5, 0, FRONT + 0.6);
      pl.rotation.y = r() * 6;
      scene.add(pl);
    }
    const glassBay = c4 - BAY;
    const hitAt = new Vector3(glassBay + 0.3, 1.15, FRONT);
    const crackM = new MeshBasicMaterial({
      map: crackTexture(41),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const crack = new Mesh(new PlaneGeometry(2.4, 2.4), crackM);
    crack.position.set(hitAt.x, hitAt.y, FRONT + 0.01);
    scene.add(crack);
    const glassHole = brokenPane(BAY - 0.08, CEIL - 0.3, 9, crazed);
    glassHole.position.set(glassBay, 0.3 + (CEIL - 0.3) / 2, FRONT);
    glassHole.visible = false;
    const glassShards: InstancedMesh[] = [
      shards(small ? 60 : 140, glassBay, FRONT - 0.1, 1.8, -1, 31),
      shards(small ? 25 : 50, glassBay, FRONT + 0.1, 0.8, 1, 32),
    ];
    for (const s of glassShards) {
      s.visible = false;
      scene.add(s);
    }
    scene.add(glassHole);
    const glassBurst = makeSparks(() => hitAt, small ? 70 : 150, 0xcfeeff);
    scene.add(glassBurst.points);
    const ball = prop(BASE, 'top', { h: 0.22 });
    scene.add(ball);

    /* -------------------------------------------- 5. decoration and the earthquake */
    const c5 = SHOP[4];
    const decor = shell(c5, 0xd3cdc3, 'DEKORASYON', 1);
    const fallers: Faller[] = [];
    const vases = ['vazo1', 'vazo2', 'vazo3', 'vazo4', 'vazo5'] as const;
    const VASE_H: Record<string, number> = {
      vazo1: 0.38,
      vazo2: 0.3,
      vazo3: 0.32,
      vazo4: 0.42,
      vazo5: 0.5,
    };
    const units: { u: Group; tips: boolean; x: number }[] = [];
    // how the units left standing end up: leaning (rad) and walked off the wall (m)
    const LEAN = [0, 0.035, -0.05];
    const WALK = [0, 0.1, 0.18];
    [c5 - 2.8, c5, c5 + 2.8].forEach((ux, ui) => {
      const { u, ys } = unit(decor.group, ux, BACK + 0.25, 2.6, 2.3, 0.4, 4, white, oak);
      const tips = ui === 0;
      units.push({ u, tips, x: ux });
      const per = small ? 4 : 6;
      for (const [si, y] of ys.entries())
        for (let k = 0; k < per; k++) {
          const name = vases[(k + si + ui) % vases.length] ?? 'vazo1';
          const v = prop(BASE, name, { h: (VASE_H[name] ?? 0.35) * (si === 0 ? 1.2 : 1) });
          const from = new Vector3(ux - 1.05 + (k * 2.1) / (per - 1), y, BACK + 0.27);
          v.position.copy(from);
          v.rotation.y = r() * 6;
          decor.group.add(v);
          // on the unit that topples everything goes; elsewhere about half falls
          const falls = tips || r() < 0.45;
          const lie = new Vector3((Math.PI / 2) * (r() < 0.5 ? 1 : -1), r() * 6, (r() - 0.5) * 0.6);
          fallers.push({
            o: v,
            from,
            to: new Vector3(
              from.x + (r() - 0.5) * (tips ? 3 : 1.2),
              0.12,
              BACK + (tips ? 0.6 + r() * 2.4 : 0.9 + r() * 1.2),
            ),
            rot: falls
              ? lie
              : new Vector3((r() - 0.5) * 0.12, (r() - 0.5) * 0.8, (r() - 0.5) * 0.12),
            // most are down by the time the shaking peaks; a few are still falling
            at: !falls ? 4.64 : r() < 0.12 ? 4.88 + r() * 0.06 : 4.62 + r() * 0.2,
            falls,
          });
          const f = fallers[fallers.length - 1];
          if (f && !falls) {
            // it rides along with its leaning unit and slides a little on its board
            const lean = LEAN[ui] ?? 0;
            f.to.set(
              from.x + 0.06 - from.y * lean + (r() - 0.5) * 0.12,
              from.y,
              from.z + (WALK[ui] ?? 0) + r() * 0.05,
            );
            f.rot.z += lean;
          }
        }
    });
    // the table in the middle, its vases slide and tip over
    const TX = c5 + 1.4;
    const TZ = -11.6;
    decor.group.add(box(2, 0.06, 1, oak, TX, 0.74, TZ));
    decor.group.add(
      box(0.06, 0.72, 0.9, oak, TX - 0.9, 0.36, TZ),
      box(0.06, 0.72, 0.9, oak, TX + 0.9, 0.36, TZ),
    );
    for (let k = 0; k < 4; k++) {
      const name = vases[(k * 2) % vases.length] ?? 'vazo2';
      const v = prop(BASE, name, { h: VASE_H[name] ?? 0.35 });
      const from = new Vector3(TX - 0.7 + k * 0.45, 0.77, TZ + (k % 2 ? 0.2 : -0.2));
      v.position.copy(from);
      decor.group.add(v);
      const off = k === 3;
      fallers.push({
        o: v,
        from,
        to: off
          ? new Vector3(TX + 1.3, 0.12, TZ + 0.5)
          : new Vector3(from.x + (r() - 0.5) * 0.3, 0.88, from.z + (r() - 0.5) * 0.2),
        rot: new Vector3(Math.PI / 2, r() * 6, 0),
        at: 4.66 + k * 0.05,
        falls: true,
      });
    }
    // pendant lamps over the table
    const lamps: Group[] = [];
    const bulbs: Object3D[] = [];
    for (const lx of [-0.3, 0.4, 1.1]) {
      const pend = new Group();
      const l = prop(BASE, 'avize', { h: 0.95 });
      l.position.y = -0.95;
      pend.add(l);
      const bulb = glow(0xfff0d0, 0.5, 1.6);
      bulb.position.y = -0.78;
      pend.add(bulb);
      bulbs.push(bulb);
      pend.position.set(TX + lx - 0.4, CEIL, TZ);
      scene.add(pend);
      lamps.push(pend);
    }
    // a crack runs diagonally down from the ceiling corner across the back wall; the few
    // flakes of plaster it sheds lie on the floor below it
    const wallCrack = new Mesh(
      new PlaneGeometry(2.6, 1.3),
      new MeshBasicMaterial({
        map: wallCrackTexture(77),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    wallCrack.position.set(c5 + 0.2, CEIL - 0.65, BACK + 0.11);
    scene.add(wallCrack);
    const plasterM = new MeshStandardMaterial({ color: 0xd9d4ca, roughness: 1 });
    const plaster: Faller[] = [];
    for (let k = 0; k < (small ? 5 : 8); k++) {
      const s = 0.025 + r() * 0.05;
      const p = box(s, s * 0.4, s * 0.8, plasterM);
      const from = new Vector3(c5 - 0.8 + r() * 1.8, CEIL - 0.3 - r() * 0.6, BACK + 0.15);
      p.position.copy(from);
      p.visible = false;
      scene.add(p);
      plaster.push({
        o: p,
        from,
        to: new Vector3(from.x + (r() - 0.5) * 0.6, s * 0.2 + 0.04, BACK + 0.6 + r() * 0.7),
        rot: new Vector3(r() * 3, r() * 3, r() * 3),
        at: 4.7 + r() * 0.15,
        falls: true,
      });
    }
    const dustC = new Color(0xbdb6aa);
    const dust = new Swarm(
      small ? 80 : 160,
      1.4,
      (p) => {
        p.x = c5 + (Math.random() - 0.5) * 8;
        p.y = 0.2 + Math.random() * 3;
        p.z = -12 + (Math.random() - 0.5) * 7;
        p.vx = (Math.random() - 0.5) * 0.2;
        p.vy = (Math.random() - 0.3) * 0.15;
        p.vz = (Math.random() - 0.5) * 0.2;
        p.max = 2.5 + Math.random() * 2;
      },
      (age, out) => out.copy(dustC).multiplyScalar(0.09 * (1 - Math.abs(age - 0.5) * 2)),
      true,
    );
    scene.add(dust.points);

    /* -------------------------------------------------------- street furniture */
    // lamps on both sides; on the shops' side they stand in line with the piers
    for (let x = -35; x <= 35; x += 14) {
      const l = streetLamp();
      l.position.set(x, 0, 5.4);
      l.rotation.y = Math.PI / 2;
      l.scale.setScalar(0.75);
      scene.add(l);
      if (Math.abs(x) < 25) {
        const p = new PointLight(0xffd6a0, 40, 24, 1.5);
        p.position.set(x, 5.3, 4.2);
        scene.add(p);
      }
    }
    for (const x of [-31.5, -22.5, -4.5, 13.5, 31.5]) {
      const l = streetLamp();
      l.position.set(x, 0, FRONT + 2.4);
      l.rotation.y = -Math.PI / 2;
      l.scale.setScalar(0.75);
      scene.add(l);
    }
    // warm light washing up the facades above the shops and across the street
    for (const [x, z] of [
      [-15, FRONT + 3],
      [0, FRONT + 3],
      [15, FRONT + 3],
      [-12, 6],
      [12, 6],
    ] as const) {
      const p = new PointLight(0xffb36b, small ? 40 : 50, 16, 1.4);
      p.position.set(x, 7.5, z);
      scene.add(p);
    }
    // planters with small trees down the middle
    const planterM = worn(BASE, 2.6, 0.6, 0x7d7a74);
    for (let x = -35; x <= 35; x += 14) {
      scene.add(box(2.6, 0.55, 1.1, planterM, x, 0.275, 1.6));
      for (const dx of [-0.6, 0.6]) {
        const t = prop(BASE, 'bitki1', { h: 1.9 });
        t.position.set(x + dx, 0.05, 1.6);
        t.rotation.y = r() * 6;
        scene.add(t);
      }
    }

    /* -------------------------------------------------------- shields */
    const shields = SHOP.map((x) => {
      const d = makeShield(4.4, 0x6fe3d4);
      d.position.set(x, 0, FRONT + 0.6);
      d.scale.setScalar(0.001);
      scene.add(d);
      return d;
    });

    const DUSK = new Color(2.2, 2.0, 2.4);
    const NIGHT = new Color(1, 1, 1);
    const tmp = new Color();
    const v = new Vector3();
    let last = 0;
    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tall : path).apply(camera, s);
      const fresh = s > 5.65 || s < 0.05;

      /* dusk at the start and the end, night in between */
      const night = seg(s, 0.3, 1.2) * (1 - seg(s, 5.4, 6));
      dome.material.color.copy(tmp.copy(DUSK).lerp(NIGHT, night));
      hemi.intensity = lerp(0.95, 0.5, night);
      moon.intensity = lerp(0.7, 0.35, night);

      /* 1: sparks at the fuse box, the shelf beside it catches fire, smoke fills the ceiling */
      if (s > 0.62 && last <= 0.62) fuseSparks.burst(small ? 40 : 80);
      fuseSparks.rate = bump(s, 0.6, 0.65, 0.8, 0.9) * (small ? 20 : 40);
      const burn = bump(s, 0.72, 1.0, 1.35, 1.55);
      flames.rate = burn * (small ? 120 : 230);
      flamesHigh.rate = seg(s, 0.85, 1.05) * burn * (small ? 40 : 70);
      smoke.rate = bump(s, 0.78, 1.0, 1.45, 1.6) * (small ? 20 : 40);
      flicker(fireLight, t, burn * 14, 0.45);
      soot.material.opacity = fresh ? 0 : seg(s, 0.85, 1.4) * 0.55;

      /* 2: the thief walks up, smashes the window, empties the display and runs */
      const come = seg(s, 1.42, 1.78);
      const run = seg(s, 2.22, 2.62);
      const c2x = SHOP[1];
      thief.group.visible = s > 1.38 && s < 2.7;
      const facing = come >= 1 && run <= 0;
      thief.group.position.set(
        lerp(c2x - 16, c2x - 0.2, come) - run * 18,
        0,
        FRONT + 1.05 + run * 1.5,
      );
      thief.group.rotation.y = run > 0 ? Math.PI : facing ? Math.PI / 2 : 0;
      thief.walk(dt, come < 1 || run > 0 ? (run > 0 ? 1.9 : 1) : 0);
      const smashed = s > 1.84 && !fresh;
      if (theftPane) theftPane.visible = !smashed;
      theftHole.visible = smashed;
      theftShards.visible = theftShardsIn.visible = smashed;
      if (s > 1.84 && last <= 1.84) theftBurst.burst(small ? 60 : 120);
      // the display empties item by item; one stand is knocked over
      display.forEach((it, i) => {
        it.visible = fresh || s < 1.9 + i * 0.04;
      });
      const knocked = stands[2];
      if (knocked) {
        knocked.rotation.z = smashed && s > 1.98 ? 1.45 : 0;
        knocked.position.y = smashed && s > 1.98 ? 0.75 : 0.62;
      }
      bag.visible = s > 2.12;
      const ringing = s > 1.86 && s < 3.2;
      const pulse = ringing && Math.sin(t * 11) > 0;
      alarm.intensity = pulse ? 12 : 0;
      beacon.visible = pulse;

      /* 3: the tile above the shelves gives way, water pours, the floor floods, then drains */
      const burst = s > 2.62 && !fresh;
      hole.visible = burst;
      tile.rotation.z = burst ? -1.25 : 0;
      tile.position.y = burst ? CEIL - 0.03 : CEIL - 0.02;
      const pour = bump(s, 2.62, 2.7, 3.35, 3.5);
      stream.rate = pour * (small ? 140 : 280);
      jet.visible = pour > 0.05;
      jet.scale.set(0.4 + pour * 0.6, 1, 0.4 + pour * 0.6);
      splash.rate = pour * (small ? 40 : 80);
      const level = lerp(0, 0.13, seg(s, 2.7, 3.15)) * (1 - seg(s, 3.55, 3.9));
      water.update(t, level, pour);
      splashAt.y = 0.06 + level;
      foam.forEach((f, i) => {
        const k = (t * 0.9 + i / 3) % 1;
        f.scale.setScalar(0.6 + k * 3.2);
        f.position.y = 0.045 + level;
        f.visible = water.mesh.visible;
        f.material.opacity = (1 - k) * 0.3 * pour;
      });
      if (mirror) {
        mirror.visible = water.mesh.visible;
        mirror.position.y = 0.005 + level;
      }
      const wet = fresh ? 0 : seg(s, 2.8, 3.2);
      // the boxes share one material: darken it as the cardboard soaks up water
      boxes[0]?.traverse((o) => {
        if (o instanceof Mesh) {
          const m = o.material as MeshStandardMaterial;
          const dry = (m.userData.dry as Color | undefined) ?? m.color.clone();
          m.userData.dry = dry;
          m.color.copy(dry).multiplyScalar(1 - wet * 0.45);
        }
      });

      /* 4: a stray ball bounces down the street and through the florist's window */
      const kick = seg(s, 3.55, 3.92);
      const inside = seg(s, 3.92, 4.25);
      const bx = lerp(SHOP[3] - 14, hitAt.x, kick);
      const bz = lerp(-1.5, FRONT, kick);
      const hop =
        Math.abs(Math.sin(kick * Math.PI * 3)) * 1.1 * (1 - kick) + kick * (hitAt.y - 0.11);
      ball.visible = s > 3.5 && !fresh;
      if (kick < 1) ball.position.set(bx, hop, bz);
      else
        ball.position.set(
          hitAt.x + inside * 0.4,
          Math.max(0, lerp(hitAt.y - 0.11, 0, inside * 1.6)) +
            Math.abs(Math.sin(inside * 8)) * 0.15 * (1 - inside),
          FRONT - inside * 1.4,
        );
      ball.rotation.z += dt * 6 * (kick < 1 || inside < 1 ? 1 : 0);
      const broken = s > 3.97 && !fresh;
      crackM.opacity = s > 3.92 && s < 3.97 ? 1 : 0;
      const pane = florist.panes[0];
      if (pane) pane.visible = !broken;
      glassHole.visible = broken;
      for (const g of glassShards) g.visible = broken;
      if (s > 3.97 && last <= 3.97) glassBurst.burst(small ? 70 : 150);

      /* 5: the earthquake: everything shakes, a unit topples, vases fall, plaster drops */
      const quake = bump(s, 4.6, 4.7, 5.05, 5.3);
      if (quake > 0) {
        camera.position.x += Math.sin(t * 37) * 0.03 * quake;
        camera.position.y += Math.sin(t * 29) * 0.025 * quake;
        camera.rotation.z += Math.sin(t * 23) * 0.012 * quake;
      }
      const down = fresh ? 0 : seg(s, 4.66, 4.86);
      const moved = fresh ? 0 : seg(s, 4.64, 4.84);
      units.forEach(({ u, tips, x }, i) => {
        // it comes to rest propped on what fell before it
        u.rotation.x = tips ? (Math.PI / 2 - 0.32) * down * down : 0;
        // the units left standing have walked off the wall and lean a little
        u.rotation.z = (LEAN[i] ?? 0) * moved;
        u.position.x = x + Math.sin(t * 31 + x) * 0.02 * quake + (tips ? 0 : 0.06 * moved);
        u.position.z = BACK + 0.25 + (WALK[i] ?? 0) * moved;
      });
      for (const f of [...fallers, ...plaster]) {
        const k = fresh ? 0 : seg(s, f.at, f.at + (f.falls ? 0.14 : 0.2));
        if (f.o.parent === scene) f.o.visible = k > 0;
        v.copy(f.from).lerp(f.to, k);
        if (f.falls) v.y = lerp(f.from.y, f.to.y, k * k) + Math.sin(k * Math.PI) * 0.15;
        f.o.position.copy(v);
        f.o.rotation.set(f.rot.x * k, f.o.rotation.y, f.rot.z * k);
        if (quake > 0 && k < 1) f.o.position.x += Math.sin(t * 40 + f.from.z) * 0.01 * quake;
      }
      lamps.forEach((l, i) => {
        l.rotation.z = Math.sin(t * 5.5 + i) * 0.28 * quake;
        l.rotation.x = Math.cos(t * 4.6 + i) * 0.18 * quake;
        // the cord of the last lamp snaps: it lies on the floor, its bulb out
        const fell = i === 2 && !fresh && s > 4.84;
        l.position.y = fell ? 0.3 : CEIL;
        if (fell) l.rotation.set(0, 0, 1.45);
        const b = bulbs[i];
        if (b) b.visible = !fell;
      });
      wallCrack.material.opacity = fresh ? 0 : seg(s, 4.66, 4.74);
      dust.rate = bump(s, 4.75, 4.9, 5.3, 5.6) * (small ? 30 : 60);

      /* 6: every shop under its shield */
      shields.forEach((d, i) => {
        d.scale.setScalar(Math.max(0.001, seg(s, 5.55 + i * 0.06, 5.85 + i * 0.06)));
        d.rotation.y = t * 0.2;
      });

      fuseSparks.update(dt);
      flames.update(dt);
      flamesHigh.update(dt);
      smoke.update(dt);
      theftBurst.update(dt);
      stream.update(dt);
      splash.update(dt);
      glassBurst.update(dt);
      dust.update(dt);
      last = s;
    };
  });
};

export default init;
