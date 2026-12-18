/**
 * İş yeri, one take around a street workshop from one evening to the next: a sawdust bin
 * catches fire at the bench → at night someone pries the shutter and the alarm sends him off →
 * next day a pipe bursts and water covers the floor → a stray football cracks and breaks the
 * shop window → the lathe jams with sparks → at dusk the neon sign comes on.
 * Stations: 0 opening, 1 fire, 2 theft, 3 water, 4 glass, 5 machinery, 6 closing.
 */
import {
  CanvasTexture,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import type { Key } from '../kit';
import {
  box,
  bump,
  flicker,
  glowMat,
  Journey,
  lerp,
  makeFigure,
  makeFire,
  makeSmoke,
  makeSparks,
  makeTower,
  mat,
  rng,
  seg,
  Swarm,
  Water,
} from '../kit';
import { cinema } from '../run';

/** Neon letters on a dark board; the material's colour dims or lights them. */
function signTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#0d1414';
    g.fillRect(0, 0, 512, 96);
    g.font = '700 64px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#5ff5e4';
    g.shadowBlur = 18;
    g.fillStyle = '#c9fff8';
    g.fillText(text, 256, 52);
    g.shadowBlur = 0;
    g.strokeStyle = '#5ff5e4';
    g.lineWidth = 4;
    g.strokeRect(10, 10, 492, 76);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Thin crack lines that spread from the point a ball hits. */
function crackTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(41);
    g.strokeStyle = 'rgba(235,250,255,0.95)';
    g.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      let x = 150;
      let y = 110;
      const a = (i / 14) * Math.PI * 2;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += Math.cos(a + (r() - 0.5) * 0.8) * (14 + r() * 18);
        y += Math.sin(a + (r() - 0.5) * 0.8) * (14 + r() * 18);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (const rad of [18, 38, 62]) {
      g.beginPath();
      g.arc(150, 110, rad, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return new CanvasTexture(c);
}

const DUSK = new Color(0x3a2a48);
const NIGHT = new Color(0x0a0f1e);
const DAY = new Color(0x9cc0e4);
const DUSK_SKY = new Color(0x9a8cc4);
const DAY_SKY = new Color(0xe4ecff);

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x3a2a48, fog: [40, 120], exposure: 1.1 }, ({ scene, camera, small }) => {
    const hemi = new HemisphereLight(0x9a8cc4, 0x2a2018, 0.9);
    const moon = new DirectionalLight(0xffc6a0, 1.1);
    moon.position.set(20, 26, 30);
    scene.add(hemi, moon);
    const sky = new Color();

    /* ----------------------------------------------------- street */
    scene.add(box(200, 0.1, 9, mat(0x3a3a40, 0.95), 0, -0.05, 11.5));
    const cob = mat(0x4a4850, 0.95);
    const r = rng(3);
    for (let x = -30; x < 30; x += 1.1)
      for (let z = 7.6; z < 16; z += 1.1)
        if (r() > 0.35) scene.add(box(0.9, 0.04, 0.9, cob, x + (r() - 0.5) * 0.1, 0.02, z));
    scene.add(box(200, 0.22, 2.4, mat(0x8d8377, 0.9), 0, 0.11, 6.2));
    scene.add(box(200, 0.24, 0.2, mat(0x6b625a, 0.9), 0, 0.12, 7.4));
    scene.add(box(200, 0.1, 30, mat(0x2a2622, 1), 0, -0.06, -16));
    // a skyline behind the workshop
    const lit = ['#ffcf8a', '#ffe0b0', '#ffc070'];
    for (let i = 0; i < 9; i++) {
      const tw = makeTower(6 + r() * 3, 9 + r() * 7, 5, 0x5a5a6e, lit[i % 3] ?? '#ffcf8a', 60 + i);
      tw.position.x = -34 + i * 8.5;
      tw.position.z = -30;
      scene.add(tw);
    }

    /* ----------------------------------------------------- the building */
    const plaster = mat(0xe6d2b5, 0.9);
    const brick = mat(0x9a5a42, 0.9);
    const trim = mat(0x3d4a4a, 0.6);
    const b = new Group();
    scene.add(b);
    // floor and inner walls; the left wall is cut away so the camera can look in
    b.add(box(12, 0.14, 10, mat(0x7a7268, 0.9), 0, 0.07, 0));
    b.add(box(12, 4.2, 0.3, mat(0xcbbca6, 0.9), 0, 2.1, -5));
    b.add(box(0.3, 4.2, 10, mat(0xcbbca6, 0.9), 6, 2.1, 0));
    b.add(box(12.4, 0.3, 10.4, plaster, 0, 4.35, 0));
    // the cut edge of the left wall
    b.add(box(0.3, 8.6, 0.4, plaster, -6, 4.3, 4.85), box(0.3, 8.6, 0.4, plaster, -6, 4.3, -4.85));
    // upper floor
    b.add(box(12.4, 4, 10.4, plaster, 0, 6.5, 0));
    b.add(box(12.8, 0.3, 10.8, trim, 0, 8.6, 0));
    const winM = glowMat(0xffc98a, 1);
    for (const x of [-3.6, 0, 3.6]) {
      b.add(box(1.4, 1.9, 0.1, winM, x, 6.4, 5.21));
      b.add(box(1.7, 0.2, 0.5, trim, x, 5.35, 5.35));
      const box1 = box(1.5, 0.3, 0.35, mat(0x7a4a2a, 0.8), x, 5.55, 5.45);
      b.add(box1);
      for (let k = 0; k < 4; k++) {
        const f = new Mesh(new SphereGeometry(0.13, 6, 5), mat(k % 2 ? 0xe85a6a : 0xffd166, 0.8));
        f.position.set(x - 0.55 + k * 0.36, 5.78, 5.45);
        b.add(f);
      }
    }
    // façade of the shop: brick base, window frame, door frame
    b.add(box(12.4, 0.6, 0.35, brick, 0, 0.3, 5.05));
    b.add(box(0.5, 4.2, 0.4, plaster, 0.95, 2.1, 5.05));
    b.add(box(0.5, 4.2, 0.4, plaster, 4.2, 2.1, 5.05), box(1.8, 4.2, 0.4, plaster, 5.3, 2.1, 5.05));
    b.add(box(12.4, 0.5, 0.4, plaster, 0, 3.55, 5.05));
    const glassM = new MeshStandardMaterial({
      color: 0xa8d8e8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      metalness: 0.5,
      depthWrite: false,
    });
    const pane = new Mesh(new PlaneGeometry(6.5, 2.7), glassM);
    pane.position.set(-2.55, 1.95, 5.08);
    b.add(pane);
    const crackM = new MeshBasicMaterial({
      map: crackTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const crack = new Mesh(new PlaneGeometry(2.7, 2.7), crackM);
    crack.position.set(-1.6, 1.95, 5.1);
    b.add(crack);
    b.add(box(2.4, 2.9, 0.08, mat(0x3a5a5a, 0.6), 2.6, 1.75, 4.95));
    b.add(box(0.7, 0.9, 0.06, glowMat(0xffe1a8, 0.6), 2.6, 2.4, 5.0));
    // the sign board
    const signTex = signTexture('ATÖLYE');
    const signM = new MeshBasicMaterial({ map: signTex, color: 0x2e3a3a, toneMapped: false });
    const sign = new Mesh(new PlaneGeometry(7.6, 1.42), signM);
    sign.position.set(-0.6, 4.05, 5.32);
    b.add(box(7.9, 1.6, 0.2, trim, -0.6, 4.05, 5.2), sign);
    const signLight = new PointLight(0x5ff5e4, 0, 14, 1.6);
    signLight.position.set(-0.6, 4, 6.6);
    b.add(signLight);

    // the rolling shutter (kepenk): slats hang from the box under the sign
    const shutter = new Group();
    const slatM = mat(0x8e979b, 0.45, 0.6);
    for (let i = 0; i < 12; i++) shutter.add(box(9.6, 0.25, 0.08, slatM, 0, -0.14 - i * 0.27, 0));
    shutter.position.set(-0.85, 3.3, 5.3);
    shutter.scale.y = 0.001;
    b.add(shutter, box(9.8, 0.4, 0.4, trim, -0.85, 3.32, 5.35));
    const lowSlat = shutter.children[11];

    /* ----------------------------------------------------- inside */
    const wood = mat(0xb07a48, 0.8);
    const steel = mat(0x8c969c, 0.4, 0.6);
    const bench = new Group();
    bench.add(
      box(3.6, 0.16, 1.1, wood, 0, 1, 0),
      box(0.12, 1, 1, wood, -1.6, 0.5, 0),
      box(0.12, 1, 1, wood, 1.6, 0.5, 0),
    );
    bench.add(
      box(0.5, 0.35, 0.4, steel, 1.2, 1.25, 0),
      box(1.6, 0.08, 0.3, mat(0xd9b48a, 0.8), -0.5, 1.12, 0.1),
    );
    bench.position.set(-2.4, 0.14, -4.1);
    b.add(bench);
    // peg board with tools and shelves with stock
    b.add(box(3.4, 1.6, 0.05, mat(0xd8c29e, 0.9), -2.4, 2.4, -4.82));
    const toolM = [mat(0xd64545, 0.5), mat(0x2f5d8a, 0.5), steel];
    for (let i = 0; i < 9; i++)
      b.add(
        box(0.08, 0.5 + (i % 3) * 0.2, 0.06, toolM[i % 3] ?? steel, -3.8 + i * 0.35, 2.4, -4.76),
      );
    const stockC = [0xb98a5a, 0xc9a06a, 0x2f8f86, 0xd9734e];
    const shelf = (x: number) => {
      for (let k = 0; k < 3; k++) {
        b.add(box(2.6, 0.08, 0.7, wood, x, 0.9 + k * 0.95, -4.4));
        for (let j = 0; j < 4; j++)
          b.add(
            box(
              0.5,
              0.5,
              0.5,
              mat(stockC[(j + k) % 4] ?? 0xb98a5a, 0.9),
              x - 0.95 + j * 0.62,
              1.2 + k * 0.95,
              -4.4,
            ),
          );
      }
      b.add(
        box(0.08, 3.2, 0.7, wood, x - 1.3, 1.6, -4.4),
        box(0.08, 3.2, 0.7, wood, x + 1.3, 1.6, -4.4),
      );
    };
    shelf(1.6);
    // boxes of stock on the floor, these get wet
    const floorBoxes = [-0.6, 0.1, -0.3].map((x, i) => {
      const m = box(
        0.7,
        0.6,
        0.7,
        mat(stockC[i] ?? 0xb98a5a, 0.9),
        x + i * 0.9,
        0.44,
        -2 + i * 0.6,
      );
      b.add(m);
      return m;
    });
    // the lathe
    const lathe = new Group();
    lathe.add(box(3.4, 0.9, 1.1, mat(0x3f6f6a, 0.5, 0.3), 0, 0.45, 0));
    lathe.add(
      box(1, 0.9, 1, mat(0x4d8079, 0.5, 0.3), -1.2, 1.35, 0),
      box(0.5, 0.5, 0.6, mat(0x4d8079, 0.5, 0.3), 1.3, 1.15, 0),
    );
    lathe.add(box(2.2, 0.08, 0.2, steel, 0.1, 1.0, 0.3));
    const chuck = new Mesh(new CylinderGeometry(0.32, 0.32, 0.3, 12), steel);
    chuck.rotation.z = Math.PI / 2;
    chuck.position.set(-0.55, 1.35, 0);
    const rod = new Mesh(new CylinderGeometry(0.09, 0.09, 1.6, 8), mat(0xd9b48a, 0.5, 0.5));
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0.3, 1.35, 0);
    lathe.add(chuck, rod);
    const gear = new Group();
    gear.add(new Mesh(new CylinderGeometry(0.5, 0.5, 0.14, 16), mat(0xc9a14a, 0.4, 0.7)));
    for (let k = 0; k < 10; k++) {
      const tooth = box(0.16, 0.14, 0.16, mat(0xc9a14a, 0.4, 0.7));
      const a = (k / 10) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * 0.56, 0, Math.sin(a) * 0.56);
      gear.add(tooth);
    }
    gear.rotation.x = Math.PI / 2;
    gear.position.set(-1.2, 1.35, 0.58);
    lathe.add(gear);
    const warnM = glowMat(0xff4a2a, 0.2);
    const warn = new Mesh(new SphereGeometry(0.14, 10, 8), warnM);
    warn.position.set(-1.2, 1.95, 0);
    lathe.add(warn);
    lathe.position.set(2.4, 0.14, -1.2);
    b.add(lathe);
    // pipes along the back wall
    const pipeM = mat(0xb87333, 0.35, 0.7);
    const pipe = new Mesh(new CylinderGeometry(0.09, 0.09, 11.4, 8), pipeM);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, 3.5, -4.7);
    const drop = new Mesh(new CylinderGeometry(0.09, 0.09, 3.5, 8), pipeM);
    drop.position.set(5.4, 1.75, -4.7);
    b.add(pipe, drop);
    // extinguisher, bin, pendant lamps
    b.add(new Mesh(new CapsuleGeometry(0.16, 0.5, 4, 10), mat(0xd62828, 0.5)));
    b.children[b.children.length - 1]?.position.set(-5.2, 1.4, -4.6);
    const bin = new Mesh(new CylinderGeometry(0.38, 0.32, 0.7, 12), mat(0x5a5048, 0.8));
    bin.position.set(-4.6, 0.49, -3.5);
    b.add(bin);
    const lampOn = glowMat(0xffd59a, 2.4);
    const shade = mat(0x2f3a3a, 0.5, 0.4);
    for (const x of [-2.4, 2.4]) {
      b.add(box(0.03, 1, 0.03, shade, x, 3.7, -1.5));
      const sh = new Mesh(new ConeGeometry(0.5, 0.4, 14, 1, true), shade);
      sh.position.set(x, 3.05, -1.5);
      const bulb = new Mesh(new SphereGeometry(0.14, 8, 6), lampOn);
      bulb.position.set(x, 2.88, -1.5);
      b.add(sh, bulb);
    }
    const shopLight = new PointLight(0xffc98a, 30, 18, 1.3);
    shopLight.position.set(0, 3, -1);
    b.add(shopLight);
    const usta = makeFigure(0x2f5d8a, 0xc99472);
    usta.group.position.set(-2.4, 0.14, -3);
    usta.group.rotation.y = Math.PI / 2;
    b.add(usta.group);

    /* ----------------------------------------------------- neighbours and street life */
    const right = makeTower(7.5, 10, 10, 0x6f9a96, '#ffd9a0', 7);
    right.position.set(10.2, 5, 0);
    const left = makeTower(7, 11.5, 10, 0x8a6a8e, '#ffcf8a', 8);
    left.position.set(-19.5, 5.75, -1);
    scene.add(right, left);
    scene.add(box(6.6, 3, 0.1, mat(0x5d666b, 0.5, 0.5), 10.2, 1.6, 5.06));
    const postM = mat(0x2b2f36, 0.5, 0.5);
    const lampM = glowMat(0xffd38a, 2.6);
    for (const x of [-8, 8]) {
      scene.add(box(0.12, 4.8, 0.12, postM, x, 2.4, 6.9));
      const head = new Mesh(new SphereGeometry(0.26, 10, 8), lampM);
      head.position.set(x, 4.9, 6.9);
      scene.add(head);
    }
    const streetLight = new PointLight(0xffc77a, 32, 20, 1.5);
    streetLight.position.set(8, 4.6, 7);
    scene.add(streetLight);
    // a cat dozing on the step; it leaves when the alarm rings
    const cat = new Group();
    const fur = mat(0xe89a4a, 0.9);
    const catBody = new Mesh(new CapsuleGeometry(0.16, 0.42, 4, 8), fur);
    catBody.rotation.z = Math.PI / 2;
    catBody.position.y = 0.2;
    const catHead = new Mesh(new SphereGeometry(0.14, 10, 8), fur);
    catHead.position.set(0.36, 0.3, 0);
    const ear = new ConeGeometry(0.05, 0.1, 4);
    const e1 = new Mesh(ear, fur);
    e1.position.set(0.38, 0.45, 0.07);
    const e2 = new Mesh(ear, fur);
    e2.position.set(0.38, 0.45, -0.07);
    const tail = box(0.4, 0.05, 0.05, fur, -0.42, 0.18, 0.08);
    cat.add(catBody, catHead, e1, e2, tail);
    cat.position.set(3.6, 0.22, 6);
    scene.add(cat);

    /* ----------------------------------------------------- events */
    // 1. fire in the sawdust bin
    const fire = makeFire(new Vector3(-4.6, 0.9, -3.5), 0.6, 0.6, small ? 120 : 220, 0.7);
    const smoke = makeSmoke(new Vector3(-4.6, 1.6, -3.4), small ? 40 : 80, 0x4a4440);
    scene.add(fire.points, smoke.points);
    const fireLight = new PointLight(0xff7a2a, 0, 14, 1.4);
    fireLight.position.set(-4.2, 1.6, -3);
    scene.add(fireLight);
    // 2. the thief, his torch and the alarm
    const thief = makeFigure(0x2a2d35, 0x8a6a55);
    const bar = box(0.06, 0.9, 0.06, mat(0xb03030, 0.5, 0.4), 0.45, 1, 0.2);
    bar.rotation.z = -0.6;
    thief.group.add(bar);
    scene.add(thief.group);
    const pry = new Vector3(1.5, 0.35, 5.45);
    const sparks = makeSparks(() => pry, small ? 60 : 120);
    scene.add(sparks.points);
    const alarmM = glowMat(0xff3a1a, 0.2);
    b.add(box(0.5, 0.5, 0.3, alarmM, 4.9, 3.1, 5.3));
    const alarm = new PointLight(0xff4a1a, 0, 18, 1.4);
    alarm.position.set(4.9, 3, 6.5);
    scene.add(alarm);
    // 3. the burst pipe and the water on the floor
    const burst = new Vector3(1.4, 3.5, -4.6);
    const dropC = new Color(0x9fd8ff);
    const spray = new Swarm(
      small ? 160 : 320,
      0.16,
      (p) => {
        p.x = burst.x;
        p.y = burst.y;
        p.z = burst.z;
        p.vx = (Math.random() - 0.5) * 2.4;
        p.vy = Math.random() * 1.5;
        p.vz = 1.5 + Math.random() * 2.2;
        p.max = 0.9 + Math.random() * 0.5;
      },
      (age, out) => out.copy(dropC).multiplyScalar(1 - age * 0.5),
      true,
      -9.8,
    );
    scene.add(spray.points);
    const water = new Water(11.6, 9.6, 0x3d7fa6, 0.72);
    water.mesh.position.set(0, 0, -0.1);
    scene.add(water.mesh);
    // 4. the ball and the glass
    const ball = new Group();
    ball.add(new Mesh(new SphereGeometry(0.24, 14, 10), mat(0xf6f3ea, 0.6)));
    for (let k = 0; k < 5; k++) {
      const patch = new Mesh(new SphereGeometry(0.08, 5, 4), mat(0x1d1f24, 0.6));
      const a = (k / 5) * Math.PI * 2;
      patch.position.set(Math.cos(a) * 0.2, Math.sin(a * 1.3) * 0.12, Math.sin(a) * 0.2);
      ball.add(patch);
    }
    scene.add(ball);
    const hitAt = new Vector3(-1.6, 1.95, 5.2);
    const shards = makeSparks(() => hitAt, small ? 90 : 180, 0xbfefff);
    scene.add(shards.points);
    // 5. the machine breaks down
    const gearAt = new Vector3(1.2, 1.5, -0.6);
    const machineSparks = makeSparks(() => gearAt, small ? 70 : 140, 0xffd166);
    const machineSmoke = makeSmoke(new Vector3(1.2, 1.8, -1.2), small ? 30 : 60, 0x6a6460);
    scene.add(machineSparks.points, machineSmoke.points);

    const keys: Key[] = [
      { at: 0, pos: [15, 3.4, 25], look: [3.5, 3.2, 1] },
      { at: 0.5, pos: [-4, 3.2, 19], look: [-4, 2, 0] },
      { at: 1, pos: [-13, 3.6, 6.5], look: [-6.5, 1.6, -2.5] },
      { at: 1.5, pos: [-8, 3, 15], look: [1, 2, 4] },
      { at: 2, pos: [-1, 2.2, 13], look: [5, 1.4, 5] },
      { at: 2.5, pos: [-9, 4, 12], look: [-2, 2, 0] },
      { at: 3, pos: [-12.5, 3.4, 5], look: [-4, 1.6, -3] },
      { at: 3.5, pos: [-6, 3, 15], look: [0, 2, 4] },
      { at: 4, pos: [3, 2.3, 13.5], look: [2.5, 1.8, 5] },
      { at: 4.5, pos: [-8, 4, 12], look: [0, 1.5, 0] },
      { at: 5, pos: [-11, 3.5, 4.5], look: [-1.5, 1.4, -1.5] },
      { at: 5.5, pos: [-4, 4.5, 22], look: [0, 3.5, 2] },
      { at: 6, pos: [2, 1.6, 19.5], look: [-0.6, 6.2, 5] },
    ];
    // tall phone screens: the caption sits under the subject, so look straight at it
    const TALL: Record<number, Key['look']> = {
      1: [-4.5, 1.4, -3],
      2: [2, 1.2, 5.5],
      3: [-1.5, 1.2, -2],
      4: [-1.2, 1.9, 5],
      5: [1.5, 1.4, -1.3],
    };
    const path = new Journey(keys);
    const tall = new Journey(keys.map((k) => ({ ...k, look: TALL[k.at] ?? k.look })));

    const shardsDone = { glass: false, gear: false, pry: false };
    let last = 0;
    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tall : path).apply(camera, s);

      /* the light: dusk, night, dawn */
      const nightK = seg(s, 0.8, 1.8) * (1 - seg(s, 4.4, 5.1));
      const dayK = bump(s, 2.6, 3.1, 5.2, 5.85);
      sky.copy(DUSK).lerp(NIGHT, nightK).lerp(DAY, dayK);
      if (scene.background instanceof Color) scene.background.copy(sky);
      scene.fog?.color.copy(sky);
      hemi.intensity = lerp(0.9, 0.45, nightK) + dayK * 0.9;
      moon.intensity = lerp(1.1, 0.5, nightK) + dayK * 1.4;
      moon.color.setHex(dayK > 0.5 ? 0xfff4e4 : 0xffc6a0);
      moon.position.set(lerp(20, -18, dayK), 26, 30);
      hemi.color.copy(DUSK_SKY).lerp(DAY_SKY, dayK);
      lampM.emissiveIntensity = 2.6 * (1 - dayK);
      streetLight.intensity = 32 * (1 - dayK);
      winM.emissiveIntensity = 1 - dayK * 0.85;

      /* the shop closes for the night and opens again in the morning */
      const down = bump(s, 1.35, 1.75, 2.55, 2.95);
      shutter.scale.y = Math.max(0.001, down);
      shopLight.intensity = 30 * (1 - bump(s, 1.6, 1.8, 2.6, 2.8) * 0.7);
      usta.group.visible = s < 1.3 || s > 2.95;
      usta.walk(0, 0);

      /* 1: fire in the bin, then out */
      const burn = bump(s, 0.55, 0.85, 1.25, 1.5);
      fire.rate = burn * (small ? 130 : 240);
      smoke.rate = burn * (small ? 14 : 28);
      flicker(fireLight, t, burn * 40, 0.5);

      /* 2: the thief tries the shutter; the alarm sends him off */
      const come = seg(s, 1.6, 1.95);
      const flee = seg(s, 2.2, 2.6);
      thief.group.visible = s > 1.55 && s < 2.65;
      thief.group.position.set(lerp(12, 1.6, come) + flee * 14, 0.22, 6.15);
      thief.group.rotation.y = flee > 0 ? 0 : Math.PI;
      thief.group.rotation.x = 0;
      const tw = come < 1 || flee > 0;
      thief.walk(tw ? t * (flee > 0 ? 12 : 7) : 0, tw ? 0.6 : 0.1);
      const trying = bump(s, 1.9, 1.97, 2.08, 2.15);
      if (lowSlat) lowSlat.rotation.x = trying * 0.25 * (0.8 + Math.sin(t * 20) * 0.2);
      if (s > 1.98 && last <= 1.98 && !shardsDone.pry) {
        sparks.burst(small ? 30 : 60);
        shardsDone.pry = true;
      }
      if (s < 1.9) shardsDone.pry = false;
      const ringing = s > 2.05 && s < 2.9;
      const pulse = ringing && Math.sin(t * 12) > 0;
      alarm.intensity = pulse ? 70 : 0;
      alarmM.emissiveIntensity = pulse ? 3 : 0.2;
      const scared = seg(s, 2.05, 2.25);
      cat.position.set(3.6 - scared * 12, 0.22, 6 + scared * 0.5);
      cat.rotation.y = scared > 0 ? Math.PI : 0;
      cat.visible = s < 2.3 || s > 5.6;

      /* 3: the pipe bursts, water covers the floor, then drains */
      const leak = bump(s, 2.55, 2.75, 3.3, 3.5);
      spray.rate = leak * (small ? 120 : 240);
      const level = lerp(-0.2, 0.55, seg(s, 2.65, 3.15)) - lerp(0, 0.8, seg(s, 3.45, 3.8));
      water.update(t, level, 0.04);
      floorBoxes.forEach(
        (m, i) =>
          (m.position.y =
            0.44 +
            Math.max(0, level - 0.2) * 0.25 +
            Math.sin(t * 2 + i) * 0.01 * (level > 0.2 ? 1 : 0)),
      );

      /* 4: a stray ball cracks the window, a second hit breaks it */
      const kick = seg(s, 3.55, 3.92);
      const away = seg(s, 3.92, 4.4);
      const bx = lerp(9, -1.6, kick) + away * 2.5;
      const bz = lerp(12, 5.35, kick) + away * 4;
      const hop = Math.abs(Math.sin(kick * Math.PI * 2.5)) * 1.6 * (1 - kick) + kick * 1.7;
      ball.position.set(
        bx,
        kick < 1
          ? 0.3 + hop
          : lerp(1.95, 0.3, away) + Math.abs(Math.sin(away * 9)) * 0.5 * (1 - away),
        bz,
      );
      ball.rotation.z -= dt * 8 * (kick < 1 || away < 1 ? 1 : 0);
      ball.visible = s > 3.5 && s < 4.6;
      crackM.opacity = s > 3.92 && s < 5.5 ? 1 - seg(s, 4.05, 4.08) : 0;
      const broken = s > 4.06 && s < 5.5;
      pane.visible = !broken;
      if (s > 4.06 && last <= 4.06 && !shardsDone.glass) {
        shards.burst(small ? 80 : 170);
        shardsDone.glass = true;
      }
      if (s < 4) shardsDone.glass = false;

      /* 5: the lathe runs, jams with sparks and smoke, the warning lamp blinks */
      const running = s < 1.3 || (s > 4.5 && s < 5.05) || s > 5.8;
      const jam = bump(s, 4.95, 5.05, 5.4, 5.6);
      chuck.rotation.x += dt * (running ? 20 : 0);
      rod.rotation.x = chuck.rotation.x;
      gear.rotation.y += dt * (running ? 4 : 0);
      gear.position.x = -1.2 + Math.sin(t * 40) * 0.03 * jam;
      if (s > 5.02 && last <= 5.02 && !shardsDone.gear) {
        machineSparks.burst(small ? 60 : 120);
        shardsDone.gear = true;
      }
      if (s < 4.9) shardsDone.gear = false;
      machineSmoke.rate = jam * (small ? 10 : 20);
      warnM.emissiveIntensity = jam > 0.1 && Math.sin(t * 10) > 0 ? 3 : 0.2;

      /* 6: morning: the sign comes on */
      const neon = seg(s, 5.6, 5.95);
      const blinkOn = neon > 0.05 && (neon > 0.6 || Math.sin(t * 30) > 0);
      signM.color.setRGB(
        blinkOn ? 0.2 + neon * 0.9 : 0.18,
        blinkOn ? 0.25 + neon * 0.85 : 0.23,
        blinkOn ? 0.25 + neon * 0.85 : 0.23,
      );
      signLight.intensity = blinkOn ? neon * 26 : 0;

      fire.update(dt);
      smoke.update(dt);
      sparks.update(dt);
      spray.update(dt);
      shards.update(dt);
      machineSparks.update(dt);
      machineSmoke.update(dt);
      last = s;
    };
  });

export default init;
