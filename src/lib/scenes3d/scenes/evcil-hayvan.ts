/**
 * Evcil hayvan, a giant board game: a dog piece hops square by square along a colourful track.
 * On each special square a pop-up scene unfolds like a children's book: the park (it trips and
 * rolls), the vet (a bandage), the operating table (it naps under the lamp and wakes up with a
 * cone collar), the neighbour's garden (its tail knocks over a vase). At the end the dog is back
 * at its kennel and the camera rises: the track was a heart all along.
 * Stations: 0 opening, 1 park, 2 vet, 3 surgery, 4 neighbour, 5 closing.
 */
import {
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  DoubleSide,
  type Material,
  NeutralToneMapping,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  BoxGeometry,
  bump,
  ConeGeometry,
  CylinderGeometry,
  glowMat,
  Group,
  Journey,
  type Key,
  lerp,
  makeFigure,
  makeTree,
  mat,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  profile,
  rng,
  seg,
  SphereGeometry,
  Swarm,
  Vector3,
} from '../kit';
import { cinema } from '../run';

/** Overshooting pop (0 → a little over 1 → 1), for things that spring out of the book. */
function pop(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  const c = 1.9;
  return 1 + (c + 1) * (v - 1) ** 3 + c * (v - 1) ** 2;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function heartPath(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.4, y - s, x, y - s * 0.45);
  g.bezierCurveTo(x + s * 0.4, y - s, x + s, y - s * 0.4, x, y + s * 0.35);
  g.closePath();
}

function pawPath(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath();
  g.ellipse(x, y + s * 0.25, s * 0.42, s * 0.34, 0, 0, Math.PI * 2);
  for (const [dx, dy] of [
    [-0.45, -0.2],
    [-0.16, -0.5],
    [0.16, -0.5],
    [0.45, -0.2],
  ] as const) {
    g.moveTo(x + dx * s + s * 0.15, y + dy * s);
    g.ellipse(x + dx * s, y + dy * s, s * 0.15, s * 0.19, 0, 0, Math.PI * 2);
  }
}

/** A comic bubble above the dog: '!', '+', 'z' or a heart. */
function bubble(kind: '!' | '+' | 'z' | 'heart'): Sprite {
  const tex = canvas(128, 128, (g) => {
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#1d2747';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(64, 56, 44, 0, Math.PI * 2);
    g.moveTo(52, 96);
    g.lineTo(60, 122);
    g.lineTo(76, 96);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff';
    g.fillRect(50, 88, 30, 12);
    if (kind === 'heart') {
      g.fillStyle = '#ff5f6d';
      heartPath(g, 64, 62, 44);
      g.fill();
    } else if (kind === '+') {
      g.fillStyle = '#16a38a';
      g.fillRect(56, 30, 16, 52);
      g.fillRect(38, 48, 52, 16);
    } else {
      g.fillStyle = kind === '!' ? '#ff8a5b' : '#4a6cd4';
      g.font = `900 ${kind === '!' ? 64 : 44}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(kind === '!' ? '!' : 'zZ', 64, 58);
    }
  });
  const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true }));
  s.scale.setScalar(0.001);
  return s;
}

interface Dog {
  group: Group;
  body: Group;
  run: (phase: number, amount: number) => void;
  wag: (t: number, speed?: number) => void;
  /** 0 awake … 1 asleep (eyes shut, curled down). */
  sleep: (k: number) => void;
  /** 0 standing … 1 sitting with a front paw up. */
  sit: (k: number) => void;
  bandage: Mesh;
  collar: Mesh;
}

/** A round, toy-like dog; faces +x, about 1.5 tall. */
function makeDog(): Dog {
  const group = new Group();
  const body = new Group();
  group.add(body);
  const fur = mat(0xf0a050, 0.75);
  const cream = mat(0xfff3e2, 0.8);
  const ink = mat(0x24201c, 0.4);
  const torso = new Mesh(new CapsuleGeometry(0.4, 0.75, 4, 12), fur);
  torso.rotation.z = Math.PI / 2;
  torso.position.y = 0.78;
  const belly = new Mesh(new SphereGeometry(0.34, 12, 8), cream);
  belly.scale.set(1.5, 0.8, 0.9);
  belly.position.set(0.1, 0.6, 0);
  body.add(torso, belly);
  const head = new Group();
  head.position.set(0.66, 1.2, 0);
  head.add(new Mesh(new SphereGeometry(0.38, 14, 10), fur));
  const muzzle = new Mesh(new SphereGeometry(0.21, 12, 8), cream);
  muzzle.scale.set(1.25, 0.85, 1);
  muzzle.position.set(0.3, -0.1, 0);
  const nose = new Mesh(new SphereGeometry(0.075, 8, 6), ink);
  nose.position.set(0.55, -0.04, 0);
  head.add(muzzle, nose);
  const eyes = [0.15, -0.15].map((z) => {
    const e = new Mesh(new SphereGeometry(0.06, 8, 6), ink);
    e.position.set(0.28, 0.1, z);
    head.add(e);
    return e;
  });
  for (const z of [0.2, -0.2]) {
    const ear = new Mesh(new ConeGeometry(0.14, 0.34, 6), mat(0xc9772e, 0.75));
    ear.position.set(-0.02, 0.36, z);
    ear.rotation.x = z > 0 ? 0.25 : -0.25;
    head.add(ear);
  }
  body.add(head);
  const legG = new CylinderGeometry(0.1, 0.09, 0.5, 8);
  legG.translate(0, -0.25, 0);
  const pawG = new SphereGeometry(0.11, 8, 6);
  const legs = [
    [0.38, 0.2],
    [0.38, -0.2],
    [-0.38, 0.2],
    [-0.38, -0.2],
  ].map(([x, z]) => {
    const pivot = new Group();
    pivot.position.set(x ?? 0, 0.55, z ?? 0);
    pivot.add(new Mesh(legG, fur));
    const paw = new Mesh(pawG, cream);
    paw.position.y = -0.5;
    pivot.add(paw);
    body.add(pivot);
    return pivot;
  });
  const tail = new Group();
  tail.position.set(-0.72, 0.95, 0);
  const tailG = new CylinderGeometry(0.06, 0.1, 0.5, 6);
  tailG.translate(0, 0.25, 0);
  const tailM = new Mesh(tailG, fur);
  const tip = new Mesh(new SphereGeometry(0.08, 8, 6), cream);
  tip.position.y = 0.5;
  tail.add(tailM, tip);
  tail.rotation.z = 0.7;
  body.add(tail);
  const bandage = new Mesh(new CylinderGeometry(0.13, 0.13, 0.16, 10), mat(0xffffff, 0.9));
  bandage.position.y = -0.3;
  legs[0]?.add(bandage);
  const collarM = new MeshBasicMaterial({
    color: 0xe9f4ff,
    transparent: true,
    opacity: 0.72,
    side: DoubleSide,
  });
  const collar = new Mesh(new CylinderGeometry(0.64, 0.3, 0.4, 18, 1, true), collarM);
  collar.rotation.z = -Math.PI / 2;
  collar.position.set(0.2, 0, 0);
  head.add(collar);
  bandage.visible = false;
  collar.visible = false;
  let sitK = 0;
  return {
    group,
    body,
    bandage,
    collar,
    run(phase, amount) {
      const a = Math.sin(phase) * amount;
      const b = Math.sin(phase + Math.PI * 0.6) * amount;
      legs[0]?.rotation.set(0, 0, a);
      legs[1]?.rotation.set(0, 0, a * 0.8);
      if (sitK < 0.01) {
        legs[2]?.rotation.set(0, 0, b);
        legs[3]?.rotation.set(0, 0, b * 0.8);
      }
      head.rotation.z = Math.sin(phase * 2) * 0.06 * amount;
    },
    wag(t, speed = 14) {
      tail.rotation.x = Math.sin(t * speed) * 0.5;
    },
    sleep(k) {
      eyes.forEach((e) => e.scale.set(1, 1 - k * 0.85, 1));
      head.rotation.z = -0.35 * k;
      head.position.y = 1.2 - 0.25 * k;
      legs.forEach((l) => l.rotation.set(0, 0, k * (l.position.x > 0 ? 1.3 : -1.3)));
      body.position.y = -0.38 * k;
    },
    sit(k) {
      sitK = k;
      body.rotation.z = 0.42 * k;
      body.position.y = -0.18 * k;
      legs[2]?.rotation.set(0, 0, -1.1 * k);
      legs[3]?.rotation.set(0, 0, -1.1 * k);
      legs[0]?.rotation.set(0, 0, -0.4 * k);
      legs[1]?.rotation.set(0, 0, 0.9 * k);
    },
  };
}

const init: SceneInit = (env) =>
  cinema(env, { bg: 0xfff0d8, fog: [170, 440], exposure: 1.0, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    addLights(scene, 0xe4f3ff, 0xc9b28a, 0xfff2dc, 1.05);
    world.renderer.toneMapping = NeutralToneMapping;
    scene.background = canvas(4, 256, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#9fd3ff');
      gr.addColorStop(0.55, '#d9ecff');
      gr.addColorStop(1, '#fff0d8');
      g.fillStyle = gr;
      g.fillRect(0, 0, 4, 256);
    });
    scene.fog?.color.set(0xf4eedc);

    /* ------------------------------------------------------ the board */
    const ground = new Mesh(new CircleGeometry(260, 48), mat(0x9fdcb0, 1));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const r = rng(7);
    const K = 2.4;
    const pts: Vector3[] = [];
    for (let i = 0; i < 160; i++) {
      const t = Math.PI - (i / 160) * Math.PI * 2;
      pts.push(
        new Vector3(
          16 * Math.sin(t) ** 3 * K,
          0,
          -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * K +
            12,
        ),
      );
    }
    const track = new CatmullRomCurve3(pts, true, 'centripetal');
    const N = Math.floor(track.getLength() / 2.9);
    const tileColors = [0xff8a5b, 0xffd166, 0x6dd3b6, 0x7cb7ff, 0xc59dff, 0xff9ec4].map((c) =>
      mat(c, 0.55),
    );
    const rim = mat(0xffffff, 0.7);
    const at = (i: number, out = new Vector3()) => track.getPointAt((((i / N) % 1) + 1) % 1, out);
    const tangentAt = (i: number) => track.getTangentAt((((i / N) % 1) + 1) % 1);
    // outward normal of the (counter-clockwise, seen from above) heart
    const normalAt = (i: number) => {
      const t = tangentAt(i);
      return new Vector3(-t.z, 0, t.x).normalize();
    };
    const stopU = [0, 0.165, 0.385, 0.615, 0.835];
    const stops = stopU.map((u) => Math.round(u * N));
    const tileG = new BoxGeometry(2.4, 0.36, 2.4);
    const rimG = new BoxGeometry(2.6, 0.24, 2.6);
    for (let i = 0; i < N; i++) {
      if (stops.includes(i)) continue;
      const p = at(i);
      const tn = tangentAt(i);
      const tile = new Mesh(tileG, tileColors[i % tileColors.length] ?? rim);
      tile.position.set(p.x, 0.22, p.z);
      tile.rotation.y = -Math.atan2(tn.z, tn.x);
      const base = new Mesh(rimG, rim);
      base.position.set(p.x, 0.12, p.z);
      base.rotation.y = tile.rotation.y;
      scene.add(base, tile);
    }
    // special squares: round pads with a painted sign
    const signs = ['home', 'paw', 'plus', 'heart', 'paw'] as const;
    stops.forEach((i, k) => {
      const p = at(i);
      const pad = new Mesh(new CylinderGeometry(2.3, 2.5, 0.5, 28), rim);
      pad.position.set(p.x, 0.25, p.z);
      const face = new Mesh(
        new CircleGeometry(2.05, 28),
        new MeshBasicMaterial({
          map: canvas(256, 256, (g) => {
            g.fillStyle = ['#ffd166', '#ff8a5b', '#6dd3b6', '#7cb7ff', '#c59dff'][k] ?? '#fff';
            g.fillRect(0, 0, 256, 256);
            g.fillStyle = '#ffffff';
            const sign = signs[k];
            if (sign === 'heart') heartPath(g, 128, 140, 120);
            else if (sign === 'plus') {
              g.fillRect(104, 52, 48, 152);
              g.fillRect(52, 104, 152, 48);
            } else if (sign === 'home') {
              g.beginPath();
              g.moveTo(128, 40);
              g.lineTo(220, 120);
              g.lineTo(196, 120);
              g.lineTo(196, 210);
              g.lineTo(60, 210);
              g.lineTo(60, 120);
              g.lineTo(36, 120);
              g.closePath();
            } else pawPath(g, 128, 138, 150);
            g.fill();
          }),
        }),
      );
      face.rotation.x = -Math.PI / 2;
      face.position.set(p.x, 0.51, p.z);
      scene.add(pad, face);
    });

    // toy trees, flowers and a few clouds around the board
    for (let i = 0; i < (small ? 40 : 70); i++) {
      const a = r() * Math.PI * 2;
      const d = 52 + r() * 70;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d * 0.9 + 12;
      if (r() < 0.55) {
        const tr = makeTree(1 + r() * 1.2, [0x4fbf7a, 0x7ccf5f, 0x3fae8c][i % 3] ?? 0x4fbf7a);
        tr.position.set(x, 0, z);
        scene.add(tr);
      } else {
        const cone = new Mesh(new ConeGeometry(1, 3.2, 7), mat(0x48b37c, 0.8));
        cone.position.set(x, 1.6, z);
        cone.scale.setScalar(0.8 + r());
        scene.add(cone);
      }
    }
    const flowerG = new SphereGeometry(0.26, 8, 6);
    const petals = [0xff7aa2, 0xffd166, 0xffffff, 0xc59dff].map((c) => mat(c, 0.6));
    for (let i = 0; i < (small ? 70 : 140); i++) {
      const f = new Mesh(flowerG, petals[i % 4] ?? rim);
      const a = r() * Math.PI * 2;
      const d = r() * 110;
      f.position.set(Math.cos(a) * d, 0.2, Math.sin(a) * d + 12);
      scene.add(f);
    }
    const cloudM = mat(0xffffff, 1).clone();
    cloudM.emissive.set(0xffffff);
    cloudM.emissiveIntensity = 0.5;
    const clouds: Group[] = [];
    for (let i = 0; i < 8; i++) {
      const c = new Group();
      for (let j = 0; j < 4; j++) {
        const b = new Mesh(new SphereGeometry(2 + r() * 1.6, 10, 8), cloudM);
        b.position.set(j * 2.6 - 4, r(), r() * 1.5);
        b.scale.y = 0.75;
        c.add(b);
      }
      c.position.set(-80 + i * 24, 30 + r() * 12, -50 - r() * 40);
      clouds.push(c);
      scene.add(c);
    }

    /* -------------------------------------- home: kennel and the die */
    const home = at(stops[0] ?? 0);
    const homeN = normalAt(stops[0] ?? 0);
    const kennel = new Group();
    kennel.add(box(3, 2.2, 2.6, mat(0xff8a5b, 0.7), 0, 1.1, 0));
    const roofP = profile(
      [
        [-1.9, 0],
        [1.9, 0],
        [0, 1.4],
      ],
      3.2,
      mat(0x4a6cd4, 0.6),
      0.05,
    );
    roofP.rotation.y = Math.PI / 2;
    roofP.position.y = 2.2;
    kennel.add(roofP);
    const hole = new Mesh(new CircleGeometry(0.7, 20), mat(0x3b2a20, 1));
    hole.position.set(0, 0.9, 1.31);
    kennel.add(hole);
    kennel.position.copy(home).addScaledVector(homeN, 5);
    kennel.lookAt(home.x, 0, home.z);
    scene.add(kennel);
    const bowl = new Mesh(new CylinderGeometry(0.5, 0.36, 0.3, 14), mat(0x7cb7ff, 0.5));
    bowl.position
      .copy(home)
      .addScaledVector(homeN, 3.4)
      .add(new Vector3(2.6, 0.15, 0));
    scene.add(bowl);
    const die = new Group();
    const dieM = mat(0xffffff, 0.4);
    die.add(new Mesh(new BoxGeometry(2, 2, 2), dieM));
    const pip = new SphereGeometry(0.17, 8, 6);
    const pipM = mat(0x1d2747, 0.4);
    const pipsOn = (n: number, place: (u: number, v: number) => Vector3) => {
      const spots: Record<number, [number, number][]> = {
        1: [[0, 0]],
        2: [
          [-0.5, -0.5],
          [0.5, 0.5],
        ],
        3: [
          [-0.5, -0.5],
          [0, 0],
          [0.5, 0.5],
        ],
        4: [
          [-0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
          [0.5, -0.5],
        ],
        5: [
          [-0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
          [0.5, -0.5],
          [0, 0],
        ],
        6: [
          [-0.5, -0.5],
          [-0.5, 0],
          [-0.5, 0.5],
          [0.5, -0.5],
          [0.5, 0],
          [0.5, 0.5],
        ],
      };
      for (const [u, v] of spots[n] ?? []) {
        const m = new Mesh(pip, pipM);
        m.position.copy(place(u, v));
        die.add(m);
      }
    };
    pipsOn(1, (u, v) => new Vector3(u, v, 1));
    pipsOn(6, (u, v) => new Vector3(u, v, -1));
    pipsOn(2, (u, v) => new Vector3(1, u, v));
    pipsOn(5, (u, v) => new Vector3(-1, u, v));
    pipsOn(3, (u, v) => new Vector3(u, 1, v));
    pipsOn(4, (u, v) => new Vector3(u, -1, v));
    const dieRest = home
      .clone()
      .addScaledVector(homeN, 2.5)
      .add(new Vector3(-4.2, 1, 0));
    scene.add(die);

    /* ------------------------------------------------ the pop-up scenes */
    const stage = (k: number) => {
      const i = stops[k] ?? 0;
      const p = at(i);
      const n = normalAt(i);
      const g = new Group();
      g.position.copy(p).addScaledVector(n, 4.2);
      g.lookAt(p.x, 0, p.z);
      scene.add(g);
      return { g, p, n, i };
    };
    const backdrop = (g: Group, draw: (c: CanvasRenderingContext2D) => void) => {
      const hinge = new Group();
      hinge.position.z = -3;
      const plane = new PlaneGeometry(10, 6);
      plane.translate(0, 3, 0);
      const front = new Mesh(
        plane,
        new MeshBasicMaterial({ map: canvas(512, 307, draw), fog: false }),
      );
      const card = new Mesh(new BoxGeometry(10.3, 6.3, 0.2), mat(0xf6efe2, 0.9));
      card.position.set(0, 3, -0.12);
      hinge.add(card, front);
      g.add(hinge);
      return hinge;
    };
    const props = (g: Group) => {
      const p = new Group();
      g.add(p);
      return p;
    };

    // 1. park
    const park = stage(1);
    const parkBack = backdrop(park.g, (c) => {
      c.fillStyle = '#bfe6ff';
      c.fillRect(0, 0, 512, 307);
      c.fillStyle = '#ffd166';
      c.beginPath();
      c.arc(420, 70, 38, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#8fd48a';
      c.beginPath();
      c.ellipse(120, 300, 220, 120, 0, 0, Math.PI * 2);
      c.ellipse(400, 310, 220, 100, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#4fbf7a';
      for (const x of [70, 170, 330, 450]) {
        c.beginPath();
        c.arc(x, 180, 40, 0, Math.PI * 2);
        c.fill();
      }
    });
    const parkProps = props(park.g);
    for (const [x, z, s] of [
      [-3.5, -1.2, 1.6],
      [3.8, -1.5, 1.3],
    ] as const) {
      const tr = makeTree(s, 0x46b86a);
      tr.position.set(x, 0, z);
      parkProps.add(tr);
    }
    const bench = new Group();
    bench.add(box(2.2, 0.14, 0.6, mat(0xe0884a, 0.7), 0, 0.6, 0));
    bench.add(box(2.2, 0.5, 0.1, mat(0xe0884a, 0.7), 0, 0.95, -0.28));
    for (const x of [-0.9, 0.9]) bench.add(box(0.12, 0.6, 0.5, mat(0x4a6cd4, 0.6), x, 0.3, 0));
    bench.position.set(0.5, 0, -1.6);
    parkProps.add(bench);
    const ball = new Mesh(new SphereGeometry(0.3, 12, 10), mat(0xff5f6d, 0.4));
    scene.add(ball);

    // 2. vet
    const vet = stage(2);
    const vetBack = backdrop(vet.g, (c) => {
      c.fillStyle = '#d8f5ee';
      c.fillRect(0, 0, 512, 307);
      c.fillStyle = '#ffffff';
      c.fillRect(60, 70, 392, 237);
      c.fillStyle = '#6dd3b6';
      c.fillRect(40, 50, 432, 34);
      c.fillStyle = '#7cb7ff';
      c.fillRect(100, 130, 90, 80);
      c.fillRect(322, 130, 90, 80);
      c.fillStyle = '#16a38a';
      c.fillRect(236, 110, 40, 120);
      c.fillRect(196, 150, 120, 40);
      c.fillStyle = '#ffffff';
      pawPath(c, 256, 172, 38);
      c.fill();
    });
    const vetProps = props(vet.g);
    const table = new Group();
    table.add(box(2.4, 0.2, 1.6, mat(0xdfe9f2, 0.3, 0.5), 0, 1.1, 0));
    for (const x of [-1, 1]) table.add(box(0.14, 1.1, 0.14, mat(0x9aa7b8, 0.4, 0.6), x, 0.55, 0));
    table.position.set(0, 0, 0.6);
    vetProps.add(table);
    const vetPerson = makeFigure(0xf4f7fb, 0xb98564);
    vetPerson.group.position.set(-2.4, 0, -0.6);
    vetPerson.group.rotation.y = -0.5;
    vetProps.add(vetPerson.group);
    for (const [x, c] of [
      [2.1, 0x6dd3b6],
      [2.5, 0xffd166],
      [2.85, 0xff8a5b],
    ] as const) {
      const bottle = new Mesh(new CylinderGeometry(0.16, 0.16, 0.5, 10), mat(c, 0.4));
      bottle.position.set(x, 0.25, -1);
      vetProps.add(bottle);
    }

    // 3. surgery
    const sur = stage(3);
    const surBack = backdrop(sur.g, (c) => {
      c.fillStyle = '#e3ecff';
      c.fillRect(0, 0, 512, 307);
      c.fillStyle = '#c7d7ff';
      c.fillRect(0, 230, 512, 77);
      c.strokeStyle = '#4a6cd4';
      c.lineWidth = 8;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(40, 120);
      for (const [x, y] of [
        [140, 120],
        [165, 70],
        [190, 170],
        [215, 120],
        [330, 120],
        [355, 80],
        [380, 150],
        [400, 120],
        [480, 120],
      ] as const)
        c.lineTo(x, y);
      c.stroke();
    });
    const surProps = props(sur.g);
    const bed = new Group();
    bed.add(box(2.8, 0.3, 1.6, mat(0xffffff, 0.6), 0, 1.0, 0));
    bed.add(box(0.3, 1.0, 0.3, mat(0x9aa7b8, 0.4, 0.6), 0, 0.5, 0));
    const blanket = box(1.9, 0.34, 1.7, mat(0x4a8dff, 0.8), -0.2, 1.75, 0);
    bed.add(blanket);
    bed.position.set(0, 0, 0.6);
    surProps.add(bed);
    const lampArm = new Group();
    lampArm.add(box(0.12, 4.2, 0.12, mat(0x9aa7b8, 0.4, 0.6), -2.2, 2.1, -0.4));
    lampArm.add(box(2.4, 0.12, 0.12, mat(0x9aa7b8, 0.4, 0.6), -1.05, 4.2, -0.4));
    const lampHead = new Mesh(new CylinderGeometry(0.9, 0.5, 0.4, 20), mat(0xf4f7fb, 0.4));
    lampHead.position.set(0, 4, 0.2);
    const lampFace = new Mesh(new CircleGeometry(0.85, 20), glowMat(0xfff6d8, 0.1));
    lampFace.rotation.x = Math.PI / 2;
    lampFace.position.set(0, 3.79, 0.2);
    lampArm.add(lampHead, lampFace);
    surProps.add(lampArm);
    const lampLight = new PointLight(0xfff2cc, 0, 9, 1.4);
    lampLight.position.set(0, 3.5, 0.4);
    surProps.add(lampLight);
    const beam = new Mesh(
      new ConeGeometry(1.6, 2.6, 24, 1, true),
      new MeshBasicMaterial({
        color: 0xffe9a8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    beam.position.set(0, 2.5, 0.3);
    surProps.add(beam);

    // 4. neighbour's garden
    const nb = stage(4);
    const nbBack = backdrop(nb.g, (c) => {
      c.fillStyle = '#ffe3ef';
      c.fillRect(0, 0, 512, 307);
      c.fillStyle = '#c59dff';
      c.fillRect(130, 60, 250, 247);
      c.beginPath();
      c.moveTo(110, 70);
      c.lineTo(255, 0);
      c.lineTo(400, 70);
      c.fill();
      c.fillStyle = '#fff6dc';
      c.fillRect(170, 110, 70, 60);
      c.fillRect(280, 110, 70, 60);
      c.fillStyle = '#ff7aa2';
      for (let x = 170; x < 350; x += 22) {
        c.beginPath();
        c.arc(x + 10, 178, 10, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#ffffff';
      for (let x = 0; x < 512; x += 34) c.fillRect(x, 230, 20, 77);
      c.fillRect(0, 250, 512, 14);
    });
    const nbProps = props(nb.g);
    const stand = new Group();
    stand.add(box(2.2, 0.14, 1, mat(0xe0884a, 0.7), 0, 1.0, 0));
    for (const x of [-0.95, 0.95]) stand.add(box(0.12, 1, 0.8, mat(0xe0884a, 0.7), x, 0.5, 0));
    stand.position.set(2.6, 0, -0.4);
    nbProps.add(stand);
    const vase = new Group();
    vase.add(new Mesh(new CylinderGeometry(0.22, 0.3, 0.6, 12), mat(0x4a6cd4, 0.4)));
    for (const [x, c] of [
      [-0.12, 0xff7aa2],
      [0.1, 0xffd166],
      [0, 0xffffff],
    ] as const) {
      const f = new Mesh(new SphereGeometry(0.16, 8, 6), mat(c, 0.6));
      f.position.set(x, 0.55 + Math.abs(x), 0);
      vase.add(f);
    }
    vase.position.set(3.3, 1.4, -0.4);
    nbProps.add(vase);
    const pots = [1.9, 2.45].map((x) => {
      const pt = new Mesh(new CylinderGeometry(0.22, 0.17, 0.36, 10), mat(0xe0703f, 0.8));
      pt.position.set(x, 1.25, -0.4);
      const leaf = new Mesh(new SphereGeometry(0.24, 8, 6), mat(0x4fbf7a, 0.8));
      leaf.position.y = 0.3;
      pt.add(leaf);
      nbProps.add(pt);
      return pt;
    });
    const neighbour = makeFigure(0xc59dff, 0xd9a57f);
    neighbour.group.position.set(-2.6, 0, -0.8);
    neighbour.group.rotation.y = -0.4;
    nbProps.add(neighbour.group);

    const scenes = [
      { back: parkBack, props: parkProps },
      { back: vetBack, props: vetProps },
      { back: surBack, props: surProps },
      { back: nbBack, props: nbProps },
    ];

    /* ------------------------------------------------------- the dog */
    const dog = makeDog();
    dog.group.scale.setScalar(1.25);
    scene.add(dog.group);
    const bubbles = [bubble('!'), bubble('+'), bubble('z'), bubble('heart'), bubble('!')];
    bubbles.forEach((b) => scene.add(b));
    const confetti = new Swarm(
      small ? 120 : 260,
      0.5,
      (p) => {
        const a = Math.random() * Math.PI * 2;
        const sp = 2 + Math.random() * 5;
        p.x = home.x;
        p.y = 1;
        p.z = home.z;
        p.vx = Math.cos(a) * sp;
        p.vy = 8 + Math.random() * 7;
        p.vz = Math.sin(a) * sp;
        p.max = 2.6;
      },
      (age, out) => {
        const k = Math.floor(age * 997) % 4;
        return out.set([0xff8a5b, 0xffd166, 0x6dd3b6, 0xc59dff][k] ?? 0xffffff);
      },
      false,
      -9,
    );
    (confetti.points.material as Material).opacity = 0.95;
    scene.add(confetti.points);

    /* ---------------------------------------------------- the camera */
    const wide = !matchMedia('(max-width: 759px)').matches;
    const shot = (at: number, pos: Vector3, subj: Vector3, shift = 0): Key => {
      const d = new Vector3(subj.x - pos.x, 0, subj.z - pos.z).normalize();
      const k = -(wide ? shift : shift * 0.2);
      const far = wide || !shift ? 1 : 1.18;
      const p = subj.clone().lerp(pos, far);
      const y = subj.y - (wide || !shift ? 0 : 1.2);
      return {
        at,
        pos: [p.x, p.y, p.z],
        look: [subj.x - d.z * k, y, subj.z + d.x * k],
      };
    };
    const keys: Key[] = [];
    const up = (y: number) => new Vector3(0, y, 0);
    keys.push(
      shot(
        0,
        home
          .clone()
          .addScaledVector(homeN, 22)
          .add(up(10))
          .add(new Vector3(-9, 0, 0)),
        home.clone().addScaledVector(homeN, 1).add(up(1.5)),
      ),
    );
    stops.forEach((i, k) => {
      const p = at(i);
      const n = normalAt(i);
      const tn = tangentAt(i);
      if (k > 0) {
        const side = k % 2 ? 1 : -1;
        const subj = p.clone().addScaledVector(n, 2.4).add(up(1.5));
        const base = p.clone().addScaledVector(n, -12.5).add(up(4.8));
        keys.push(
          shot(k - 0.24, base.clone().addScaledVector(tn, -6).add(up(1.4)), subj, side * 1.2),
        );
        keys.push(shot(k, base, subj, side * 2.2));
        keys.push(
          shot(k + 0.22, base.clone().addScaledVector(tn, 5).add(up(0.6)), subj, side * 1.2),
        );
      }
      // follow the hop to the next square from inside the heart
      const mid = i + ((stops[k + 1] ?? N) - i) / 2;
      const m = at(mid);
      const mn = normalAt(mid);
      keys.push(shot(k + 0.5, m.clone().addScaledVector(mn, -17).add(up(9)), m.clone().add(up(1))));
    });
    keys.push(shot(4.8, new Vector3(0, 62, 96), new Vector3(0, 0, 26)));
    keys.push(
      shot(
        5,
        wide ? new Vector3(0, 100, 66) : new Vector3(0, 165, 70),
        new Vector3(0, 0, wide ? 23 : 30),
      ),
    );
    const path = new Journey(keys);

    const tmp = new Vector3();
    let last = 0;

    return ({ s, t, dt }) => {
      path.apply(camera, s);
      clouds.forEach((c, i) => (c.position.x += dt * (0.4 + (i % 3) * 0.2)));

      /* the die rolls at the start */
      const roll = seg(s, 0.02, 0.3);
      die.position.copy(dieRest).add(up(Math.sin(Math.PI * roll) * 3));
      die.rotation.set(roll * Math.PI * 3, roll * Math.PI * 1.5, roll * Math.PI * 2);

      /* pop-ups unfold as the dog comes near, and fold away later */
      scenes.forEach(({ back, props: pr }, j) => {
        const k = j + 1;
        const o = seg(s, k - 0.55, k - 0.25) * (1 - seg(s, k + 0.55, k + 0.8) * 0.0);
        back.rotation.x = lerp(-Math.PI / 2, 0, pop(o));
        pr.scale.set(1, Math.max(0.001, pop(seg(s, k - 0.42, k - 0.18))), 1);
      });

      /* the dog: hops tile by tile on each leg, does its thing at each stop */
      let tile = stops[0] ?? 0;
      let hop = 0;
      let moving = false;
      let leg = -1;
      for (let k = 0; k < 5; k++) {
        const a = k + 0.3;
        const b = k + 0.72;
        const from = stops[k] ?? 0;
        const to = stops[k + 1] ?? N;
        if (s >= b) tile = to;
        else if (s > a) {
          const x = ((s - a) / (b - a)) * (to - from);
          tile = from + x;
          hop = x - Math.floor(x);
          moving = true;
          leg = k;
        }
        if (s <= a) break;
      }
      const station = Math.min(5, Math.round(s));
      at(tile, tmp);
      dog.group.position.copy(tmp);
      dog.group.position.y = 0.5 + Math.sin(Math.PI * hop) * (moving ? 1.1 : 0);
      if (tile >= N - 0.01) dog.group.position.y = 0.5;
      const tn = tangentAt(tile);
      let yaw = -Math.atan2(tn.z, tn.x);
      if (!moving) {
        // stand sideways to the camera, facing along the track
        yaw = -Math.atan2(tn.z, tn.x) + (station >= 1 && station <= 4 ? 0.5 : 0);
      }
      dog.group.rotation.set(0, yaw, 0);
      const squash = moving ? 1 - 0.18 * (1 - Math.sin(Math.PI * hop)) ** 4 : 1;
      dog.body.scale.set(1 / Math.sqrt(squash), squash, 1);
      dog.run(t * 16, moving ? 0.7 : 0);
      dog.wag(t, moving ? 18 : 10);
      if (leg < 0 && s < 0.3) dog.wag(t, 12);

      /* 1: chases the ball, trips and rolls over, sits with a paw up */
      const k1 = s - 1;
      const chase = seg(k1, -0.3, -0.1);
      const tumble = seg(k1, -0.12, 0.04);
      const sitK = s > 0.6 && s < 1.32 ? seg(k1, 0.0, 0.1) : 0;
      if (s > 0.68 && s < 1.32) {
        const c = at(stops[1] ?? 0);
        const nn = normalAt(stops[1] ?? 0);
        // a small loop on the pad, then the roll
        const ang = chase * Math.PI * 2;
        dog.group.position.set(
          c.x + Math.sin(ang) * 1.2 * (1 - tumble),
          0.5 + Math.sin(Math.PI * tumble) * 0.9,
          c.z + (1 - Math.cos(ang)) * 0.6 * (1 - tumble),
        );
        dog.group.rotation.x = tumble * Math.PI * 2;
        if (chase > 0 && chase < 1) {
          dog.group.rotation.y = yaw - ang;
          dog.run(t * 18, 0.8);
        }
        ball.position.copy(c).addScaledVector(nn, -1.6 + 3 * seg(k1, -0.35, -0.05));
        ball.position.y = 0.8 + Math.abs(Math.sin(k1 * 30)) * 0.8 * (1 - seg(k1, -0.1, 0.1));
      } else {
        const c = at(stops[1] ?? 0);
        ball.position.copy(c).addScaledVector(normalAt(stops[1] ?? 0), s < 1 ? -1.6 : 1.4);
        ball.position.y = 0.8;
      }
      dog.sit(sitK);

      /* 2: hops on the table, the vet puts on a bandage */
      const onTable2 = s > 1.72 && s < 2.3 ? bump(s, 1.72, 1.8, 2.22, 2.3) : 0;
      if (onTable2 > 0) {
        tmp.set(0, 0, 0.6);
        vet.g.localToWorld(tmp);
        dog.group.position.lerp(tmp, onTable2);
        dog.group.position.y = lerp(0.5, 1.3 * 1.0, onTable2) + Math.sin(Math.PI * onTable2) * 0.8;
      }
      dog.bandage.visible = s > 1.98;
      vetPerson.walk(0, 0);

      /* 3: naps under the lamp, wakes up with a cone collar */
      const onBed = s > 2.72 && s < 3.3 ? bump(s, 2.72, 2.8, 3.22, 3.3) : 0;
      if (onBed > 0) {
        tmp.set(0, 0, 0.6);
        sur.g.localToWorld(tmp);
        dog.group.position.lerp(tmp, onBed);
        dog.group.position.y = lerp(0.5, 1.15, onBed) + Math.sin(Math.PI * onBed) * 0.8;
      }
      const nap = bump(s, 2.82, 2.9, 3.04, 3.12);
      dog.sleep(nap);
      blanket.visible = nap > 0.4;
      blanket.scale.y = Math.max(0.01, nap);
      const lamp = bump(s, 2.82, 2.9, 3.06, 3.16);
      lampLight.intensity = lamp * 70;
      lampFace.material.emissiveIntensity = 0.1 + lamp * 2.6;
      beam.material.opacity = lamp * 0.4;
      dog.collar.visible = s > 3.08;

      /* 4: runs past the stand, the wagging tail knocks the vase over */
      const knock = seg(s, 3.88, 4.04);
      vase.rotation.z = -knock * 1.57;
      vase.position.set(3.3 + knock * 0.8, Math.max(0.25, 1.4 - seg(s, 3.96, 4.1) * 1.15), -0.4);
      pots.forEach((pt, i) => {
        const f = seg(s, 3.9 + i * 0.04, 4.05 + i * 0.04);
        pt.rotation.x = -f * 1.5;
        pt.position.set(pt.position.x, 1.25 - f * 1.05, -0.4 + f * 0.7);
      });
      if (s > 3.68 && s < 4.3) {
        const zig = seg(s, 3.7, 3.98);
        const sw = Math.sin(zig * Math.PI);
        tmp.set(sw * 1.6, 0, 4.2 - sw * 2.4);
        nb.g.localToWorld(tmp);
        dog.group.position.copy(tmp);
        dog.group.position.y = 0.5;
        if (zig > 0 && zig < 1) dog.run(t * 18, 0.8);
        dog.wag(t, zig > 0 && zig < 1.0 ? 26 : 10);
      }

      /* comic bubbles over the dog */
      bubbles.forEach((b, i) => {
        const k = i + 1;
        let show = bump(s, k - 0.06, k, k + 0.2, k + 0.28);
        if (i === 2) show = bump(s, 2.86, 2.92, 3.02, 3.06);
        if (i === 3) show = bump(s, 3.08, 3.12, 3.25, 3.3);
        if (i === 4) show = bump(s, 3.94, 4, 4.2, 4.28);
        b.visible = show > 0.01;
        b.scale.setScalar(Math.max(0.001, pop(show)) * 1.5);
        b.position.copy(dog.group.position).add(up(2.6 + Math.sin(t * 3) * 0.08));
      });

      /* closing: home again, confetti */
      if (s >= 4.72 && last < 4.72) confetti.burst(small ? 110 : 240);
      confetti.update(dt);
      last = s;
    };
  });

export default init;
