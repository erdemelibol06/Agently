/**
 * BES, a time-lapse on a slice of earth floating in the night: a sapling grows into a tree while
 * the seasons turn and a ring of marks around the rim counts the years. Golden drops fall in a
 * steady rhythm (regular contributions); the camera dives to the cut side of the slice, where
 * the roots carry the drops into glowing crystals (funds); a beam from above adds a second,
 * paler drop to each one (state contribution); at the end the tree bears fruit and an older
 * person collects it in a basket.
 * Stations: 0 opening, 1 sapling, 2 contributions, 3 funds, 4 state contribution, 5 retirement,
 * 6 closing.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  type Material,
  MeshStandardMaterial,
  OctahedronGeometry,
  Points,
  PointsMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three';
import type { SceneInit } from '../core';
import {
  addLights,
  box,
  bump,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Journey,
  type Key,
  lerp,
  makeFigure,
  mat,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  rng,
  seg,
  SphereGeometry,
  Vector3,
} from '../kit';
import { cinema } from '../run';

interface Part {
  g: Group;
  birth: number;
  dur: number;
}

const R = 14;
const DEPTH = 7;
const TREE = new Vector3(-0.8, 0, -0.8);

const init: SceneInit = (env) =>
  cinema(env, { bg: 0x0c1a1d, fog: [70, 210], exposure: 1.1, fov: 42 }, (world) => {
    const { scene, camera, small } = world;
    const { hemi, key } = addLights(scene, 0x6f9fa0, 0x1a1208, 0xffd9a0, 0.85);
    const r = rng(41);

    /* ------------------------------------------------------- the sky */
    const starPos: number[] = [];
    for (let i = 0; i < (small ? 500 : 1100); i++) {
      const a = r() * Math.PI * 2;
      const b = Math.acos(lerp(-0.35, 1, r()));
      const d = 150 + r() * 30;
      starPos.push(Math.sin(b) * Math.cos(a) * d, Math.cos(b) * d, Math.sin(b) * Math.sin(a) * d);
    }
    const starG = new BufferGeometry();
    starG.setAttribute('position', new Float32BufferAttribute(starPos, 3));
    const starM = new PointsMaterial({
      color: 0xfff4d6,
      size: 0.9,
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
    });
    scene.add(new Points(starG, starM));

    /* ------------------------------------------- the slice of earth */
    const theta0 = Math.PI / 2;
    const thetaL = Math.PI * 1.5;
    const soil = new Mesh(
      new CylinderGeometry(R, R - 1.2, DEPTH, 64, 1, false, theta0, thetaL),
      mat(0x6a4630, 0.95),
    );
    soil.position.y = -DEPTH / 2 - 0.02;
    scene.add(soil);
    const grassM = new MeshStandardMaterial({
      color: 0x6f9a4a,
      roughness: 0.95,
      flatShading: true,
    });
    const grass = new Mesh(new CircleGeometry(R + 0.05, 64, theta0 - Math.PI / 2, thetaL), grassM);
    grass.rotation.x = -Math.PI / 2;
    grass.rotation.z = 0;
    // CircleGeometry measures angles from +x in its plane; after lying it down the plane's +y is -z
    grass.position.y = 0.01;
    scene.add(grass);

    // the cut faces: soil layers drawn once
    const strata = (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        const bands = ['#5d7a3a', '#6b4a30', '#5a3b26', '#4a3020', '#3d2819', '#33221a'];
        bands.forEach((b, i) => {
          g.fillStyle = b;
          g.fillRect(0, i === 0 ? 0 : 6 + (i - 1) * 24.4, 256, i === 0 ? 6 : 25);
        });
        for (let i = 0; i < 160; i++) {
          g.fillStyle = r() < 0.5 ? 'rgba(255,230,200,0.10)' : 'rgba(0,0,0,0.18)';
          g.beginPath();
          g.ellipse(r() * 256, 10 + r() * 118, 1 + r() * 4, 1 + r() * 2.5, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      return t;
    })();
    const faceShape = new Shape();
    faceShape.moveTo(0, 0);
    faceShape.lineTo(R, 0);
    faceShape.lineTo(R - 1.2, -DEPTH);
    faceShape.lineTo(0, -DEPTH);
    faceShape.closePath();
    const faceG = new ShapeGeometry(faceShape);
    const uv = faceG.getAttribute('uv');
    const fp = faceG.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, fp.getX(i) / R, 1 + fp.getY(i) / DEPTH);
    const faceM = new MeshStandardMaterial({ map: strata, roughness: 1, side: DoubleSide });
    const faceB = new Mesh(faceG, faceM); // plane z = 0, facing +z
    const faceA = new Mesh(faceG, faceM); // plane x = 0, facing +x
    faceA.rotation.y = -Math.PI / 2;
    scene.add(faceA, faceB);

    // a ring of year marks along the rim
    const tickOff = mat(0x3a4a44, 0.6);
    const tickOn = new MeshStandardMaterial({
      color: 0x000000,
      emissive: new Color(0xf2c45a),
      emissiveIntensity: 2,
    });
    const ticks: Mesh[] = [];
    const tickN = 54;
    for (let i = 0; i < tickN; i++) {
      const a = theta0 + (i / (tickN - 1)) * thetaL;
      const m = box(
        0.16,
        0.5,
        0.16,
        tickOff,
        Math.sin(a) * (R - 0.45),
        0.25,
        Math.cos(a) * (R - 0.45),
      );
      m.rotation.y = a;
      ticks.push(m);
      scene.add(m);
    }

    // stones and tufts so the meadow is not bare
    const stoneM = mat(0x8a8f86, 0.9);
    for (let i = 0; i < 26; i++) {
      const a = theta0 + r() * thetaL;
      const d = 3 + r() * (R - 4.5);
      const st = new Mesh(new IcosahedronGeometry(0.2 + r() * 0.35, 0), stoneM);
      st.position.set(Math.sin(a) * d, 0.08, Math.cos(a) * d);
      scene.add(st);
    }

    /* -------------------------------------------------------- the tree */
    const bark = mat(0x6b4a33, 0.9);
    const leafM = new MeshStandardMaterial({ color: 0x9bd66a, roughness: 0.85, flatShading: true });
    const parts: Part[] = [];
    const leaves: Part[] = [];
    const young: Part[] = [];
    const tips: Group[] = [];
    const leafG = new IcosahedronGeometry(1.15, 0);
    const grow = (parent: Group, len: number, rad: number, depth: number, birth: number) => {
      const g = new Group();
      const geo = new CylinderGeometry(rad * 0.68, rad, len, 7);
      geo.translate(0, len / 2, 0);
      g.add(new Mesh(geo, bark));
      parent.add(g);
      parts.push({ g, birth, dur: 0.2 });
      if (depth === 0) {
        const lg = new Group();
        lg.position.y = len;
        const leaf = new Mesh(leafG, leafM);
        leaf.scale.set(1.1 + r() * 0.4, 0.85 + r() * 0.3, 1.1 + r() * 0.4);
        lg.add(leaf);
        g.add(lg);
        leaves.push({ g: lg, birth: birth + 0.1, dur: 0.16 });
        tips.push(lg);
        return;
      }
      // young foliage on growing branches, replaced by the crown as it fills in
      if (depth <= 3 && birth > 0) {
        const yg = new Group();
        yg.position.y = len;
        yg.add(new Mesh(leafG, leafM));
        g.add(yg);
        young.push({ g: yg, birth: birth + 0.08, dur: 0.12 });
      }
      const n = depth >= 3 ? 3 : 2;
      const spin = r() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const c = new Group();
        c.position.y = len * (0.78 + r() * 0.2);
        c.rotation.set(0, spin + (i / n) * Math.PI * 2 + r() * 0.5, 0.45 + r() * 0.35);
        g.add(c);
        grow(c, len * (0.7 + r() * 0.08), rad * 0.62, depth - 1, birth + 0.12 + r() * 0.03);
      }
    };
    const tree = new Group();
    tree.position.copy(TREE);
    scene.add(tree);
    grow(tree, 3.4, 0.5, 4, 0);
    // the sapling's first two leaves, gone once real branches appear
    const sprout = new Group();
    for (const sgn of [1, -1]) {
      const l = new Mesh(new SphereGeometry(0.32, 8, 6), leafM);
      l.scale.set(1.4, 0.35, 0.7);
      l.position.set(sgn * 0.35, 0, 0);
      l.rotation.z = sgn * 0.5;
      sprout.add(l);
    }
    tree.add(sprout);

    // fruit for the last chapter
    const fruitM = new MeshStandardMaterial({
      color: 0xf2b23a,
      emissive: new Color(0xd98a1a),
      emissiveIntensity: 0.5,
      roughness: 0.4,
      flatShading: true,
    });
    const fruitG = new SphereGeometry(0.26, 10, 8);
    const fruits = tips
      .filter((_, i) => i % 3 === 0)
      .map((tip) => {
        const f = new Mesh(fruitG, fruitM);
        f.position.set(0, -0.7, 0.5);
        tip.add(f);
        return f;
      });

    /* ---------------------------------------- roots on the cut faces */
    const rootM = new MeshStandardMaterial({
      color: 0x8a6440,
      emissive: new Color(0xe9b949),
      emissiveIntensity: 0,
      roughness: 0.8,
      flatShading: true,
    });
    const roots: Part[] = [];
    const chains: Vector3[][] = [];
    const crystals: Mesh[] = [];
    const fundColors = [0x3fd0c0, 0xe9b949, 0xff8a6a, 0xa88bff];
    const crystalG = new OctahedronGeometry(0.38, 0);
    const up = new Vector3(0, 1, 0);
    const toWorld = (face: 0 | 1, u: number, v: number) =>
      face === 0 ? new Vector3(0.05, v, u) : new Vector3(u, v, 0.05);
    const root = (
      face: 0 | 1,
      u: number,
      v: number,
      ang: number,
      len: number,
      rad: number,
      depth: number,
      birth: number,
      chain: Vector3[],
    ) => {
      const u2 = Math.min(R - 2.2, Math.max(0.4, u + Math.cos(ang) * len));
      const v2 = Math.max(-DEPTH + 0.5, Math.min(-0.3, v + Math.sin(ang) * len));
      const a = toWorld(face, u, v);
      const b = toWorld(face, u2, v2);
      const d = b.clone().sub(a);
      const g = new Group();
      const geo = new CylinderGeometry(rad * 0.6, rad, d.length(), 6);
      geo.translate(0, d.length() / 2, 0);
      g.add(new Mesh(geo, rootM));
      g.position.copy(a);
      g.quaternion.setFromUnitVectors(up, d.normalize());
      scene.add(g);
      roots.push({ g, birth, dur: 0.2 });
      const next = [...chain, b];
      if (depth === 0) {
        chains.push(next);
        const c = new Mesh(
          crystalG,
          new MeshStandardMaterial({
            color: 0x111111,
            emissive: new Color(fundColors[crystals.length % 4] ?? 0xffffff),
            emissiveIntensity: 1.6,
            flatShading: true,
          }),
        );
        c.position.copy(b);
        c.scale.setScalar(0.001);
        scene.add(c);
        crystals.push(c);
        return;
      }
      for (const sgn of [-1, 1])
        root(
          face,
          u2,
          v2,
          ang + sgn * (0.35 + r() * 0.3),
          len * 0.72,
          rad * 0.65,
          depth - 1,
          birth + 0.1,
          next,
        );
    };
    for (const face of [0, 1] as const) {
      root(face, 0.6, -0.15, -1.25, 2.4, 0.2, 3, 0.05, [toWorld(face, 0.6, 0.2)]);
      root(face, 1.2, -0.15, -0.55, 2.6, 0.16, 2, 0.1, [toWorld(face, 1.2, 0.2)]);
    }
    const pulseM = new MeshBasicMaterial({ color: 0xffe08a, toneMapped: false });
    const pulses = chains.map(() => {
      const p = new Mesh(new SphereGeometry(0.11, 8, 6), pulseM);
      scene.add(p);
      return p;
    });

    /* -------------------------------------- drops: steady contributions */
    const dropM = new MeshBasicMaterial({ color: 0xffc94a, toneMapped: false });
    const stateM = new MeshBasicMaterial({ color: 0xfff3d2, toneMapped: false });
    const rippleM = new MeshBasicMaterial({
      color: 0xffd36a,
      transparent: true,
      opacity: 0.8,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const DROPS = 6;
    const drops = Array.from({ length: DROPS }, () => {
      const d = new Mesh(new SphereGeometry(0.17, 10, 8), dropM);
      d.scale.y = 1.5;
      const st = new Mesh(new SphereGeometry(0.12, 8, 6), stateM);
      st.scale.y = 1.5;
      const ring = new Mesh(new TorusGeometry(1, 0.035, 6, 32), rippleM.clone());
      ring.rotation.x = -Math.PI / 2;
      scene.add(d, st, ring);
      return { d, st, ring };
    });
    const beam = new Mesh(
      new ConeGeometry(4.5, 26, 32, 1, true),
      new MeshBasicMaterial({
        color: 0xfff0c4,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    beam.position.set(TREE.x, 13, TREE.z);
    scene.add(beam);
    const glow = new PointLight(0xffc46a, 0, 26, 1.4);
    glow.position.set(TREE.x + 2, 6, TREE.z + 2);
    scene.add(glow);

    /* --------------------------------------- retirement: the harvest */
    const elder = makeFigure(0x6f8f8a, 0xd8a682);
    const hair = new Mesh(new SphereGeometry(0.185, 10, 8), mat(0xe8e4dc, 0.8));
    hair.position.set(-0.03, 1.69, 0);
    hair.scale.set(1, 0.7, 1);
    elder.group.add(hair);
    scene.add(elder.group);
    const basket = new Group();
    const wicker = mat(0xb8874c, 0.9);
    basket.add(new Mesh(new CylinderGeometry(0.6, 0.45, 0.5, 12, 1, true), wicker));
    basket.add(box(0.85, 0.06, 0.85, wicker, 0, -0.22, 0));
    (basket.children[0] as Mesh).material = wicker.clone();
    ((basket.children[0] as Mesh).material as Material).side = DoubleSide;
    basket.position.set(-3.4, 0.25, 1.9);
    scene.add(basket);
    const bench = new Group();
    const wood = mat(0x8a5a36, 0.85);
    bench.add(box(2.2, 0.12, 0.6, wood, 0, 0.55, 0), box(2.2, 0.45, 0.08, wood, 0, 0.9, -0.27));
    for (const x of [-0.95, 0.95]) bench.add(box(0.1, 0.55, 0.55, wood, x, 0.27, 0));
    bench.position.set(-5.6, 0, 0.4);
    bench.rotation.y = 1.1;
    scene.add(bench);
    const falling = fruits.slice(0, 5).map((f, i) => {
      const m = new Mesh(fruitG, fruitM);
      m.userData.i = i;
      m.visible = false;
      scene.add(m);
      return { from: f, m };
    });
    const fireflies = Array.from({ length: small ? 14 : 28 }, () => {
      const m = new Mesh(new SphereGeometry(0.06, 6, 4), pulseM);
      m.userData.a = r() * Math.PI * 2;
      m.userData.d = 2 + r() * 8;
      m.userData.h = 0.8 + r() * 6;
      scene.add(m);
      return m;
    });

    /* ------------------------------------------------------ the camera */
    const wide = !matchMedia('(max-width: 759px)').matches;
    const shot = (
      at: number,
      pos: [number, number, number],
      subj: [number, number, number],
      shift = 0,
    ): Key => {
      const d = new Vector3(subj[0] - pos[0], 0, subj[2] - pos[2]).normalize();
      const k = -(wide ? shift : shift * 0.2);
      const far = wide || !shift ? 1 : 1.2;
      const p: [number, number, number] = [
        subj[0] + (pos[0] - subj[0]) * far,
        subj[1] + (pos[1] - subj[1]) * far,
        subj[2] + (pos[2] - subj[2]) * far,
      ];
      const y = subj[1] - (wide || !shift ? 0 : 1.2);
      return { at, pos: p, look: [subj[0] - d.z * k, y, subj[2] + d.x * k] };
    };
    const path = new Journey([
      shot(0, [-21, 8, 24], [3, -0.5, -1]),
      shot(0.5, [-12, 4.5, 13], [-0.8, 0.8, -0.8]),
      shot(1, [-5.6, 2, 5.6], [-0.8, 1.1, -0.8], 1.4),
      shot(1.5, [-10, 4.5, -5], [-0.8, 2.4, -0.8]),
      shot(2, [-4, 6.5, -14], [-0.8, 3.4, -0.8], -2.4),
      shot(2.5, [10, 3, -14], [1, 1, -1]),
      shot(3, [14.5, -2.6, 14.5], [4.2, -3.6, 4.2], 2.6),
      shot(3.5, [10, 8, 19], [-0.8, 4.5, -0.8]),
      shot(4, [-11, 13, 13], [-0.8, 6.8, -0.8], -2.6),
      shot(4.5, [-15, 6, 5], [-1.5, 3, -0.5]),
      shot(5, [-10.5, 3, 9.5], [-3.2, 1.8, 1.2], 2.2),
      shot(5.5, [-19, 12, 22], [0, 4, 0]),
      shot(6, [-30, 21, 38], [0, 3.5, -1]),
    ]);

    /* ------------------------------------------------------ the light */
    const skies = [0x0c1a1d, 0x10262c, 0x173740, 0x112529, 0x1c3a3d, 0x33301f, 0x2a2618].map(
      (c) => new Color(c),
    );
    const seasons = [0x9bd66a, 0x3f9a4d, 0xe0913a, 0xa9b8a0].map((c) => new Color(c));
    const grassSeason = [0x77a84c, 0x5f8f3f, 0x8f8a44, 0x8a9a86].map((c) => new Color(c));
    const sky = new Color();
    const tmpC = new Color();
    const bg = scene.background as Color;
    const cycle = (list: Color[], phase: number, out: Color) => {
      const n = list.length;
      const x = (((phase % 1) + 1) % 1) * n;
      const i = Math.floor(x);
      const a = list[i % n] ?? list[0];
      const b = list[(i + 1) % n] ?? list[0];
      if (a && b) out.copy(a).lerp(b, x - i);
      return out;
    };
    const tmp = new Vector3();

    return ({ s, t }) => {
      path.apply(camera, s);
      const i = Math.min(skies.length - 2, Math.floor(s));
      const sa = skies[i] ?? skies[0];
      const sb = skies[i + 1] ?? skies[0];
      if (sa && sb) sky.copy(sa).lerp(sb, Math.min(1, s - i));
      bg.copy(sky);
      scene.fog?.color.copy(sky);
      starM.opacity = 0.9 - seg(s, 4.2, 5.2) * 0.55;
      key.intensity = 1.1 + seg(s, 3.8, 5.2) * 0.8;
      hemi.intensity = 1 + seg(s, 1, 2.5) * 0.2;

      /* time: the tree grows, the seasons turn, the rim counts the years */
      const G = 0.06 + seg(s, 0.35, 4.6) * 0.89 + seg(s, 4.6, 5) * 0.05;
      parts.forEach((p) => p.g.scale.setScalar(Math.max(0.001, seg(G, p.birth, p.birth + p.dur))));
      const leafK = (p: Part) => seg(G, p.birth, p.birth + p.dur);
      // spring at the sapling chapter
      const years = (G - 0.06 - seg(1, 0.35, 4.6) * 0.89) * 7 + 0.1;
      const winter = s < 4.5 ? bump(((years % 1) + 1) % 1, 0.62, 0.8, 0.95, 1) : 0;
      leaves.forEach((p) => p.g.scale.setScalar(Math.max(0.001, leafK(p) * (1 - winter * 0.3))));
      sprout.position.y = 3.4 * Math.max(0.001, seg(G, 0, 0.2));
      young.forEach((p) => {
        const k = seg(G, p.birth, p.birth + p.dur) * (1 - seg(G, p.birth + 0.3, p.birth + 0.42));
        p.g.scale.setScalar(Math.max(0.001, k * 0.75 * (1 - winter * 0.3)));
      });
      sprout.scale.setScalar(Math.max(0.001, 1 - seg(G, 0.12, 0.3)) * 1.6);
      sprout.visible = G < 0.3;
      if (s < 4.5) {
        cycle(seasons, years, leafM.color);
        cycle(grassSeason, years, grassM.color);
      } else {
        const k = seg(s, 4.5, 4.9);
        cycle(seasons, years, tmpC);
        leafM.color.copy(tmpC).lerp(seasons[1] ?? tmpC, k);
        cycle(grassSeason, years, tmpC);
        grassM.color.copy(tmpC).lerp(grassSeason[1] ?? tmpC, k);
      }
      ticks.forEach((m, j) => (m.material = G * 1.02 > j / tickN && s > 0.5 ? tickOn : tickOff));

      /* steady drops into the ground, each one a ripple */
      const on = seg(s, 1.45, 1.75) * (1 - seg(s, 4.6, 4.9));
      const plus = seg(s, 3.55, 3.85) * (1 - seg(s, 4.5, 4.8));
      const T = 1.9;
      drops.forEach(({ d, st, ring }, j) => {
        const ph = (t / T + j / DROPS) % 1;
        const cyc = Math.floor(t / T + j / DROPS);
        const h = Math.sin(cyc * 12.9898 + j * 78.233) * 43758.5453;
        const rnd = h - Math.floor(h);
        const a = rnd * Math.PI * 2;
        const dist = 1.6 + rnd * 3;
        const x = TREE.x + Math.cos(a) * dist;
        const z = TREE.z + Math.sin(a) * dist;
        const f = Math.min(1, ph / 0.6);
        d.visible = on > 0.05 && ph < 0.6;
        d.position.set(x, 12 - 12 * f * f, z);
        d.scale.set(on, on * 1.5, on);
        st.visible = plus > 0.05 && ph < 0.6;
        st.position.set(x + 0.55, 12.6 - 12.6 * f * f, z + 0.2);
        st.scale.set(plus, plus * 1.5, plus);
        const w = ph < 0.6 ? 0 : (ph - 0.6) / 0.4;
        ring.visible = on > 0.05 && w > 0;
        ring.position.set(x, 0.06, z);
        ring.scale.setScalar(0.2 + w * (1.4 + plus * 0.8));
        ring.material.opacity = (1 - w) * 0.8 * on;
      });
      beam.material.opacity = plus * 0.09;
      beam.visible = plus > 0.01;

      /* funds: roots light up, pulses run down to the crystals */
      const fund = seg(s, 2.45, 2.85);
      roots.forEach((p) => {
        p.g.scale.set(1, Math.max(0.001, seg(G, p.birth, p.birth + p.dur)), 1);
      });
      rootM.emissiveIntensity = fund * 0.5 * (1 - seg(s, 4.4, 5)) + 0.05;
      crystals.forEach((c, j) => {
        c.scale.setScalar(Math.max(0.001, seg(s, 2.5 + j * 0.03, 2.8 + j * 0.03)));
        c.rotation.y = t * 0.8 + j;
        c.position.y += Math.sin(t * 2 + j) * 0.002;
      });
      pulses.forEach((p, j) => {
        const ch = chains[j];
        p.visible = fund > 0.05 && Boolean(ch);
        if (!ch || ch.length < 2) return;
        const f = ((t * 0.45 + j * 0.37) % 1) * (ch.length - 1);
        const k = Math.floor(f);
        const a = ch[k];
        const b = ch[k + 1] ?? a;
        if (a && b) p.position.copy(a).lerp(b, f - k);
        p.scale.setScalar(fund);
      });

      /* retirement: fruit ripens and falls into the basket */
      const ripe = seg(s, 4.45, 4.85);
      fruits.forEach((f) => f.scale.setScalar(Math.max(0.001, ripe)));
      fruitM.emissiveIntensity = 0.4 + ripe * 0.6;
      falling.forEach(({ from, m }, j) => {
        const k = seg(s, 4.85 + j * 0.07, 5.0 + j * 0.07);
        m.visible = k > 0 && k < 1.01 && s < 6.5;
        from.visible = k <= 0;
        if (k <= 0) return;
        from.getWorldPosition(tmp);
        const end = new Vector3(
          basket.position.x + (j % 3) * 0.2 - 0.2,
          0.45 + Math.floor(j / 3) * 0.2,
          basket.position.z + (j % 2) * 0.2 - 0.1,
        );
        m.position.set(
          lerp(tmp.x, end.x, k),
          lerp(tmp.y, end.y, k) + Math.sin(Math.PI * k) * 0.8,
          lerp(tmp.z, end.z, k),
        );
      });
      const set = Math.max(0.001, seg(s, 4.2, 4.45));
      basket.scale.setScalar(set);
      bench.scale.setScalar(set);
      const walk = seg(s, 4.35, 4.8);
      elder.group.visible = s > 4.2;
      elder.group.position.set(lerp(-11, -4.3, walk), 0, lerp(7, 2.6, walk));
      elder.group.rotation.y = walk < 1 ? 0.6 : 0.2;
      elder.walk(walk > 0 && walk < 1 ? t * 5 : 0, walk > 0 && walk < 1 ? 0.45 : 0);
      glow.intensity = Math.max(seg(s, 4.4, 5) * 55, (1 - seg(s, 0.6, 1.6)) * 30);

      fireflies.forEach((m, j) => {
        const a = (m.userData.a as number) + t * 0.15 * (j % 2 ? 1 : -1);
        const d = m.userData.d as number;
        m.position.set(
          TREE.x + Math.cos(a) * d,
          (m.userData.h as number) + Math.sin(t + j) * 0.4,
          TREE.z + Math.sin(a) * d,
        );
        m.visible = s > 4.6;
      });
    };
  });

export default init;
