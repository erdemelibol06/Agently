/**
 * DASK, one take around a slice of ground floating in the dark before dawn, cut open like a
 * diorama. The camera dives down the cut face to the fault: it breaks and seismic rings climb
 * to the surface → a cut-away apartment block shakes and cracks → what follows the quake: a
 * fire, a gas explosion, a tsunami at the shore, a landslide on the hill → back in the cut-away
 * flat the belongings fade to glass: DASK covers the building only. Covered buildings get a
 * cyan outline. Stations: 0 opening, 1 fault, 2 shaking, 3 after the quake, 4 belongings, 5 end.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  DodecahedronGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Plane,
  Points,
  PointsMaterial,
  RingGeometry,
  SRGBColorSpace,
  type PerspectiveCamera,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  BoxGeometry,
  bump,
  Color,
  DoubleSide,
  flicker,
  glowMat,
  Group,
  Journey,
  lerp,
  makeCar,
  makeFire,
  makeHouse,
  makeSmoke,
  makeSparks,
  makeTower,
  makeTree,
  mat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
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
  const tall = make(0, 1.2, 0.12);
  return (camera: PerspectiveCamera, s: number) => {
    (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
  };
}

const CYAN = 0x4fe0e8;
/** Slab: x −32…32, z −16…16 (front face at z = 16), top at y = 0, bottom at y = −26. */
const X0 = -32;
const X1 = 32;
const Z = 16;
const BOTTOM = -26;
/** The fault dips to the right: its x at depth y. */
const xf = (y: number) => -3 - y * 0.32;
const HYPO = new Vector3(xf(-19), -19, Z + 0.05);

const STRATA = [0x4a3626, 0x8a5a36, 0xb88a55, 0x7a6a58, 0x5a5249, 0x3a3633];
const LEFT = [0, -1.2, -4.5, -8.5, -13, -19, BOTTOM];
const RIGHT = [0, -2.6, -5.9, -9.9, -14.4, -20.4, BOTTOM];

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x0f0d0b, fog: [80, 230], exposure: 1.2 }, (world) => {
    const { scene, camera, small, renderer } = world;
    renderer.localClippingEnabled = true;
    addLights(scene, 0x8fa8c8, 0x2a1e14, 0xbcd0ff, 0.85);
    const front = new DirectionalLight(0xffd9b0, 0.9);
    front.position.set(-10, 6, 40);
    scene.add(front);

    // the void around the slice: a deep blue before dawn, warm dark below
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#0c1824');
      gr.addColorStop(0.42, '#1b2a36');
      gr.addColorStop(0.52, '#141512');
      gr.addColorStop(1, '#0f0d0b');
      g.fillStyle = gr;
      g.fillRect(0, 0, 4, 256);
    }
    const skyTex = new CanvasTexture(c);
    skyTex.colorSpace = SRGBColorSpace;
    const sky = new Mesh(
      new SphereGeometry(300, 24, 12),
      new MeshBasicMaterial({ map: skyTex, side: BackSide, fog: false, depthWrite: false }),
    );
    scene.add(sky);
    // dust floating in the void
    const dr = rng(41);
    const dustP = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i++) {
      dustP[i * 3] = (dr() - 0.5) * 160;
      dustP[i * 3 + 1] = (dr() - 0.6) * 90;
      dustP[i * 3 + 2] = (dr() - 0.5) * 140;
    }
    const dustG = new BufferGeometry();
    dustG.setAttribute('position', new BufferAttribute(dustP, 3));
    const motes = new Points(
      dustG,
      new PointsMaterial({ color: 0x9fb4c4, size: 0.18, transparent: true, opacity: 0.55 }),
    );
    scene.add(motes);

    /* ------------------------------------------------ the slice of ground */
    const leftBlock = new Group();
    const rightBlock = new Group();
    scene.add(leftBlock, rightBlock);
    STRATA.forEach((col, i) => {
      const m = mat(col, 0.95);
      const lt = LEFT[i] ?? 0;
      const lb = LEFT[i + 1] ?? BOTTOM;
      leftBlock.add(
        profile(
          [
            [X0, lt],
            [xf(lt), lt],
            [xf(lb), lb],
            [X0, lb],
          ],
          Z * 2,
          m,
          0,
        ),
      );
      const rt = RIGHT[i] ?? 0;
      const rb = RIGHT[i + 1] ?? BOTTOM;
      const pts: [number, number][] =
        i === 0
          ? [
              [xf(rt), rt],
              [22, rt],
              [25.5, -2.2],
              [X1, -2.2],
              [X1, rb],
              [xf(rb), rb],
            ]
          : [
              [xf(rt), rt],
              [X1, rt],
              [X1, rb],
              [xf(rb), rb],
            ];
      rightBlock.add(profile(pts, Z * 2, m, 0));
    });
    // grass on top, pebbles and old roots in the cut face
    const grass = mat(0x3c4a2c, 1);
    leftBlock.add(box(xf(0) - X0, 0.12, Z * 2, grass, (X0 + xf(0)) / 2, 0.06, 0));
    rightBlock.add(box(22 - xf(0), 0.12, Z * 2, grass, (22 + xf(0)) / 2, 0.06, 0));
    const pr = rng(9);
    const stone = new DodecahedronGeometry(0.4, 0);
    for (let i = 0; i < (small ? 40 : 80); i++) {
      const y = -1.5 - pr() * 23;
      const x = X0 + 1 + pr() * (X1 - X0 - 2);
      if (Math.abs(x - xf(y)) < 0.8) continue;
      const p = new Mesh(stone, mat(i % 3 ? 0x6e6458 : 0x9a8a74, 0.9));
      p.position.set(x, y, Z + 0.05);
      p.scale.set(0.5 + pr(), 0.4 + pr() * 0.6, 0.3);
      (x < xf(y) ? leftBlock : rightBlock).add(p);
    }
    // the sea at the right end of the slice
    const seaBox = new Mesh(
      new BoxGeometry(X1 - 24.5, 1.7, Z * 2),
      new MeshStandardMaterial({
        color: 0x1f6f86,
        transparent: true,
        opacity: 0.72,
        roughness: 0.15,
        metalness: 0.2,
      }),
    );
    seaBox.position.set((X1 + 24.5) / 2, -1.35, 0);
    const sea = new Water(X1 - 24.5, Z * 2, 0x2b8fa6, 0.85);
    sea.mesh.position.x = (X1 + 24.5) / 2;
    rightBlock.add(seaBox, sea.mesh);

    // the fault: a seam of light on the cut face and a scar on the surface
    const faultLen = Math.hypot(xf(BOTTOM) - xf(0), BOTTOM);
    const seamM = new MeshBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.3,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const seam = new Mesh(new PlaneGeometry(0.28, faultLen), seamM);
    seam.position.set((xf(0) + xf(BOTTOM)) / 2, BOTTOM / 2, Z + 0.06);
    seam.rotation.z = Math.atan(0.32);
    scene.add(seam);
    const hypo = new Mesh(new SphereGeometry(0.5, 16, 10), glowMat(CYAN, 2));
    hypo.position.copy(HYPO);
    const hypoLight = new PointLight(CYAN, 0, 26, 1.6);
    hypoLight.position.set(HYPO.x, HYPO.y, HYPO.z + 3);
    scene.add(hypo, hypoLight);

    // seismic rings spreading over the cut face, clipped to it
    const clip = [
      new Plane(new Vector3(1, 0, 0), -X0),
      new Plane(new Vector3(-1, 0, 0), X1),
      new Plane(new Vector3(0, -1, 0), 0),
      new Plane(new Vector3(0, 1, 0), -BOTTOM),
    ];
    const rings = Array.from({ length: 6 }, () => {
      const m = new Mesh(
        new RingGeometry(0.94, 1, 96),
        new MeshBasicMaterial({
          color: CYAN,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
          side: DoubleSide,
          clippingPlanes: clip,
        }),
      );
      m.position.copy(HYPO).setZ(Z + 0.08);
      scene.add(m);
      return m;
    });

    /* ------------------------------------------------ the town on top */
    const covered: Group[] = [];
    // the cut-away block of flats, open towards the camera
    const flats = new Group();
    flats.position.set(-12, 0.12, 5.5);
    leftBlock.add(flats);
    const concrete = mat(0xd9d2c4, 0.85);
    const FW = 8;
    const FD = 7;
    const FH = 3;
    for (let f = 0; f <= 4; f++) flats.add(box(FW + 0.4, 0.3, FD + 0.4, concrete, 0, f * FH, 0));
    for (const x of [-FW / 2, FW / 2])
      for (const z of [-FD / 2, FD / 2]) flats.add(box(0.4, FH * 4, 0.4, concrete, x, FH * 2, z));
    flats.add(box(FW, FH * 4, 0.2, mat(0xcfc5b2, 0.9), 0, FH * 2, -FD / 2));
    const sideM = mat(0xc7bba5, 0.9);
    flats.add(box(0.2, FH * 4, FD, sideM, -FW / 2, FH * 2, 0));
    flats.add(box(0.2, FH * 4, FD, sideM, FW / 2, FH * 2, 0));
    // a low parapet at each floor edge, and wallpaper strips so floors read as homes
    const papers = [0xe6c9a8, 0xbfd3d6, 0xd8c0cc, 0xd3d6b4];
    for (let f = 0; f < 4; f++) {
      flats.add(box(FW, 0.5, 0.12, concrete, 0, f * FH + 0.4, FD / 2 - 0.05));
      flats.add(
        box(
          FW - 0.5,
          FH - 0.4,
          0.05,
          mat(papers[f] ?? 0xe6c9a8, 0.9),
          0,
          f * FH + FH / 2 + 0.1,
          -FD / 2 + 0.14,
        ),
      );
    }
    // belongings: each piece has its own material so it can fade to glass
    const goods: MeshStandardMaterial[] = [];
    const good = (
      color: number,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      glow = 0,
    ) => {
      const m = new MeshStandardMaterial({
        color,
        roughness: 0.7,
        flatShading: true,
        transparent: true,
        emissive: glow ? new Color(color) : new Color(0x000000),
        emissiveIntensity: glow,
      });
      goods.push(m);
      const mesh = box(w, h, d, m, x, y, z);
      flats.add(mesh);
      return mesh;
    };
    for (let f = 0; f < 4; f++) {
      const y = f * FH + 0.15;
      const k = f % 2;
      // sofa, table, wardrobe, lamp, television, bed: a different layout on each floor
      good(k ? 0x3f6aa8 : 0xb4573e, 2.6, 0.8, 1, k ? 1.8 : -1.8, y + 0.4, -2.3);
      good(k ? 0x3f6aa8 : 0xb4573e, 2.6, 0.5, 0.3, k ? 1.8 : -1.8, y + 1.0, -2.75);
      good(0x8a5a3a, 1.6, 0.1, 1, k ? -1.6 : 1.4, y + 0.8, 0.2);
      good(0x6a4a2e, 1.4, 2.3, 0.7, k ? -3.1 : 3.1, y + 1.15, -2.6);
      good(0x15171c, 1.4, 0.85, 0.08, k ? 3.2 : -3.2, y + 1.4, 0.4, 0);
      good(0x9fc7ff, 1.25, 0.72, 0.02, k ? 3.15 : -3.15, y + 1.4, 0.46, 0.9).rotation.y = k
        ? -Math.PI / 2
        : Math.PI / 2;
      good(0xffd38a, 0.3, 0.4, 0.3, k ? -0.2 : 0.4, y + 1.2, -2.6, 1.6);
      if (f === 2) good(0xe9e2d6, 2.2, 0.45, 1.6, 0.6, y + 0.25, -1.6);
    }
    const flatsLight = new PointLight(0xffd2a0, 30, 16, 1.4);
    flatsLight.position.set(-12, 6, 8.5);
    scene.add(flatsLight);
    const cracksM = mat(0x2a2522, 1);
    const cracks = [
      [-FW / 2 - 0.12, 4.2, 0, 2.2, 0.6],
      [FW / 2 + 0.12, 7.6, -1, 1.8, -0.5],
      [-FW / 2 - 0.12, 9.5, 1.5, 1.6, 0.4],
      [0, 6.1, -FD / 2 + 0.2, 1.4, 0.9],
    ].map(([x, y, z, h, rz], i) => {
      const cr = box(i === 3 ? 0.08 : 0.25, h ?? 1, i === 3 ? 0.08 : 0.08, cracksM, x, y, z);
      if (i < 3) cr.rotation.x = rz ?? 0;
      else cr.rotation.z = rz ?? 0;
      cr.scale.y = 0.001;
      flats.add(cr);
      return cr;
    });
    covered.push(flats);

    // a tower block on the other side of the fault, where the fire breaks out
    const tower = new Group();
    const tw = makeTower(7, 16, 7, 0x8d8a86, '#ffd9a0', 61);
    tower.add(tw);
    tower.position.set(8, 0.12, 1);
    rightBlock.add(tower);
    covered.push(tower);
    // a house by the sea, and one on the hill
    const shore = makeHouse(0xe3d6c2, 0x6b3a35);
    shore.group.position.set(15.5, 0.12, 7.5);
    shore.group.rotation.y = -0.2;
    rightBlock.add(shore.group);
    covered.push(shore.group);
    const hill = new Group();
    hill.add(
      profile(
        [
          [10, 0],
          [24, 0],
          [21, 4.2],
          [14, 6],
        ],
        12,
        mat(0x5a4632, 0.95),
        0,
      ),
    );
    hill.add(
      profile(
        [
          [10.2, 0.1],
          [23.8, 0.1],
          [21, 4.4],
          [14, 6.2],
        ],
        12.2,
        grass,
        0,
      ),
    );
    hill.position.z = -9;
    rightBlock.add(hill);
    const hillHouse = makeHouse(0xd8c7b2, 0x5a3b35);
    hillHouse.group.scale.setScalar(0.7);
    hillHouse.group.position.set(16.5, 5.9, -9);
    rightBlock.add(hillHouse.group);
    covered.push(hillHouse.group);
    const slide = new Group();
    slide.add(
      profile(
        [
          [19.5, 1.2],
          [23.6, 0.2],
          [21, 4.2],
          [18, 5],
        ],
        6,
        mat(0x6a5236, 0.95),
        0,
      ),
    );
    const boulders = [0, 1, 2, 3].map((i) => {
      const b = new Mesh(new DodecahedronGeometry(0.6 + (i % 2) * 0.3, 0), mat(0x7a6e60, 0.9));
      b.position.set(19.5 + i * 0.8, 3.6 - i * 0.6, -1.5 + i);
      slide.add(b);
      return b;
    });
    slide.position.z = -9;
    rightBlock.add(slide);

    // the rest of the town: low blocks, trees, a road with parked cars
    const tr = rng(77);
    for (let i = 0; i < 7; i++) {
      const x = -29 + i * 4.2;
      if (x > -17 && x < -7) continue;
      const b = makeTower(3.4, 4 + tr() * 7, 4, 0x6e6a66, '#ffcf8f', 200 + i);
      b.position.set(x, b.position.y + 0.12, -11 + tr() * 3);
      leftBlock.add(b);
    }
    for (let i = 0; i < (small ? 14 : 24); i++) {
      const t = makeTree(0.7 + tr() * 0.6, tr() < 0.5 ? 0x3d5a34 : 0x4e6a3a);
      const x = X0 + 2 + tr() * 50;
      const z = -14 + tr() * 28;
      if (
        Math.abs(x - xf(0)) < 1.2 ||
        (x > -17 && x < -7 && z > 1) ||
        (x > 4 && x < 12 && z > -3 && z < 5)
      )
        continue;
      t.position.set(x, 0.12, z);
      (x < xf(0) ? leftBlock : rightBlock).add(t);
    }
    leftBlock.add(box(xf(0) - X0, 0.04, 3.2, mat(0x2e2d31, 0.9), (X0 + xf(0)) / 2, 0.14, 12.6));
    rightBlock.add(box(22 - xf(0), 0.04, 3.2, mat(0x2e2d31, 0.9), (22 + xf(0)) / 2, 0.14, 12.6));
    [-24, -5, 12].forEach((x, i) => {
      const car = makeCar([0x9a3b32, 0x3b5a7a, 0xc9c2b4][i] ?? 0x888888, 'hatch');
      car.group.scale.setScalar(0.7);
      car.group.position.set(x, 0.14, 12.6);
      (x < xf(0) ? leftBlock : rightBlock).add(car.group);
    });

    // cyan outlines: the buildings DASK covers
    const outlines = covered.map((grp) => {
      grp.updateMatrixWorld(true);
      const bb = new Vector3();
      const size = new Vector3();
      // measure the group in its own space
      const b3 = {
        min: new Vector3(Infinity, Infinity, Infinity),
        max: new Vector3(-Infinity, -Infinity, -Infinity),
      };
      grp.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const geo = (o as Mesh).geometry;
        geo.computeBoundingBox();
        const gb = geo.boundingBox;
        if (!gb) return;
        for (const corner of [gb.min, gb.max]) {
          bb.copy(corner).applyMatrix4(o.matrixWorld);
          grp.worldToLocal(bb);
          b3.min.min(bb);
          b3.max.max(bb);
        }
      });
      b3.max.sub(b3.min);
      size.copy(b3.max).addScalar(0.4);
      const line = new LineSegments(
        new EdgesGeometry(new BoxGeometry(size.x, size.y, size.z)),
        new LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0 }),
      );
      line.position.copy(b3.min).addScaledVector(b3.max, 0.5);
      grp.add(line);
      return line;
    });

    /* ------------------------------------------------ after the quake */
    const fireAt = new Vector3(8 + 1.5, 7.5, 1 + 3.6);
    const fire = makeFire(fireAt, 1.6, 0.6, small ? 140 : 260, small ? 1.0 : 0.9);
    const smoke = makeSmoke(fireAt.clone().setY(9), small ? 50 : 100, 0x2e2b2a);
    const fireLight = new PointLight(0xff7a2a, 0, 22, 1.4);
    fireLight.position.set(9.5, 7.5, 7);
    const blastAt = new Vector3(6.2, 3.2, 4.7);
    const blast = makeSparks(() => blastAt, small ? 80 : 160, 0xff9a3a);
    const flash = new Mesh(
      new SphereGeometry(1, 16, 10),
      new MeshBasicMaterial({
        color: 0xffb060,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    flash.position.copy(blastAt);
    scene.add(fire.points, smoke.points, fireLight, blast.points, flash);
    // the tsunami: a wall of water that runs up the beach and falls back
    const wave = profile(
      [
        [0, 0],
        [6, 0],
        [4.5, 2.6],
        [2.2, 3.4],
        [0.4, 2],
      ],
      Z * 2 - 0.4,
      new MeshStandardMaterial({
        color: 0x3aa6bf,
        transparent: true,
        opacity: 0.78,
        roughness: 0.1,
        flatShading: true,
      }),
      0,
    );
    rightBlock.add(wave);
    const foamAt = new Vector3();
    const foam = makeSparks(() => foamAt, small ? 60 : 120, 0xe8fbff);
    scene.add(foam.points);
    const slideDust = makeSmoke(new Vector3(21, 2.5, -9), small ? 40 : 80, 0x8a7a64);
    scene.add(slideDust.points);

    const move = framed([
      { at: 0, pos: [-46, 12, 70], subj: [3, -9, 0] },
      { at: 0.5, pos: [-12, -6, 50], subj: [2, -14, 16] },
      { at: 1, pos: [13, -16, 40], subj: [3, -18, 16], side: 1 },
      { at: 1.5, pos: [2, -1, 42], subj: [-8, 2, 10] },
      { at: 2, pos: [0, 7, 31], subj: [-12, 6, 6], side: -1 },
      { at: 2.5, pos: [-4, 16, 44], subj: [10, 3, 0] },
      { at: 3, pos: [0, 22, 44], subj: [17, 2, -3], side: 0.7 },
      { at: 3.5, pos: [0, 9, 30], subj: [-12, 5, 6] },
      { at: 4, pos: [-2, 7, 27], subj: [-12, 5.5, 5.5], side: -0.6 },
      { at: 4.5, pos: [-30, 20, 60], subj: [0, -6, 0] },
      { at: 5, pos: [26, 30, 76], subj: [0, -8, 0] },
    ]);

    const rightRest = rightBlock.position.clone();
    const flatsRest = flats.position.clone();
    const towerRest = tower.position.clone();
    const shoreRest = shore.group.position.clone();
    let last = 0;
    let blew = false;
    return ({ s, t, dt }) => {
      move(camera, s);
      sky.position.copy(camera.position);
      motes.rotation.y = t * 0.01;

      /* 1: the fault breaks; rings climb the cut face; the right side slips a little */
      const rupture = bump(s, 0.7, 0.9, 2.3, 2.7);
      const slip = seg(s, 0.85, 1.0);
      rightBlock.position.set(rightRest.x + 0.15 * slip, rightRest.y - 0.32 * slip, rightRest.z);
      seamM.opacity = 0.25 + 0.75 * rupture * (0.7 + 0.3 * Math.sin(t * 14));
      hypo.scale.setScalar(0.6 + rupture * (0.8 + 0.3 * Math.sin(t * 9)));
      hypoLight.intensity = rupture * 90;
      rings.forEach((m, i) => {
        const age = (t * 0.55 + i / rings.length) % 1;
        m.scale.setScalar(1 + age * 34);
        m.material.opacity = rupture * (1 - age) * 0.9;
      });

      /* 2: the waves reach the surface; the buildings shake and the flats crack */
      const quake = bump(s, 1.15, 1.4, 2.4, 2.75);
      const sway = (o: Group, rest: Vector3, k: number) => {
        o.position.set(
          rest.x + (Math.sin(t * 31 + k) * 0.16 + Math.sin(t * 13 + k) * 0.08) * quake,
          rest.y,
          rest.z + Math.cos(t * 27 + k) * 0.1 * quake,
        );
        o.rotation.z = Math.sin(t * 19 + k) * 0.012 * quake;
      };
      sway(flats, flatsRest, 0);
      sway(tower, towerRest, 1.3);
      sway(shore.group, shoreRest, 2.1);
      camera.position.x += Math.sin(t * 47) * 0.07 * quake;
      camera.position.y += Math.sin(t * 53) * 0.05 * quake;
      cracks.forEach(
        (cr, i) => (cr.scale.y = Math.max(0.001, seg(s, 1.6 + i * 0.07, 1.85 + i * 0.07))),
      );
      const outline = seg(s, 1.85, 2.1);
      outlines.forEach((l, i) => {
        l.material.opacity =
          outline * (0.55 + 0.35 * Math.sin(t * 2.4 + i)) * (i === 0 || s > 2.4 ? 1 : 0.4);
      });

      /* 3: a fire, a gas explosion, the sea runs up the beach, the hill slides */
      const burn = bump(s, 2.45, 2.75, 3.8, 4.3);
      fire.rate = burn * (small ? 140 : 260);
      smoke.rate = bump(s, 2.5, 2.8, 4.2, 4.6) * (small ? 16 : 32);
      flicker(fireLight, t, burn * 70, 0.45);
      if (s >= 2.8 && last < 2.8 && !blew) {
        blast.burst(small ? 70 : 150);
        blew = true;
      }
      if (s < 2.7) blew = false;
      const fl = bump(s, 2.78, 2.82, 2.86, 3.0);
      flash.scale.setScalar(0.5 + fl * 3);
      flash.material.opacity = fl * 0.8;
      const run = seg(s, 2.55, 2.95) - seg(s, 3.25, 3.7);
      wave.position.set(lerp(X1 - 6.2, 17, run), lerp(-2.4, 0.1, Math.min(1, run * 1.6)), 0);
      wave.visible = run > 0.01;
      foamAt.set(wave.position.x + rightBlock.position.x + 2.5, 3.2, lerp(-12, 12, Math.random()));
      foam.rate = run > 0.05 && run < 0.98 ? (small ? 60 : 120) : 0;
      sea.update(t, -0.5 + run * 0.6, 0.1);
      const sl = seg(s, 2.7, 3.05);
      slide.position.set(sl * 3.2, -sl * 2.4, -9);
      slide.rotation.z = -sl * 0.08;
      boulders.forEach((b, i) => {
        b.position.x = 19.5 + i * 0.8 + sl * (2 + i * 0.6);
        b.position.y = 3.6 - i * 0.6 - sl * (2.4 - i * 0.4);
        b.rotation.z = -sl * (4 + i);
      });
      hillHouse.group.rotation.z = -0.06 * sl;
      slideDust.rate = bump(s, 2.7, 2.85, 3.1, 3.3) * (small ? 16 : 30);

      /* 4: the belongings fade to glass: DASK covers the building, not what is inside */
      const fade = seg(s, 3.55, 3.95);
      goods.forEach((m) => {
        m.opacity = 1 - 0.82 * fade;
        m.depthWrite = fade < 0.5;
      });
      flatsLight.intensity = 30 - 14 * fade;

      fire.update(dt);
      smoke.update(dt);
      blast.update(dt);
      foam.update(dt);
      slideDust.update(dt);
      last = s;
    };
  });

export default init;
