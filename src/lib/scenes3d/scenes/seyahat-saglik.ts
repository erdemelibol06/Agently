/**
 * Seyahat sağlık, one take around a tiny planet at dusk: a passport gets its stamp while a jet
 * rolls down the runway and takes off → it flies over the curve of the world, leaving a dotted
 * route → it lands in a foreign town where an ambulance waits at a clinic → an air ambulance
 * flies the way home on a second route → the camera pulls back to the whole planet.
 * Stations: 0 opening, 1 visa and take-off, 2 the trip, 3 treatment abroad, 4 the way home,
 * 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  PointLight,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import {
  box,
  bump,
  glowMat,
  Journey,
  lerp,
  makeCar,
  makeFigure,
  mat,
  profile,
  rng,
  seg,
} from '../kit';
import { cinema } from '../run';

const R = 30;
const H = R + 0.4;
const PLATEAU = 0.42;

/** A stylised airliner, about 5 long; faces +z. */
function makeJet(body: number, tail: number): Group {
  const g = new Group();
  const bm = mat(body, 0.35, 0.25);
  const tm = mat(tail, 0.5);
  const dark = mat(0x3a3f52, 0.5, 0.4);
  const fus = new Mesh(new CapsuleGeometry(0.42, 4.2, 6, 14), bm);
  fus.rotation.x = Math.PI / 2;
  g.add(fus);
  const win = glowMat(0xffe2a8, 1.4);
  g.add(box(0.03, 0.1, 3.2, win, 0.41, 0.12, 0.3), box(0.03, 0.1, 3.2, win, -0.41, 0.12, 0.3));
  for (const side of [-1, 1]) {
    const w = box(2.9, 0.08, 1.05, bm);
    w.position.set(side * 1.55, -0.14, -0.15);
    w.rotation.y = side * 0.34;
    const eng = new Mesh(new CylinderGeometry(0.22, 0.2, 0.85, 12), dark);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(side * 1.35, -0.42, 0.25);
    const st = box(1.1, 0.06, 0.5, bm);
    st.position.set(side * 0.65, 0.12, -2.35);
    st.rotation.y = side * 0.3;
    g.add(w, eng, st);
  }
  const fin = box(0.08, 1.15, 0.95, tm, 0, 0.75, -2.3);
  fin.rotation.x = -0.4;
  g.add(fin, box(0.86, 0.1, 0.6, tm, 0, -0.05, 1.6));
  return g;
}

/** Rows of points far away. */
function makeStars(n: number, seed: number): Points {
  const r = rng(seed);
  const p: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(320);
    p.push(v.x, v.y, v.z);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  return new Points(
    g,
    new PointsMaterial({ color: 0xfff1d6, size: 1.7, sizeAttenuation: false, fog: false }),
  );
}

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x0d1846, exposure: 1.1, fov: 40 }, ({ scene, camera, small }) => {
    scene.add(new HemisphereLight(0x8fa6ff, 0x3a1f3a, 0.9));
    const key = new DirectionalLight(0xffc49a, 2.4);
    key.position.set(-50, 40, 40);
    const rim = new DirectionalLight(0x7fb0ff, 1.1);
    rim.position.set(60, 10, -40);
    scene.add(key, rim, makeStars(small ? 380 : 700, 9));

    /* ----------------------------------------------------- the planet */
    const home = new Vector3(0, 1, 0);
    const dest = new Vector3(0.851, 0.3, 0.431).normalize();
    const THETA = home.angleTo(dest);
    const t0 = dest
      .clone()
      .sub(home.clone().multiplyScalar(home.dot(dest)))
      .normalize();
    const n = home.clone().cross(dest).normalize();
    /** Point on the great circle home → dest at angle θ, radius r, pushed sideways by `off`. */
    const at = (theta: number, r: number, off = 0) =>
      home
        .clone()
        .multiplyScalar(Math.cos(theta))
        .add(t0.clone().multiplyScalar(Math.sin(theta)))
        .add(n.clone().multiplyScalar(off))
        .normalize()
        .multiplyScalar(r);
    /** Ground height on the two flat plateaus. */
    const ground = (theta: number) =>
      theta < THETA / 2 ? H / Math.cos(theta) : H / Math.cos(theta - THETA);

    const geo = new IcosahedronGeometry(R, small ? 14 : 20);
    const p = geo.getAttribute('position');
    const cols = new Float32Array(p.count * 3);
    const v = new Vector3();
    const noise = (d: Vector3) =>
      Math.sin(d.x * 3.1 + 1.7) * Math.sin(d.y * 2.3 + 0.4) * Math.sin(d.z * 2.9 + 2.1) +
      0.45 * Math.sin(d.x * 6.3 + d.z * 4.1) * Math.sin(d.y * 5.2 + 1.3);
    const height = (d: Vector3) => {
      const ch = d.dot(home);
      const cd = d.dot(dest);
      if (ch > Math.cos(PLATEAU)) return H / ch;
      if (cd > Math.cos(PLATEAU)) return H / cd;
      const f = noise(d) + Math.max(0, ch - 0.82) * 4 + Math.max(0, cd - 0.82) * 4;
      return f > 0.05 ? R + 0.3 + Math.max(0, f - 0.05) * 3.2 : R;
    };
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      v.multiplyScalar(height(v));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const sea = new Color(0x2a7fb5);
    const deep = new Color(0x1f5f99);
    const sand = new Color(0xf0c98a);
    const grass = new Color(0x84b86e);
    const hill = new Color(0x5f9a63);
    const snow = new Color(0xf4f1ea);
    const apron = new Color(0xd9cdb8);
    const c = new Color();
    const a = new Vector3();
    const b = new Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      v.fromBufferAttribute(p, i + 2)
        .add(a)
        .add(b)
        .divideScalar(3);
      const r = v.length();
      const d = v.normalize();
      const flat = d.dot(home) > Math.cos(PLATEAU) || d.dot(dest) > Math.cos(PLATEAU);
      if (flat) c.copy(apron);
      else if (r < R + 0.05) c.copy(noise(d) > -0.3 ? sea : deep);
      else if (r < R + 0.55) c.copy(sand);
      else if (r < R + 1.6) c.copy(grass);
      else if (r < R + 2.5) c.copy(hill);
      else c.copy(snow);
      for (let k = 0; k < 3; k++) {
        cols[(i + k) * 3] = c.r;
        cols[(i + k) * 3 + 1] = c.g;
        cols[(i + k) * 3 + 2] = c.b;
      }
    }
    geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const planet = new Mesh(
      geo,
      new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }),
    );
    scene.add(planet);
    const air = new Mesh(
      new SphereGeometry(R * 1.13, 48, 32),
      new MeshBasicMaterial({
        color: 0x5f9dff,
        transparent: true,
        opacity: 0.16,
        side: BackSide,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(air);

    /** A frame standing on a plateau: x along the route, y up, z toward the viewer. */
    const frameAt = (up: Vector3, along: Vector3) => {
      const g = new Group();
      const x = along.clone().normalize();
      const z = x.clone().cross(up).normalize();
      g.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, up, z));
      g.position.copy(up).multiplyScalar(H);
      scene.add(g);
      return g;
    };
    const destAlong = home
      .clone()
      .multiplyScalar(-Math.sin(THETA))
      .add(t0.clone().multiplyScalar(Math.cos(THETA)));
    const H0 = frameAt(home, t0);
    const D0 = frameAt(dest, destAlong);
    const local = (g: Group, x: number, y: number, z: number): [number, number, number] => {
      const w = new Vector3(x, y, z).applyQuaternion(g.quaternion).add(g.position);
      return [w.x, w.y, w.z];
    };

    /* ----------------------------------------------------- home airport */
    const tarmac = mat(0x3b3f4e, 0.9);
    const paint = mat(0xf4ecd8, 0.6);
    H0.add(box(16, 0.08, 2.6, tarmac, 0.6, 0.04, 0));
    for (let x = -6.5; x < 8; x += 1.6) H0.add(box(0.8, 0.02, 0.12, paint, x, 0.09, 0));
    const edge = glowMat(0xffb35c, 2);
    const edgeLights: Mesh[] = [];
    for (let x = -7; x <= 8.5; x += 0.75)
      for (const z of [-1.45, 1.45]) {
        const l = new Mesh(new SphereGeometry(0.07, 6, 4), edge);
        l.position.set(x, 0.12, z);
        H0.add(l);
        edgeLights.push(l);
      }
    const terminal = new Group();
    terminal.add(box(7, 1.4, 2.2, mat(0xeae4d8, 0.7), 0, 0.7, 0));
    terminal.add(box(6.8, 0.6, 0.05, glowMat(0xffd59a, 1.1), 0, 0.85, 1.12));
    const tower = new Mesh(new CylinderGeometry(0.35, 0.45, 3.4, 10), mat(0xeae4d8, 0.7));
    tower.position.set(3.9, 1.7, 0.4);
    const cab = new Mesh(new CylinderGeometry(0.75, 0.6, 0.7, 10), glowMat(0x9fe0ff, 0.9));
    cab.position.set(3.9, 3.7, 0.4);
    terminal.add(tower, cab, box(1.7, 0.12, 1.7, mat(0x2b2f3d, 0.6), 3.9, 4.1, 0.4));
    terminal.position.set(0, 0, -5.2);
    H0.add(terminal);
    const beacon = new PointLight(0xffa860, 0, 14, 1.6);
    beacon.position.set(3.9, 4.6, -4.8);
    H0.add(beacon);

    /* the passport and its stamp */
    const passport = new Group();
    const cover = mat(0x7a1f2e, 0.6);
    passport.add(box(3.3, 0.12, 2.3, cover, 0, 0, 0));
    passport.add(box(1.55, 0.06, 2.15, mat(0xfbf5e8, 0.8), -0.8, 0.09, 0));
    passport.add(box(1.55, 0.06, 2.15, mat(0xf3ead8, 0.8), 0.8, 0.09, 0));
    const lineM = mat(0xc9bba0, 0.8);
    for (let k = 0; k < 5; k++)
      passport.add(box(1.1, 0.02, 0.06, lineM, -0.8, 0.13, -0.7 + k * 0.35));
    const markM = new MeshBasicMaterial({ color: 0xff6b4a, transparent: true, opacity: 0 });
    const mark = new Mesh(new TorusGeometry(0.5, 0.07, 6, 32), markM);
    mark.rotation.x = Math.PI / 2;
    mark.position.set(0.8, 0.14, 0);
    const tick1 = box(0.32, 0.03, 0.09, markM, 0.66, 0.14, 0.08);
    tick1.rotation.y = -0.8;
    const tick2 = box(0.6, 0.03, 0.09, markM, 0.92, 0.14, -0.05);
    tick2.rotation.y = 0.7;
    passport.add(mark, tick1, tick2);
    const stamp = new Group();
    stamp.add(new Mesh(new CylinderGeometry(0.55, 0.55, 0.25, 24), mat(0x2b2f3d, 0.5)));
    const handle = new Mesh(new CylinderGeometry(0.16, 0.2, 0.9, 12), mat(0xc9763d, 0.6));
    handle.position.y = 0.55;
    const knob = new Mesh(new SphereGeometry(0.28, 12, 8), mat(0xc9763d, 0.6));
    knob.position.y = 1.05;
    stamp.add(handle, knob);
    passport.add(stamp);
    passport.position.set(0.4, 3.4, 4.8);
    passport.scale.setScalar(0.7);
    passport.rotation.set(0.95, 0.35, 0);
    H0.add(passport);

    /* ----------------------------------------------------- the town abroad */
    D0.add(box(16, 0.08, 2.6, tarmac, -2, 0.04, 0));
    for (let x = -9; x < 5; x += 1.6) D0.add(box(0.8, 0.02, 0.12, paint, x, 0.09, 0));
    D0.add(new Mesh(new CylinderGeometry(9.4, 9.4, 0.06, 40), mat(0xe8dcc6, 0.9)));
    D0.children[D0.children.length - 1]?.position.set(0, 0.02, 4.5);
    const houseCols = [0xd9734e, 0xe8b54a, 0x3f9a96, 0xf2e6cf, 0xd98a9c, 0x6f8fd6, 0xe9a46a];
    const winOn = glowMat(0xffd18a, 1.3);
    const rr = rng(17);
    houseCols.forEach((col, i) => {
      const w = 1.5;
      const h = 2.6 + rr() * 1.6;
      const x = -8.2 + i * 1.62;
      const house = new Group();
      house.add(box(w, h, 1.6, mat(col, 0.8), 0, h / 2, 0));
      const gable = profile(
        [
          [-w / 2, 0],
          [w / 2, 0],
          [0, 0.9],
        ],
        1.6,
        mat(0x8a4a3a, 0.7),
        0.02,
      );
      gable.position.y = h;
      house.add(gable);
      for (let f = 0; f < Math.floor(h / 1.1); f++)
        for (const wx of [-0.35, 0.35])
          if (rr() > 0.25) house.add(box(0.32, 0.45, 0.05, winOn, wx, 0.8 + f * 1.05, 0.81));
      house.position.set(x, 0, 4);
      D0.add(house);
    });
    // clock tower
    const clockTower = new Group();
    clockTower.add(box(1.4, 7, 1.4, mat(0xe3d3b4, 0.8), 0, 3.5, 0));
    const spire = new Mesh(new CylinderGeometry(0, 1.05, 2, 4), mat(0x3f6f6a, 0.6));
    spire.position.y = 8;
    spire.rotation.y = Math.PI / 4;
    const face = new Mesh(new CylinderGeometry(0.45, 0.45, 0.06, 20), glowMat(0xfff0c8, 1.2));
    face.rotation.x = Math.PI / 2;
    face.position.set(0, 5.8, 0.73);
    clockTower.add(spire, face);
    clockTower.position.set(4.2, 0, 3.2);
    D0.add(clockTower);
    // the clinic: white, with a soft coral plus
    const clinic = new Group();
    clinic.add(box(4.2, 2.6, 2.4, mat(0xf7f5f0, 0.7), 0, 1.3, 0));
    clinic.add(box(4.3, 0.2, 2.5, mat(0xff6b4a, 0.6), 0, 2.7, 0));
    clinic.add(box(1.4, 1.8, 0.05, glowMat(0xffe6c4, 1.2), -0.6, 0.9, 1.22));
    clinic.add(box(2.2, 0.1, 1.2, mat(0xf7f5f0, 0.7), -0.6, 2.05, 1.8));
    const plusM = glowMat(0xff6b4a, 0.6);
    clinic.add(
      box(0.9, 0.28, 0.08, plusM, 1.3, 1.8, 1.24),
      box(0.28, 0.9, 0.08, plusM, 1.3, 1.8, 1.24),
    );
    clinic.position.set(-0.4, 0, 8.6);
    clinic.rotation.y = 0.25;
    D0.add(clinic);
    const amb = makeCar(0xf7f5f0, 'van');
    amb.body.add(box(3.4, 0.22, 2, mat(0xff6b4a, 0.6), -0.4, 1.05, 0));
    const barM = glowMat(0xff5a3c, 0);
    amb.body.add(box(0.5, 0.16, 1, barM, 0.6, 2.5, 0));
    amb.group.scale.setScalar(0.7);
    amb.group.position.set(4.4, 0, 9.4);
    amb.group.rotation.y = 0.5;
    D0.add(amb.group);
    const traveler = makeFigure(0x4a6fd6, 0xc99472);
    const helper = makeFigure(0xf7f5f0, 0x9c6b4e);
    D0.add(traveler.group, helper.group);
    const lampM = glowMat(0xffc27a, 2);
    for (const [x, z] of [
      [-5, 7],
      [2.5, 11.5],
      [-7.5, 10],
    ] as const) {
      D0.add(box(0.08, 2.2, 0.08, mat(0x2b2f3d, 0.5), x, 1.1, z));
      const head = new Mesh(new SphereGeometry(0.16, 8, 6), lampM);
      head.position.set(x, 2.25, z);
      D0.add(head);
    }
    const leaf = [0x5f9a63, 0x84b86e];
    for (let i = 0; i < 9; i++) {
      const tr = new Mesh(new DodecahedronGeometry(0.55, 0), mat(leaf[i % 2] ?? 0x5f9a63, 0.9));
      tr.position.set(-8 + rr() * 15, 0.7, 6.5 + rr() * 5);
      if (Math.abs(tr.position.x + 0.4) < 2.8 && tr.position.z > 7) continue;
      D0.add(tr);
    }
    const townLight = new PointLight(0xffc48a, 30, 22, 1.4);
    townLight.position.set(0, 5, 9);
    D0.add(townLight);

    /* ----------------------------------------------------- routes */
    const pts = (list: [number, number, number][]) =>
      new CatmullRomCurve3(
        list.map(([th, lift, off]) => at(th, ground(th) + lift, off)),
        false,
        'centripetal',
      );
    const gear = 0.55;
    const out = pts([
      [-0.2, gear, 0],
      [-0.05, gear, 0],
      [0.1, gear, 0],
      [0.2, gear + 0.6, 0],
      [0.3, gear + 2.6, 0],
      [0.42, 6, 0],
      [0.62, 8.5, 0],
      [0.85, 8.5, 0],
      [1.03, 5, 0],
      [1.13, 1.8, 0],
      [1.2, gear + 0.15, 0],
      [1.27, gear, 0],
      [1.32, gear, 0],
    ]);
    const back = pts([
      [1.33, gear, -0.0],
      [1.24, gear, 0],
      [1.13, gear + 1.2, 0.02],
      [1.0, 5, 0.08],
      [0.7, 11, 0.16],
      [0.4, 9, 0.12],
      [0.22, 3.5, 0.04],
      [0.08, gear + 0.6, 0],
      [-0.06, gear, 0],
      [-0.14, gear, 0],
    ]);
    const dots = (
      curve: CatmullRomCurve3,
      count: number,
      color: number,
      from: number,
      to: number,
    ) => {
      const m = new InstancedMesh(
        new SphereGeometry(0.16, 8, 6),
        new MeshBasicMaterial({ color }),
        count,
      );
      const mx = new Matrix4();
      for (let i = 0; i < count; i++) {
        const q = curve.getPointAt(lerp(from, to, i / (count - 1)));
        mx.makeTranslation(q.x, q.y - 0.3, q.z);
        m.setMatrixAt(i, mx);
      }
      m.count = 0;
      scene.add(m);
      return m;
    };
    const N = small ? 60 : 90;
    const trailOut = dots(out, N, 0xff6b4a, 0.2, 0.9);
    const trailBack = dots(back, N, 0xffd166, 0.08, 0.92);

    const jet = makeJet(0xf8f4ec, 0xff6b4a);
    jet.scale.setScalar(1.25);
    scene.add(jet);
    const medjet = makeJet(0xffffff, 0xff6b4a);
    medjet.scale.setScalar(0.62);
    medjet.add(box(0.1, 0.5, 0.5, mat(0xffffff, 0.5), 0, 0.95, -2.2));
    const medPlus = glowMat(0xff5a3c, 1.4);
    medjet.add(
      box(0.12, 0.55, 0.18, medPlus, 0, 0.7, -2.15),
      box(0.12, 0.18, 0.55, medPlus, 0, 0.7, -2.15),
    );
    scene.add(medjet);
    const fly = (o: Group, curve: CatmullRomCurve3, u: number) => {
      const q = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      o.position.copy(q);
      o.up.copy(q).normalize();
      o.lookAt(q.clone().add(tan));
    };

    /* ----------------------------------------------------- clouds circling the planet */
    const cloudM = mat(0xfff4ea, 1);
    const puff = new DodecahedronGeometry(1, 0);
    const ring = new Group();
    const cr = rng(31);
    for (let i = 0; i < (small ? 12 : 22); i++) {
      const g = new Group();
      for (let k = 0; k < 4; k++) {
        const pm = new Mesh(puff, cloudM);
        pm.position.set(k * 1.1 - 1.6, Math.sin(k * 2) * 0.25, (k % 2) * 0.5);
        pm.scale.setScalar(0.8 + cr() * 0.6);
        g.add(pm);
      }
      const d = new Vector3(cr() - 0.5, cr() - 0.5, cr() - 0.5).normalize();
      if (d.dot(home) > 0.8 || d.dot(dest) > 0.8) continue;
      g.position.copy(d).multiplyScalar(R + 5 + cr() * 3);
      g.lookAt(0, 0, 0);
      ring.add(g);
    }
    scene.add(ring);
    const ax = new Vector3(0.2, 1, 0.1).normalize();
    const spin = new Quaternion();

    /* ----------------------------------------------------- the camera */
    const uOut = (s: number) => {
      if (s < 0.35) return 0;
      if (s < 1) return 0.2 * Math.pow((s - 0.35) / 0.65, 2);
      if (s < 2.55) return lerp(0.2, 0.95, seg(s, 1, 2.55) * 0.5 + ((s - 1) / 1.55) * 0.5);
      return lerp(0.95, 1, seg(s, 2.55, 2.85));
    };
    const mid = out.getPointAt(uOut(2));
    const mn = mid.clone().normalize();
    const side = n.clone().multiplyScalar(-1);
    const fwd = out.getTangentAt(uOut(2));
    const camMid = mid
      .clone()
      .add(mn.clone().multiplyScalar(7))
      .add(side.clone().multiplyScalar(30))
      .add(fwd.clone().multiplyScalar(-4));
    const lookMid = mid
      .clone()
      .add(fwd.clone().multiplyScalar(6))
      .add(mn.clone().multiplyScalar(-3));
    const back4 = back.getPointAt(0.5);
    const camBack = back4
      .clone()
      .normalize()
      .multiplyScalar(R + 50)
      .add(side.clone().multiplyScalar(30));
    const path = new Journey([
      { at: 0, pos: local(H0, -14, 6.5, 15), look: local(H0, 1, 1.5, -1) },
      { at: 0.5, pos: local(H0, -10, 3.2, 11), look: local(H0, 0, 2, 1) },
      { at: 1, pos: local(H0, -7, 3, 10), look: local(H0, 1.5, 3, 0) },
      { at: 1.5, pos: local(H0, 2, 12, 26), look: local(H0, 12, 4, 0) },
      { at: 2, pos: [camMid.x, camMid.y, camMid.z], look: [lookMid.x, lookMid.y, lookMid.z] },
      { at: 2.5, pos: local(D0, -10, 10, 22), look: local(D0, -2, 1, 2) },
      { at: 3, pos: local(D0, -7, 6.5, 23), look: local(D0, -3, 2, 7) },
      { at: 3.5, pos: local(D0, 0, 12, 26), look: local(D0, -6, 2, 0) },
      {
        at: 4,
        pos: [camBack.x, camBack.y, camBack.z],
        look: [back4.x * 0.55, back4.y * 0.55, back4.z * 0.55],
      },
      { at: 4.5, pos: [-30, 60, 80], look: [6, 10, 4] },
      { at: 5, pos: [-46, 44, 96], look: [4, 6, 0] },
    ]);

    /* the camera keeps the local ground level: its up turns with the planet */
    const ups: [number, Vector3][] = [
      [0, home],
      [1.2, home],
      [2, mn],
      [2.5, dest],
      [3.5, dest],
      [4, back4.clone().normalize()],
      [4.6, home],
    ];
    const upAt = (s: number, outV: Vector3) => {
      let i = 0;
      while (i < ups.length - 2 && s > (ups[i + 1]?.[0] ?? 0)) i++;
      const [a0, v0] = ups[i] ?? [0, home];
      const [a1, v1] = ups[i + 1] ?? [5, home];
      return outV
        .copy(v0)
        .lerp(v1, seg(s, a0, a1))
        .normalize();
    };

    return ({ s, t, dt }) => {
      upAt(s, camera.up);
      path.apply(camera, s);

      /* 1: the stamp comes down on the visa page, runway lights run, the jet takes off */
      const press = bump(s, 0.45, 0.62, 0.68, 0.85);
      stamp.position.set(0.8, 0.25 + (1 - press) * 1.6, 0);
      markM.opacity = seg(s, 0.62, 0.66);
      passport.position.y = 3.4 + Math.sin(t * 1.2) * 0.08;
      edgeLights.forEach((l, i) => (l.visible = Math.sin(t * 6 - i * 0.35) > -0.2));
      beacon.intensity = Math.sin(t * 4) > 0.6 ? 26 : 0;
      fly(jet, out, uOut(s));
      trailOut.count = Math.floor(N * seg(s, 1, 2.55));

      /* 3: the ambulance waits at the clinic, the traveler is helped inside */
      const care = bump(s, 2.6, 2.9, 3.5, 3.8);
      barM.emissiveIntensity = care * (Math.sin(t * 10) > 0 ? 3 : 0.4);
      plusM.emissiveIntensity = 0.6 + care * 1.4;
      const walk = seg(s, 2.65, 3.35);
      const wx = lerp(4.2, 0.4, walk);
      const wz = lerp(11.2, 10.2, walk);
      traveler.group.position.set(wx, 0, wz);
      helper.group.position.set(wx + 0.2, 0, wz + 0.6);
      traveler.group.rotation.y = helper.group.rotation.y = Math.PI - 0.25;
      const moving = walk > 0 && walk < 1;
      traveler.walk(moving ? t * 5 : 0, moving ? 0.35 : 0);
      helper.walk(moving ? t * 5 + 0.6 : 0, moving ? 0.4 : 0);
      traveler.group.visible = helper.group.visible = s > 2.5 && walk < 0.99;

      /* 4: the air ambulance flies the way home */
      const ub = seg(s, 3.4, 4.6);
      medjet.visible = s > 3.25;
      fly(medjet, back, Math.min(0.999, ub));
      trailBack.count = Math.floor(N * seg(s, 3.55, 4.55));

      spin.setFromAxisAngle(ax, dt * 0.03);
      ring.quaternion.premultiply(spin);
    };
  });

export default init;
