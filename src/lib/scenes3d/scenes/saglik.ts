/**
 * Tamamlayıcı sağlık, one take at dawn: a path to a private hospital has a gap that fills with
 * glowing tiles (the price difference) → through the glass into the outpatient floor (exam,
 * lab, imaging) → up to the inpatient floor (operating room, intensive care) → the maternity
 * floor → the camera pulls back as the sun comes up behind the building.
 * Stations: 0 opening, 1 the gap, 2 outpatient, 3 inpatient, 4 maternity, 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from 'three';
import type { SceneInit } from '../core';
import type { Key } from '../kit';
import {
  box,
  bump,
  glowMat,
  Journey,
  lerp,
  makeFigure,
  makeGround,
  makeTree,
  mat,
  rng,
  seg,
  Swarm,
} from '../kit';
import { cinema } from '../run';

/** Soft round glow for the sun and lamp halos. */
function halo(color: number, size: number): Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  }
  const s = new Sprite(
    new SpriteMaterial({
      map: new CanvasTexture(c),
      color,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
      toneMapped: false,
    }),
  );
  s.scale.setScalar(size);
  return s;
}

/** A heartbeat line on a dark screen; scroll `offset.x` to make it run. */
function ecgTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#0c2a2c';
    g.fillRect(0, 0, 256, 96);
    g.strokeStyle = '#7ff5c8';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, 56);
    for (const x of [0, 128]) {
      g.lineTo(x + 40, 56);
      g.lineTo(x + 50, 48);
      g.lineTo(x + 58, 56);
      g.lineTo(x + 66, 56);
      g.lineTo(x + 72, 16);
      g.lineTo(x + 80, 80);
      g.lineTo(x + 86, 56);
      g.lineTo(x + 128, 56);
    }
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  return t;
}

/* dawn → morning sky: [top, horizon] at three moments */
const SKY = [
  [new Color(0x231d55), new Color(0xf2917a)],
  [new Color(0x4a66b4), new Color(0xffc39a)],
  [new Color(0x86bdee), new Color(0xfff0dc)],
] as const;

const W = 24;
const D = 12;
const FH = 4.2;

const init: SceneInit = (env) =>
  cinema(env, { bg: 0xf2917a, fog: [70, 260], exposure: 1.05 }, ({ scene, camera, small }) => {
    const hemi = new HemisphereLight(0xb9b4ff, 0x6a5a62, 0.85);
    const sun = new DirectionalLight(0xffc49a, 1.2);
    sun.position.set(30, 22, -40);
    const fill = new DirectionalLight(0xdfe6ff, 0.55);
    fill.position.set(-20, 18, 40);
    scene.add(hemi, sun, fill);

    /* ------------------------------------------------------ sky and sun */
    const skyGeo = new SphereGeometry(330, 28, 14);
    const skyCol = new Float32Array(skyGeo.getAttribute('position').count * 3);
    skyGeo.setAttribute('color', new BufferAttribute(skyCol, 3));
    const sky = new Mesh(
      skyGeo,
      new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }),
    );
    scene.add(sky);
    const top = new Color();
    const horizon = new Color();
    const tmp = new Color();
    const paintSky = (k: number) => {
      const a = k < 0.5 ? 0 : 1;
      const f = k < 0.5 ? k * 2 : (k - 0.5) * 2;
      const from = SKY[a];
      const to = SKY[a + 1] ?? SKY[2];
      top.copy(from[0]).lerp(to[0], f);
      horizon.copy(from[1]).lerp(to[1], f);
      const p = skyGeo.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) / 330;
        tmp.copy(horizon).lerp(top, Math.pow(Math.max(0, y), 0.55));
        skyCol[i * 3] = tmp.r;
        skyCol[i * 3 + 1] = tmp.g;
        skyCol[i * 3 + 2] = tmp.b;
      }
      (skyGeo.getAttribute('color') as BufferAttribute).needsUpdate = true;
      scene.fog?.color.copy(horizon);
      hemi.color.copy(top).lerp(new Color(0xffffff), 0.45);
    };
    const sunDisc = new Mesh(
      new SphereGeometry(9, 24, 16),
      new MeshBasicMaterial({ color: 0xfff6e2, fog: false, toneMapped: false }),
    );
    const sunGlow = halo(0xffb784, 90);
    scene.add(sunDisc, sunGlow);
    // the last stars before dawn
    const starPos: number[] = [];
    const sr = rng(23);
    for (let i = 0; i < 260; i++) {
      const a = sr() * Math.PI * 2;
      const e = 0.25 + sr() * 1.2;
      starPos.push(
        Math.cos(a) * Math.cos(e) * 300,
        Math.sin(e) * 300,
        Math.sin(a) * Math.cos(e) * 300,
      );
    }
    const starGeo = new BufferGeometry();
    starGeo.setAttribute('position', new Float32BufferAttribute(starPos, 3));
    const starMat = new PointsMaterial({
      color: 0xffffff,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      fog: false,
      depthWrite: false,
    });
    scene.add(new Points(starGeo, starMat));

    /* ---------------------------------------------------------- grounds */
    scene.add(makeGround(0x8fae86, 520));
    const stone = mat(0xe9e2d6, 0.9);
    const paving = box(46, 0.1, 12, stone, 0, 0.05, 12);
    scene.add(paving);
    // a quiet street at the end of the walkway
    const asphalt = box(260, 0.06, 9, mat(0x4b4f5c, 0.95), 0, 0.03, 54);
    scene.add(asphalt);
    const dash = mat(0xf4ecd8, 0.6);
    for (let x = -120; x < 120; x += 7) scene.add(box(3, 0.02, 0.22, dash, x, 0.07, 54));

    /* walkway: stone tiles, and a gap the policy fills */
    const tileM = mat(0xf3eee6, 0.85);
    const gapM = new MeshStandardMaterial({
      color: 0xdffcf0,
      emissive: new Color(0x5ef0c0),
      emissiveIntensity: 0.9,
      roughness: 0.5,
      flatShading: true,
    });
    const r = rng(7);
    const gap: { m: Mesh; z: number; from: [number, number, number]; spin: number }[] = [];
    for (let i = 0; i < 24; i++) {
      const z = 18.6 + i * 1.3;
      const filled = i >= 7 && i <= 14;
      const t = box(3.2, 0.16, 1.1, filled ? gapM : tileM, 0, 0.12, z);
      scene.add(t);
      if (filled)
        gap.push({
          m: t,
          z,
          from: [(r() - 0.5) * 16, 4 + r() * 7, z + (r() - 0.5) * 8],
          spin: (r() - 0.5) * 6,
        });
    }
    // the gap itself: a darker trench under the missing tiles
    scene.add(box(3.4, 0.05, 10.6, mat(0x5d6b58, 1), 0, 0.03, 18.6 + 10.5 * 1.3));

    const leaves = [0x6fa36b, 0x8dbb72, 0x5b9468, 0xa3c47e];
    for (let i = 0; i < 6; i++)
      for (const x of [-6.8, 6.8]) {
        const tree = makeTree(1.1 + ((i * 7) % 3) * 0.15, leaves[(i + (x > 0 ? 1 : 0)) % 4]);
        tree.position.set(x, 0, 20 + i * 5.2);
        scene.add(tree);
      }
    for (let i = 0; i < 22; i++) {
      const tree = makeTree(1.2 + r() * 1.1, leaves[i % 4]);
      const side = i % 2 ? 1 : -1;
      tree.position.set(side * (16 + r() * 34), 0, -14 + r() * 60);
      scene.add(tree);
    }
    // lamp posts that switch off as the morning comes
    const lampM = glowMat(0xffe2b0, 2.4);
    const post = mat(0x6b7088, 0.5, 0.4);
    for (let i = 0; i < 4; i++)
      for (const x of [-2.6, 2.6]) {
        scene.add(box(0.12, 3.4, 0.12, post, x, 1.7, 22 + i * 7));
        const head = new Mesh(new SphereGeometry(0.22, 10, 8), lampM);
        head.position.set(x, 3.5, 22 + i * 7);
        scene.add(head);
      }
    // flower beds by the entrance
    const petals = [0xffb4c6, 0xffe08a, 0xc9b6ff, 0xffffff];
    const bud = new SphereGeometry(0.16, 6, 5);
    for (let i = 0; i < (small ? 50 : 110); i++) {
      const f = new Mesh(bud, mat(petals[i % 4] ?? 0xffffff, 0.8));
      const side = i % 2 ? 1 : -1;
      f.position.set(side * (2.4 + r() * 7), 0.2, 7.5 + r() * 8);
      if (Math.abs(f.position.x) < 2.2) continue;
      scene.add(f);
    }

    /* ---------------------------------------------------------- hospital */
    const white = mat(0xf7f6f2, 0.75);
    const mint = mat(0x5fd3b0, 0.5);
    const frame = mat(0xcfd6dc, 0.35, 0.5);
    for (let f = 0; f <= 3; f++) {
      scene.add(box(W + 0.8, 0.32, D + 0.8, white, 0, f * FH, 0));
      scene.add(box(W + 0.8, 0.14, 0.06, mint, 0, f * FH + 0.06, D / 2 + 0.43));
    }
    scene.add(box(0.4, 3 * FH, D + 0.8, white, -W / 2 - 0.2, 1.5 * FH, 0));
    scene.add(box(0.4, 3 * FH, D + 0.8, white, W / 2 + 0.2, 1.5 * FH, 0));
    scene.add(box(W, 3 * FH, 0.3, mat(0xeeeae4, 0.85), 0, 1.5 * FH, -D / 2));
    // back windows: the dawn sky seen from inside
    const windowM = glowMat(0xffd2b0, 0.9);
    for (let f = 0; f < 3; f++)
      for (let x = -9; x <= 9; x += 4.5)
        scene.add(box(2.6, 2, 0.05, windowM, x, f * FH + 2.3, -D / 2 + 0.17));
    // floors inside
    const floorTint = [0xcfe6de, 0xd3dcea, 0xefd8cb];
    floorTint.forEach((c, f) => scene.add(box(W, 0.04, D, mat(c, 0.6), 0, f * FH + 0.18, 0)));
    // glass curtain wall, one pane per floor so the camera can pass through
    const glass: MeshStandardMaterial[] = [];
    const mullions: Group[] = [];
    for (let f = 0; f < 3; f++) {
      const g = new MeshStandardMaterial({
        color: 0xcfeef5,
        transparent: true,
        opacity: 0.34,
        roughness: 0.05,
        metalness: 0.4,
        depthWrite: false,
      });
      glass.push(g);
      const pane = new Mesh(new PlaneGeometry(W, FH - 0.32), g);
      pane.position.set(0, f * FH + FH / 2, D / 2 + 0.3);
      scene.add(pane);
      const mg = new Group();
      for (let x = -W / 2; x <= W / 2; x += 3)
        mg.add(box(0.1, FH - 0.3, 0.1, frame, x, f * FH + FH / 2, D / 2 + 0.32));
      scene.add(mg);
      mullions.push(mg);
    }
    // canopy over the entrance and the roof
    scene.add(box(9, 0.3, 4.2, white, 0, 3.7, D / 2 + 2.4));
    scene.add(box(9, 0.08, 0.06, mint, 0, 3.6, D / 2 + 4.5));
    for (const x of [-4.2, 4.2]) scene.add(box(0.22, 3.6, 0.22, frame, x, 1.8, D / 2 + 4.2));
    scene.add(box(W + 0.8, 0.9, 0.2, white, 0, 3 * FH + 0.5, D / 2 + 0.3));
    const pad = new Mesh(new CylinderGeometry(3.4, 3.4, 0.12, 32), mat(0x59606e, 0.8));
    pad.position.set(5, 3 * FH + 0.22, -1);
    scene.add(pad);
    const hM = mat(0xffffff, 0.6);
    scene.add(box(0.35, 0.04, 2.6, hM, 4.1, 3 * FH + 0.3, -1));
    scene.add(box(0.35, 0.04, 2.6, hM, 5.9, 3 * FH + 0.3, -1));
    scene.add(box(1.5, 0.04, 0.35, hM, 5, 3 * FH + 0.3, -1));
    // the sign: a soft plus that lights up at the end
    const signM = glowMat(0x5ef0c0, 0.4);
    const sign = new Group();
    sign.add(box(4.8, 2.4, 0.3, white, 0, 0, 0));
    sign.add(box(1.7, 0.5, 0.1, signM, 0, 0, 0.2), box(0.5, 1.7, 0.1, signM, 0, 0, 0.2));
    sign.position.set(-6.5, 3 * FH + 1.9, D / 2);
    scene.add(sign);

    /* room lights: emissive ceiling panels and one warm light per floor */
    const panels: MeshStandardMaterial[] = [];
    const floorLights: PointLight[] = [];
    for (let f = 0; f < 3; f++) {
      const m = glowMat(f === 2 ? 0xffe0cf : 0xf4fbff, 0.15);
      panels.push(m);
      for (let x = -9; x <= 9; x += 4.5)
        for (const z of [-2.5, 2]) scene.add(box(2.4, 0.05, 1, m, x, (f + 1) * FH - 0.2, z));
      const l = new PointLight(f === 2 ? 0xffd2bc : 0xeef7ff, 0, 30, 1.2);
      l.position.set(0, (f + 1) * FH - 1, 1.5);
      scene.add(l);
      floorLights.push(l);
    }

    const y0 = 0.2;
    const y1 = FH + 0.2;
    const y2 = 2 * FH + 0.2;
    const partition = mat(0xbfe6da, 0.8);
    for (const x of [-4, 4]) scene.add(box(0.16, FH - 0.36, 8, partition, x, FH / 2 + 0.1, -2));
    scene.add(box(0.16, FH - 0.36, 8, partition, 2, FH + FH / 2 + 0.1, -2));

    const accent = (x0: number, x1: number, f: number, c: number) =>
      scene.add(box(x1 - x0, FH - 0.4, 0.02, mat(c, 0.9), (x0 + x1) / 2, f * FH + FH / 2, -5.835));
    accent(-12, -4, 0, 0xcfe0f5);
    accent(-4, 4, 0, 0xc6ecdf);
    accent(4, 12, 0, 0xe3dcf6);
    accent(-12, 2, 1, 0xd4eef0);
    accent(2, 12, 1, 0xb5e0d3);
    accent(-12, 12, 2, 0xfbdccc);
    const wood = mat(0xd7b48c, 0.7);
    const sheet = mat(0xdff3ee, 0.9);
    const pillow = mat(0xffffff, 0.9);
    const steel = mat(0xb9c3cc, 0.3, 0.7);
    const ecg = ecgTexture();
    const screenM = new MeshBasicMaterial({ map: ecg });
    const monitor = (x: number, y: number, z: number) => {
      const g = new Group();
      g.add(box(0.06, 1.4, 0.06, steel, 0, 0.7, 0));
      const scr = new Mesh(new PlaneGeometry(0.9, 0.55), screenM);
      scr.position.set(0, 1.55, 0.04);
      g.add(box(1, 0.65, 0.08, mat(0x2c3640, 0.6), 0, 1.55, 0), scr);
      g.position.set(x, y, z);
      return g;
    };
    const bed = (x: number, y: number, z: number, cover = 0x9fe3d0) => {
      const g = new Group();
      g.add(box(2.3, 0.55, 1.1, steel, 0, 0.45, 0));
      g.add(box(2.2, 0.18, 1.04, sheet, 0, 0.8, 0));
      g.add(box(0.55, 0.16, 0.8, pillow, -0.8, 0.95, 0));
      g.add(box(1.3, 0.2, 1.0, mat(cover, 0.9), 0.35, 0.95, 0));
      g.position.set(x, y, z);
      return g;
    };

    /* props: way-finding lines, plants, chairs, pictures */
    const lineM = [mat(0x3fbf9a, 0.6), mat(0xf08f74, 0.6), mat(0x7f8fe0, 0.6)];
    for (let f = 0; f < 3; f++) {
      scene.add(box(W - 0.4, 0.02, 0.22, lineM[f] ?? white, 0, f * FH + 0.21, 2.2));
      scene.add(box(W - 0.4, 0.02, 0.1, lineM[(f + 1) % 3] ?? white, 0, f * FH + 0.21, 2.6));
    }
    const pot = mat(0xd9825b, 0.8);
    const leaf = mat(0x4f9a6a, 0.9);
    const plant = (x: number, y: number, z: number) => {
      const g = new Group();
      g.add(new Mesh(new CylinderGeometry(0.3, 0.22, 0.55, 10), pot));
      g.children[0]?.position.set(0, 0.28, 0);
      const c = new Mesh(new OctahedronGeometry(0.55, 1), leaf);
      c.position.y = 0.95;
      c.scale.y = 1.3;
      g.add(c);
      g.position.set(x, y, z);
      scene.add(g);
    };
    const seat = mat(0xf2a48c, 0.7);
    const chairs = (x: number, y: number, z: number, n: number, m = seat) => {
      for (let i = 0; i < n; i++) {
        scene.add(box(0.6, 0.1, 0.6, m, x + i * 0.75, y + 0.48, z));
        scene.add(box(0.6, 0.6, 0.1, m, x + i * 0.75, y + 0.8, z - 0.3));
      }
      scene.add(box(n * 0.75, 0.42, 0.08, steel, x + (n - 1) * 0.375, y + 0.22, z));
    };
    const art = [0xf7c3b0, 0xbfe0f7, 0xc8f0dc, 0xe4d6fb, 0xffe3a6];
    const picture = (x: number, y: number, i: number) => {
      scene.add(box(1.3, 0.9, 0.06, mat(0xffffff, 0.6), x, y, -5.78));
      scene.add(box(1.1, 0.7, 0.04, mat(art[i % 5] ?? 0xffffff, 0.8), x, y, -5.74));
    };
    [
      [-11.2, 0.2, 4.4],
      [11.2, 0.2, 4.4],
      [-3.5, 0.2, 4.6],
      [11.2, FH + 0.2, 4.4],
      [-11.2, FH + 0.2, 4.4],
      [11.2, 2 * FH + 0.2, 4.4],
      [-11.2, 2 * FH + 0.2, 4.6],
      [4.6, 2 * FH + 0.2, 4.6],
    ].forEach(([x, y, z]) => {
      plant(x ?? 0, y ?? 0, z ?? 0);
    });
    chairs(-2.6, 0.2, 4.2, 3);
    chairs(-10.6, FH + 0.2, 1.4, 3, mat(0x9fc3f0, 0.7));
    chairs(5.8, 2 * FH + 0.2, 0.6, 2, mat(0xffc6b5, 0.7));
    picture(-1.8, 2.4, 0);
    picture(-9.6, FH + 2.4, 1);
    picture(5, 2 * FH + 2.5, 2);
    picture(-9.8, 2 * FH + 2.5, 3);
    picture(10, 2.4, 4);

    /* floor 0: exam room, lab and imaging */
    const room = (x: number) => {
      const g = new Group();
      g.position.x = x;
      scene.add(g);
      return g;
    };
    const exam = room(8);
    const lab = room(8);
    const ct = room(-18);
    const or = room(14);
    const icu = room(-13);
    const doctor = makeFigure(0xf5f7f8, 0xc99472);
    doctor.group.position.set(-9.4, y0, -1.6);
    doctor.group.rotation.y = -0.6;
    const visitor = makeFigure(0x6f86d6, 0xb07b5a);
    visitor.group.position.set(-7.2, y0, -0.6);
    visitor.group.rotation.y = Math.PI - 0.4;
    exam.add(doctor.group, visitor.group);
    exam.add(box(2, 0.08, 0.9, wood, -10, y0 + 0.82, -3.6));
    exam.add(
      box(0.08, 0.8, 0.8, wood, -10.9, y0 + 0.4, -3.6),
      box(0.08, 0.8, 0.8, wood, -9.1, y0 + 0.4, -3.6),
    );
    exam.add(box(0.7, 0.45, 0.05, glowMat(0xbfe9ff, 0.9), -10, y0 + 1.15, -3.9));
    exam.add(box(2.2, 0.6, 0.9, mat(0x7fd8c0, 0.7), -6.2, y0 + 0.4, -4.4));
    exam.add(box(0.5, 0.14, 0.7, pillow, -7, y0 + 0.77, -4.4));
    const curtain = new Mesh(
      new PlaneGeometry(2.6, 2.6),
      new MeshStandardMaterial({ color: 0xbfeee0, transparent: true, opacity: 0.8 }),
    );
    curtain.position.set(-5, y0 + 1.6, -2.6);
    curtain.rotation.y = Math.PI / 2;
    exam.add(curtain);

    lab.add(box(6.4, 0.95, 0.8, mat(0xf2f6f6, 0.5), 0, y0 + 0.48, -5.2));
    const tubeG = new CylinderGeometry(0.06, 0.06, 0.42, 8);
    const tubeColors = [0xffc15e, 0x9b8cff, 0x5ee0b8, 0x7fc8ff];
    const tubes: Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const t = new Mesh(tubeG, glowMat(tubeColors[i % 4] ?? 0xffffff, 0.15));
      t.position.set(-2.6 + i * 0.22, y0 + 1.17, -5.2);
      lab.add(t);
      tubes.push(t);
    }
    const centrifuge = new Group();
    centrifuge.add(new Mesh(new CylinderGeometry(0.42, 0.45, 0.4, 16), mat(0xeef2f5, 0.4)));
    const lid = box(0.7, 0.06, 0.12, mat(0x5ee0b8, 0.4), 0, 0.23, 0);
    centrifuge.add(lid);
    centrifuge.position.set(1.8, y0 + 1.15, -5.2);
    lab.add(centrifuge);
    lab.add(box(3.4, 1, 0.9, mat(0x8edfc8, 0.6), 0, y0 + 0.5, 3.4));
    const nurse = makeFigure(0x8fd4e8, 0x9c6b4e);
    nurse.group.position.set(-0.6, y0, -3.9);
    nurse.group.rotation.y = -Math.PI / 2;
    lab.add(nurse.group);

    const ring = new Group();
    const torus = new Mesh(new TorusGeometry(1.4, 0.5, 14, 36), mat(0xfafbfc, 0.35, 0.1));
    ring.add(torus);
    const scanM = glowMat(0x5ef0c0, 0);
    const scan = new Mesh(new TorusGeometry(0.9, 0.05, 8, 36), scanM);
    ring.add(scan);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(9, y0 + 1.75, -2.6);
    ct.add(ring);
    const table = box(3.2, 0.2, 0.75, mat(0xdfe6ec, 0.5), 7, y0 + 1.15, -2.6);
    ct.add(table, box(1.6, 1, 0.6, steel, 6.2, y0 + 0.5, -2.6));
    const screens = glowMat(0xa9dcff, 0.8);
    ct.add(box(1.4, 0.8, 0.06, screens, 6.8, y0 + 2.2, -5.7));

    /* floor 1: operating room and intensive care */
    const orTable = new Group();
    orTable.add(
      box(0.5, 0.9, 0.5, steel, 0, 0.45, 0),
      box(2.3, 0.14, 0.8, mat(0x4aa694, 0.6), 0, 0.95, 0),
    );
    orTable.add(box(1.7, 0.24, 0.78, mat(0x9fe3d0, 0.9), 0.15, 1.12, 0));
    orTable.add(new Mesh(new SphereGeometry(0.17, 10, 8), mat(0xd4a17c, 0.8)));
    orTable.children[3]?.position.set(-0.95, 1.18, 0);
    orTable.position.set(-7, y1, -2.4);
    or.add(orTable);
    const lampArm = box(0.08, 1.3, 0.08, steel, -7, y1 + 3.3, -2.4);
    const lampDisc = new Mesh(new CylinderGeometry(0.75, 0.55, 0.22, 24), mat(0xe9eef2, 0.3, 0.4));
    lampDisc.position.set(-7, y1 + 2.6, -2.4);
    const lampFaceM = glowMat(0xfffbe8, 0.1);
    const lampFace = new Mesh(new CylinderGeometry(0.5, 0.5, 0.04, 24), lampFaceM);
    lampFace.position.set(-7, y1 + 2.48, -2.4);
    const orLight = new PointLight(0xfff5e0, 0, 9, 1.4);
    orLight.position.set(-7, y1 + 2.2, -2.4);
    or.add(lampArm, lampDisc, lampFace, orLight);
    const staff = [
      [-7.2, -1.1, Math.PI / 2],
      [-6.1, -3.6, -Math.PI / 2 - 0.4],
      [-8.3, -3.5, -Math.PI / 2 + 0.5],
    ] as const;
    const team = staff.map(([x, z, ry]) => {
      const f = makeFigure(0x2f9c8c, 0xc48d6a);
      f.group.position.set(x, y1, z);
      f.group.rotation.y = ry;
      or.add(f.group);
      return f;
    });
    or.add(monitor(-4.4, y1, -4.2));
    const beds = [3.6, 8.6].map((x) => {
      const b = bed(x, y1, -3.4);
      icu.add(b, monitor(x - 1.7, y1, -4.6));
      icu.add(box(0.05, 2, 0.05, steel, x + 1.6, y1 + 1, -4.4));
      icu.add(box(0.3, 0.42, 0.12, mat(0xdff6ff, 0.3), x + 1.6, y1 + 1.8, -4.35));
      return b;
    });
    const icuNurse = makeFigure(0x8fd4e8, 0xd9a57f);
    icuNurse.group.position.set(5.4, y1, -1.2);
    icu.add(icuNurse.group);

    /* floor 2: maternity */
    scene.add(bed(-7, y2, -3.6, 0xffc9c0));
    const mother = makeFigure(0xffd2c6, 0xc99472);
    mother.group.position.set(-4.4, y2, -1.2);
    mother.group.rotation.y = -0.2;
    const father = makeFigure(0x6f86d6, 0x9c6b4e);
    father.group.position.set(-0.8, y2, -0.6);
    father.group.rotation.y = Math.PI + 0.5;
    scene.add(mother.group, father.group);
    const cradle = new Group();
    const basket = new Mesh(
      new SphereGeometry(0.8, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      mat(0xfff4e8, 0.8),
    );
    basket.scale.set(1.3, 0.7, 0.9);
    basket.position.y = 1;
    cradle.add(basket, box(0.1, 1, 0.1, wood, -0.9, 0.5, 0), box(0.1, 1, 0.1, wood, 0.9, 0.5, 0));
    const baby = new Mesh(new CapsuleGeometry(0.17, 0.45, 4, 10), mat(0xffe4cc, 0.9));
    baby.rotation.z = Math.PI / 2;
    baby.position.y = 0.98;
    cradle.add(baby);
    cradle.position.set(-2.6, y2, -2.8);
    scene.add(cradle);
    const mobile = new Group();
    mobile.add(box(1.4, 0.03, 0.03, wood, 0, 0, 0), box(0.03, 0.03, 1.4, wood, 0, 0, 0));
    const starM = glowMat(0xffe08a, 0.6);
    for (const [x, z] of [
      [0.7, 0],
      [-0.7, 0],
      [0, 0.7],
      [0, -0.7],
    ] as const) {
      const st = new Mesh(new OctahedronGeometry(0.14), starM);
      st.position.set(x, -0.35, z);
      mobile.add(st, box(0.01, 0.35, 0.01, steel, x, -0.17, z));
    }
    mobile.position.set(-2.6, y2 + 2.9, -2.8);
    scene.add(mobile);
    const rocker = new Group();
    rocker.add(box(0.9, 0.1, 0.8, wood, 0, 0.55, 0), box(0.1, 1, 0.8, wood, -0.45, 1.05, 0));
    rocker.add(
      box(1.3, 0.08, 0.06, wood, 0, 0.05, 0.38),
      box(1.3, 0.08, 0.06, wood, 0, 0.05, -0.38),
    );
    rocker.position.set(2.6, y2, -3.2);
    rocker.rotation.y = -0.5;
    scene.add(rocker);
    const balloons = [0xffb4c6, 0xbfe3ff, 0xffe08a].map((c, i) => {
      const b = new Mesh(new SphereGeometry(0.42, 14, 10), mat(c, 0.35));
      b.scale.y = 1.15;
      b.position.set(6.4 + i * 0.7, y2 + 2.6 + (i % 2) * 0.4, -3.6 + i * 0.3);
      scene.add(b, box(0.01, 1.6, 0.01, steel, b.position.x, b.position.y - 1.2, b.position.z));
      return b;
    });
    scene.add(box(3.4, 0.6, 1.2, mat(0xf4c7b8, 0.9), 8.6, y2 + 0.3, -1.6));

    /* mint markers: whatever the policy covers glows in the colour of the filled gap */
    const markM = glowMat(0x22d39a, 1.1);
    const markers = (
      [
        [-9, 3.5, -2.6, 2],
        [1.8, 1.7, -4.4, 2],
        [7.2, 2.2, -5, 2],
        [8.8, FH + 2.2, -1.2, 3],
        [-9.4, FH + 2, -3.4, 3],
        [-4.4, FH + 2, -3.4, 3],
        [-2.6, 2 * FH + 2.1, -1.4, 4],
        [-7, 2 * FH + 1.8, -3.6, 4],
      ] as const
    ).map(([x, y, z, c]) => {
      const g = new Group();
      const ringM = new Mesh(new TorusGeometry(0.55, 0.07, 6, 32), markM);
      g.add(ringM, box(0.56, 0.16, 0.08, markM), box(0.16, 0.56, 0.08, markM));
      g.position.set(x, y, z);
      g.scale.setScalar(0.001);
      scene.add(g);
      return { g, y, c };
    });

    /* the family walking in once the path is whole */
    const parent = makeFigure(0x6f86d6, 0xb07b5a);
    const child = makeFigure(0xffc15e, 0xb07b5a);
    child.group.scale.setScalar(0.62);
    scene.add(parent.group, child.group);

    /* motes of light over the finished path */
    const moteC = new Color(0xb5ffe6);
    const motes = new Swarm(
      small ? 60 : 140,
      0.28,
      (p) => {
        p.x = (Math.random() - 0.5) * 6;
        p.y = 0.3 + Math.random() * 0.6;
        p.z = 18 + Math.random() * 30;
        p.vx = (Math.random() - 0.5) * 0.3;
        p.vy = 0.5 + Math.random() * 0.7;
        p.vz = (Math.random() - 0.5) * 0.3;
        p.max = 2 + Math.random() * 2;
      },
      (age, out) => out.copy(moteC).multiplyScalar(Math.sin(age * Math.PI)),
    );
    scene.add(motes.points);

    const keys: Key[] = [
      { at: 0, pos: [-26, 4.5, 44], look: [-1, 8.5, 0] },
      { at: 0.5, pos: [-15, 8, 50], look: [0, 1, 30] },
      { at: 1, pos: [-9.5, 7, 40], look: [-3, 0, 27.5] },
      { at: 1.5, pos: [-2, 4, 26], look: [-2, 2, 0] },
      { at: 2, pos: [-4, 2.2, 11.5], look: [-1, 1.9, -4] },
      { at: 2.5, pos: [8, 5, 18], look: [3, 5.5, 0] },
      { at: 3, pos: [3.5, 6.3, 11.5], look: [1.5, 6, -4] },
      { at: 3.5, pos: [-6, 9.5, 18], look: [0, 9.8, 0] },
      { at: 4, pos: [-3, 10.5, 11.5], look: [0.5, 10.2, -4] },
      { at: 4.5, pos: [10, 18, 36], look: [0, 8, 0] },
      { at: 5, pos: [-30, 20, 66], look: [2, 9, -4] },
    ];
    // tall phone screens: the caption sits under the subject, so look straight at it
    const TALL: Record<number, Key['look']> = {
      1: [0, 0.3, 28],
      2: [-3, 1.8, -4],
      3: [5, 5.8, -3],
      4: [-2.5, 10.1, -3],
    };
    const path = new Journey(keys);
    const tall = new Journey(keys.map((k) => ({ ...k, look: TALL[k.at] ?? k.look })));

    let lastK = -1;
    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tall : path).apply(camera, s);

      /* dawn turns into morning as the story goes on */
      const k = seg(s, 0, 5);
      if (Math.abs(k - lastK) > 0.002) {
        paintSky(k);
        lastK = k;
      }
      const sy = lerp(-2, 30, k);
      sunDisc.position.set(46, sy, -230);
      sunGlow.position.set(46, sy, -228);
      sun.intensity = lerp(0.9, 2.1, k);
      sun.position.set(30, lerp(10, 40, k), -40);
      starMat.opacity = 1 - seg(s, 0, 1.6);
      lampM.emissiveIntensity = lerp(2.4, 0, seg(s, 1, 3.5));
      windowM.emissiveIntensity = lerp(0.9, 1.4, k);

      /* 1: the missing tiles fly into the gap */
      gap.forEach((g, i) => {
        const f = seg(s, 0.25 + i * 0.05, 0.6 + i * 0.05);
        g.m.position.set(lerp(g.from[0], 0, f), lerp(g.from[1], 0.12, f), lerp(g.from[2], g.z, f));
        g.m.rotation.set(g.spin * (1 - f), g.spin * 0.6 * (1 - f), 0);
      });
      gapM.emissiveIntensity = 0.5 + 0.5 * seg(s, 0.9, 1.2) + Math.sin(t * 2.4) * 0.15;
      motes.rate =
        bump(s, 0.9, 1.1, 1.6, 2) * (small ? 20 : 45) + seg(s, 4.5, 5) * (small ? 14 : 30);
      const walk = seg(s, 0.7, 1.6);
      const pz = lerp(40, 9, walk);
      parent.group.position.set(-0.5, 0.2, pz);
      child.group.position.set(0.55, 0.2, pz + 0.3);
      parent.group.rotation.y = child.group.rotation.y = Math.PI / 2;
      const moving = walk > 0 && walk < 1;
      parent.walk(moving ? t * 7 : 0, moving ? 0.55 : 0);
      child.walk(moving ? t * 9 : 0, moving ? 0.6 : 0);
      parent.group.visible = child.group.visible = s > 0.65 && s < 1.9;

      /* the floor the camera visits lights up; its glass clears */
      for (let f = 0; f < 3; f++) {
        const on = seg(s, f + 1.3, f + 1.8);
        const m = panels[f];
        if (m) m.emissiveIntensity = 0.15 + on * 1.6 + seg(s, 4.4, 4.9) * 0.6;
        const l = floorLights[f];
        if (l) l.intensity = (on + seg(s, 4.4, 4.9)) * 30;
        const g = glass[f];
        const open = bump(s, f + 1.45, f + 1.8, f + 2.25, f + 2.6);
        if (g) g.opacity = 0.34 - 0.33 * open;
        const mg = mullions[f];
        if (mg) mg.visible = open < 0.5;
      }

      /* 2: outpatient floor */
      const busy = bump(s, 1.6, 1.9, 2.5, 2.8);
      lid.rotation.y += dt * 18 * busy;
      tubes.forEach((tb, i) => {
        const mm = tb.material as MeshStandardMaterial;
        mm.emissiveIntensity = 0.15 + busy * (0.5 + 0.5 * Math.sin(t * 3 + i * 0.6));
      });
      table.position.x = lerp(6.6, 8.4, seg(s, 1.7, 2.1));
      scanM.emissiveIntensity = busy * 2.2;
      scan.position.z = Math.sin(t * 2.2) * 0.5;
      nurse.walk(0, 0);
      doctor.group.rotation.y = -0.6 + Math.sin(t * 0.8) * 0.12 * busy;

      /* 3: the operating lamp comes on, the monitors run */
      const op = bump(s, 2.6, 2.9, 3.5, 3.8);
      lampFaceM.emissiveIntensity = 0.1 + op * 3;
      orLight.intensity = op * 18;
      team.forEach((f, i) => {
        f.walk(Math.sin(t * 1.3 + i) * 0.4, 0.25 * op);
      });
      ecg.offset.x = (t * 0.45) % 1;
      const nurseWalk = seg(s, 2.7, 3.3);
      icuNurse.group.position.x = lerp(9.5, 5.4, nurseWalk);
      icuNurse.group.rotation.y = Math.PI;
      icuNurse.walk(nurseWalk > 0 && nurseWalk < 1 ? t * 7 : 0, 0.5);
      beds.forEach((b, i) => (b.position.y = y1 + Math.sin(t * 1.2 + i) * 0.004));

      /* 4: the maternity room */
      const warm = bump(s, 3.6, 3.95, 4.6, 5);
      mobile.rotation.y += dt * (0.3 + warm * 0.9);
      starM.emissiveIntensity = 0.4 + warm * 1.6;
      rocker.rotation.z = Math.sin(t * 1.6) * 0.08 * (0.3 + warm);
      cradle.rotation.z = Math.sin(t * 1.1) * 0.05 * warm;
      balloons.forEach(
        (b, i) => (b.position.y = y2 + 2.6 + (i % 2) * 0.4 + Math.sin(t * 1.4 + i) * 0.12),
      );

      markers.forEach(({ g, y, c }, i) => {
        const v = seg(s, c - 0.4, c - 0.12) * (1 - seg(s, c + 0.45, c + 0.7));
        g.scale.setScalar(Math.max(0.001, v));
        g.position.y = y + Math.sin(t * 2 + i) * 0.08;
        g.rotation.y = t * 0.8 + i;
      });

      /* 5: the sign lights up in the morning */
      signM.emissiveIntensity = 0.4 + seg(s, 4.4, 4.9) * 2.4;

      motes.update(dt);
    };
  });

export default init;
