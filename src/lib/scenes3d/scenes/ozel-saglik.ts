/**
 * Özel sağlık, one take over a white architect's model of Turkey in daylight: lines of blue
 * light link the cities into a network of contracted hospitals → a hospital model rises in
 * İzmir (inpatient care) → around a clinic in Ankara three orbits turn (outpatient care) →
 * in Antalya a glass figure is scanned (check-up) → the camera rises over the whole network.
 * Stations: 0 opening, 1 network, 2 inpatient, 3 outpatient, 4 check-up, 5 closing.
 */
import {
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  ExtrudeGeometry,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PlaneGeometry,
  QuadraticBezierCurve3,
  RingGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import type { Key } from '../kit';
import { box, bump, Journey, lerp, makeFigure, mat, rng, seg } from '../kit';
import { cinema } from '../run';

/* a simplified outline of Turkey, [longitude, latitude] */
const OUTLINE: [number, number][] = [
  [26.03, 40.73],
  [26.33, 41.25],
  [26.62, 41.62],
  [27.0, 42.0],
  [28.0, 41.98],
  [28.4, 41.5],
  [29.05, 41.25],
  [29.9, 41.15],
  [30.6, 41.2],
  [31.4, 41.3],
  [32.2, 41.62],
  [33.3, 41.98],
  [34.25, 41.98],
  [35.1, 42.03],
  [35.5, 41.7],
  [36.15, 41.65],
  [36.6, 41.35],
  [37.4, 41.12],
  [38.3, 40.95],
  [39.4, 41.08],
  [40.3, 40.98],
  [41.0, 41.2],
  [41.55, 41.52],
  [42.5, 41.45],
  [43.25, 41.15],
  [43.6, 40.75],
  [43.75, 40.1],
  [44.4, 39.95],
  [44.8, 39.7],
  [44.4, 39.3],
  [44.25, 38.8],
  [44.45, 38.3],
  [44.3, 37.9],
  [44.8, 37.4],
  [44.4, 37.1],
  [43.6, 37.25],
  [42.8, 37.35],
  [42.2, 37.3],
  [41.3, 37.1],
  [40.5, 37.1],
  [39.6, 36.8],
  [38.8, 36.7],
  [38.2, 36.9],
  [37.5, 36.65],
  [36.7, 36.83],
  [36.65, 36.35],
  [36.4, 36.2],
  [36.2, 35.85],
  [35.85, 35.95],
  [35.95, 36.4],
  [36.15, 36.75],
  [35.6, 36.6],
  [35.2, 36.6],
  [34.7, 36.8],
  [34.0, 36.3],
  [33.6, 36.15],
  [32.85, 36.03],
  [32.3, 36.3],
  [31.6, 36.6],
  [30.7, 36.85],
  [30.5, 36.45],
  [30.2, 36.3],
  [29.6, 36.15],
  [29.1, 36.4],
  [28.6, 36.7],
  [28.0, 36.6],
  [27.6, 36.8],
  [27.35, 37.05],
  [27.2, 37.4],
  [27.25, 37.7],
  [26.85, 37.9],
  [26.3, 38.25],
  [26.6, 38.5],
  [26.9, 38.6],
  [26.7, 38.95],
  [26.95, 39.3],
  [26.6, 39.55],
  [26.15, 39.45],
  [26.1, 39.85],
  [26.25, 40.1],
  [26.6, 40.35],
  [27.3, 40.4],
  [28.0, 40.38],
  [28.9, 40.4],
  [29.4, 40.75],
  [29.0, 40.95],
  [28.5, 41.02],
  [27.9, 40.98],
  [27.4, 40.95],
  [27.0, 40.7],
  [26.7, 40.45],
  [26.4, 40.55],
  [26.2, 40.6],
];

const K = 4;
const TOP = 1.2;
const px = (lon: number) => (lon - 35) * 0.777 * K;
const pz = (lat: number) => -(lat - 39) * K;

/** City, longitude, latitude, number of model blocks. */
const CITIES: [string, number, number, number][] = [
  ['ankara', 32.85, 39.93, 12],
  ['istanbul', 28.98, 41.02, 16],
  ['izmir', 27.14, 38.42, 10],
  ['bursa', 29.06, 40.18, 7],
  ['antalya', 30.7, 36.9, 8],
  ['konya', 32.48, 37.87, 6],
  ['eskisehir', 30.52, 39.78, 5],
  ['adana', 35.32, 37.0, 7],
  ['kayseri', 35.48, 38.72, 5],
  ['samsun', 36.33, 41.29, 5],
  ['gaziantep', 37.38, 37.06, 6],
  ['trabzon', 39.72, 41.0, 5],
  ['diyarbakir', 40.23, 37.91, 5],
  ['erzurum', 41.27, 39.9, 5],
  ['van', 43.38, 38.5, 4],
];

const init: SceneInit = (env) =>
  cinema(
    env,
    { bg: 0xe3ebf6, fog: [70, 210], exposure: 1.1 },
    ({ scene, camera, renderer, small }) => {
      if (!small) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;
      }
      const hemi = new HemisphereLight(0xffffff, 0xaab9d4, 1.25);
      const sun = new DirectionalLight(0xfff6ea, 2.3);
      sun.position.set(-30, 40, 26);
      sun.castShadow = !small;
      sun.shadow.mapSize.set(2048, 2048);
      const sc = sun.shadow.camera;
      sc.left = -42;
      sc.right = 42;
      sc.top = 30;
      sc.bottom = -30;
      sc.near = 1;
      sc.far = 120;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.04;
      scene.add(hemi, sun);

      /* ------------------------------------------------ table and map */
      const table = new Mesh(new PlaneGeometry(600, 600), mat(0xbfd3ef, 1));
      table.rotation.x = -Math.PI / 2;
      table.receiveShadow = true;
      scene.add(table);
      const grid = new GridHelper(240, 120, 0xa9bfe0, 0xb3c7e6);
      grid.position.y = 0.02;
      scene.add(grid);

      const shape = new Shape();
      OUTLINE.forEach(([lon, lat], i) =>
        i ? shape.lineTo(px(lon), -pz(lat)) : shape.moveTo(px(lon), -pz(lat)),
      );
      shape.closePath();
      const slabGeo = new ExtrudeGeometry(shape, {
        depth: TOP - 0.12,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.12,
        bevelSegments: 2,
      });
      slabGeo.rotateX(-Math.PI / 2);
      const slab = new Mesh(slabGeo, mat(0xfbfcfe, 0.85));
      slab.castShadow = slab.receiveShadow = true;
      scene.add(slab);
      // a thin blue edge line under the slab, like a model base
      const base = new Mesh(slabGeo, mat(0x9fb6da, 0.8));
      base.scale.set(1.01, 0.08, 1.01);
      scene.add(base);

      /* ------------------------------------------------ cities */
      const white = mat(0xffffff, 0.7);
      const r = rng(5);
      const pos = new Map<string, Vector3>();
      const shadowy = (m: Mesh) => {
        m.castShadow = m.receiveShadow = !small;
        return m;
      };
      for (const [name, lon, lat, n] of CITIES) {
        const c = new Vector3(px(lon), TOP, pz(lat));
        pos.set(name, c);
        for (let i = 0; i < n; i++) {
          const a = r() * Math.PI * 2;
          const d = Math.sqrt(r()) * (0.5 + n * 0.07);
          const h = 0.25 + r() * (0.4 + n * 0.08);
          const w = 0.3 + r() * 0.35;
          shadowy(
            box(
              w,
              h,
              w * (0.8 + r() * 0.6),
              white,
              c.x + Math.cos(a) * d,
              TOP + h / 2,
              c.z + Math.sin(a) * d,
            ),
          );
        }
      }
      // model trees: small pale spheres on the slab
      const treeM = mat(0xdbe9df, 0.9);
      const treeG = new SphereGeometry(0.13, 8, 6);
      for (let i = 0; i < (small ? 70 : 160); i++) {
        const lon = 27 + r() * 16;
        const lat = 37 + r() * 4;
        const x = px(lon);
        const z = pz(lat);
        // only where there is land: ask the outline
        if (!inside(x, -z)) continue;
        const tr = new Mesh(treeG, treeM);
        tr.position.set(x, TOP + 0.12, z);
        tr.castShadow = !small;
        scene.add(tr);
      }

      function inside(x: number, y: number): boolean {
        let ok = false;
        for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
          const a = OUTLINE[i];
          const b = OUTLINE[j];
          if (!a || !b) continue;
          const ax = px(a[0]);
          const ay = -pz(a[1]);
          const bx = px(b[0]);
          const by = -pz(b[1]);
          if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ok = !ok;
        }
        return ok;
      }

      /* ------------------------------------------------ the network */
      const blue = new MeshBasicMaterial({ color: 0x2563eb });
      const pale = new MeshBasicMaterial({ color: 0x7aa7ff });
      const hub = pos.get('ankara') ?? new Vector3();
      const links: [string, string][] = CITIES.slice(1).map(([n]) => ['ankara', n]);
      links.push(
        ['istanbul', 'bursa'],
        ['istanbul', 'izmir'],
        ['adana', 'gaziantep'],
        ['samsun', 'trabzon'],
        ['erzurum', 'van'],
        ['antalya', 'konya'],
        ['izmir', 'antalya'],
      );
      const arcs = links.map(([a, b], i) => {
        const p0 = pos.get(a) ?? hub;
        const p2 = pos.get(b) ?? hub;
        const mid = p0.clone().add(p2).multiplyScalar(0.5);
        mid.y = TOP + 1 + p0.distanceTo(p2) * 0.28;
        const curve = new QuadraticBezierCurve3(
          p0.clone().setY(TOP + 0.05),
          mid,
          p2.clone().setY(TOP + 0.05),
        );
        const geo = new TubeGeometry(curve, 48, i < CITIES.length - 1 ? 0.07 : 0.045, 6, false);
        const count = geo.index?.count ?? 0;
        geo.setDrawRange(0, 0);
        const mesh = new Mesh(geo, i < CITIES.length - 1 ? blue : pale);
        scene.add(mesh);
        const pulse = new Mesh(new SphereGeometry(0.2, 10, 8), blue);
        pulse.visible = false;
        scene.add(pulse);
        return { curve, geo, count, pulse, at: 0.2 + i * 0.035 };
      });
      const rings = CITIES.map(([name]) => {
        const m = new Mesh(
          new RingGeometry(0.95, 1.2, 40),
          new MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.85 }),
        );
        m.rotation.x = -Math.PI / 2;
        m.position.copy(pos.get(name) ?? hub).setY(TOP + 0.03);
        m.scale.setScalar(0.001);
        scene.add(m);
        return m;
      });

      /* ------------------------------------------------ 2. hospital model in İzmir */
      const izmir = (pos.get('izmir') ?? hub).clone().add(new Vector3(2.2, 0, -0.6));
      const hospital = new Group();
      const glassM = new MeshStandardMaterial({
        color: 0x8fb6ff,
        emissive: 0x2f6bff,
        emissiveIntensity: 0.1,
        roughness: 0.1,
        metalness: 0.4,
        flatShading: true,
      });
      hospital.add(shadowy(box(4.2, 0.9, 3, white, 0, 0.45, 0)));
      for (let f = 0; f < 5; f++) {
        hospital.add(shadowy(box(2.2, 0.62, 2, white, -0.6, 1.2 + f * 0.7, -0.2)));
        hospital.add(box(2.24, 0.16, 2.04, glassM, -0.6, 1.2 + f * 0.7, -0.2));
      }
      hospital.add(shadowy(box(1.4, 1.6, 1.6, white, 1.4, 1.7, 0.2)));
      hospital.add(box(1.44, 0.18, 1.64, glassM, 1.4, 1.5, 0.2));
      const padTop = new Mesh(new CylinderGeometry(0.8, 0.8, 0.06, 24), mat(0xe8eef8, 0.6));
      padTop.position.set(-0.6, 4.75, -0.2);
      hospital.add(padTop);
      const plusM = new MeshBasicMaterial({ color: 0x2563eb });
      hospital.add(
        box(0.7, 0.04, 0.2, plusM, -0.6, 4.8, -0.2),
        box(0.2, 0.04, 0.7, plusM, -0.6, 4.8, -0.2),
      );
      // a cut-open ward at the front: bed with a blue sheet
      hospital.add(box(0.9, 0.12, 0.45, mat(0xffffff, 0.5), 1.4, 0.98, 1.05));
      hospital.add(box(0.6, 0.08, 0.44, mat(0x3b7bff, 0.5), 1.55, 1.06, 1.05));
      hospital.position.copy(izmir);
      hospital.scale.set(1, 0.001, 1);
      scene.add(hospital);

      /* ------------------------------------------------ 3. clinic in Ankara with three orbits */
      const ank = hub.clone().add(new Vector3(-1.8, 0, 1.6));
      const clinic = new Group();
      clinic.add(shadowy(new Mesh(new CylinderGeometry(1.4, 1.5, 0.9, 28), white)));
      clinic.children[0]?.position.set(0, 0.45, 0);
      const roof = new Mesh(new CylinderGeometry(1.9, 1.9, 0.14, 32), white);
      roof.position.y = 1.45;
      clinic.add(shadowy(roof));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        clinic.add(
          shadowy(box(0.1, 0.5, 0.1, white, Math.cos(a) * 1.75, 1.15, Math.sin(a) * 1.75)),
        );
      }
      const orbits = [0, 1, 2].map((i) => {
        const o = new Group();
        const ring = new Mesh(
          new TorusGeometry(2.3 + i * 0.45, 0.03, 6, 64),
          i === 1 ? pale : blue,
        );
        ring.rotation.x = Math.PI / 2;
        o.add(ring);
        for (let k = 0; k < 3; k++) {
          const d = new Mesh(new SphereGeometry(0.16, 10, 8), blue);
          const a = (k / 3) * Math.PI * 2;
          d.position.set(Math.cos(a) * (2.3 + i * 0.45), 0, Math.sin(a) * (2.3 + i * 0.45));
          o.add(d);
        }
        o.position.y = 1 + i * 0.5;
        o.rotation.z = (i - 1) * 0.35;
        clinic.add(o);
        return o;
      });
      clinic.position.copy(ank);
      clinic.scale.setScalar(0.001);
      scene.add(clinic);

      /* ------------------------------------------------ 4. check-up in Antalya */
      const ant = (pos.get('antalya') ?? hub).clone().add(new Vector3(1.5, -TOP, 6));
      const check = new Group();
      const pedestal = new Mesh(new CylinderGeometry(1.5, 1.7, TOP + 0.4, 40), white);
      pedestal.position.y = (TOP + 0.4) / 2;
      check.add(shadowy(pedestal));
      const fig = makeFigure(0xffffff);
      const figM = new MeshStandardMaterial({
        color: 0xdbe7ff,
        transparent: true,
        opacity: 0.72,
        roughness: 0.15,
        metalness: 0.1,
        emissive: 0x2f6bff,
        emissiveIntensity: 0.08,
      });
      fig.group.traverse((o) => {
        if (o instanceof Mesh) o.material = figM;
      });
      fig.group.scale.setScalar(1.6);
      fig.group.position.y = TOP + 0.4;
      check.add(fig.group);
      const scanRing = new Mesh(
        new TorusGeometry(0.95, 0.05, 8, 48),
        new MeshBasicMaterial({ color: 0x2563eb }),
      );
      scanRing.rotation.x = Math.PI / 2;
      const scanDisc = new Mesh(
        new CylinderGeometry(0.95, 0.95, 0.02, 40),
        new MeshBasicMaterial({
          color: 0x5b8cff,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        }),
      );
      check.add(scanRing, scanDisc);
      const cards = [0, 1, 2].map((i) => {
        const c = new Group();
        const panel = box(0.9, 0.6, 0.04, new MeshBasicMaterial({ color: 0xffffff }), 0, 0, 0);
        c.add(panel);
        for (let k = 0; k < 3; k++)
          c.add(
            box(
              0.6 - k * 0.12,
              0.06,
              0.05,
              k ? pale : blue,
              -0.05 - k * 0.06,
              0.15 - k * 0.15,
              0.01,
            ),
          );
        c.position.set(
          Math.cos(i * 2.1 + 0.6) * 2.3,
          TOP + 2 + i * 0.5,
          Math.sin(i * 2.1 + 0.6) * 2.3,
        );
        check.add(c);
        return c;
      });
      check.position.copy(ant);
      check.scale.setScalar(0.001);
      scene.add(check);

      /* ------------------------------------------------ clouds drifting over the model */
      const cloudM = new MeshStandardMaterial({
        color: 0xffffff,
        roughness: 1,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      });
      const puff = new DodecahedronGeometry(1, 0);
      const clouds = Array.from({ length: small ? 5 : 9 }, (_, i) => {
        const g = new Group();
        for (let k = 0; k < 5; k++) {
          const p = new Mesh(puff, cloudM);
          p.position.set(k * 1.3 - 2.6, Math.sin(k * 1.7) * 0.3, (k % 2) * 0.6);
          p.scale.setScalar(1 + Math.sin(k * 2.3 + i) * 0.4 + (k === 2 ? 0.5 : 0));
          g.add(p);
        }
        g.position.set(-40 + i * 11, 13 + (i % 3) * 2.5, -14 + ((i * 7) % 5) * 7);
        g.scale.set(1.4, 0.8, 1);
        scene.add(g);
        return g;
      });

      const keys: Key[] = [
        { at: 0, pos: [16, 26, 46], look: [0, 0, 0] },
        { at: 0.5, pos: [8, 28, 40], look: [-1, 1, 0] },
        { at: 1, pos: [-2, 26, 30], look: [3, 1, -3] },
        { at: 1.5, pos: [-12, 13, 18], look: [-20, 2, 2] },
        { at: 2, pos: [-15.5, 5.5, 9.5], look: [-20.5, 2.5, 1.5] },
        { at: 2.5, pos: [-12, 12, 13], look: [-9, 1.5, -2] },
        { at: 3, pos: [-2, 9, 10], look: [-12.8, 1.6, -4.2] },
        { at: 3.5, pos: [-2, 10, 24], look: [-10, 2, 12] },
        { at: 4, pos: [-4.5, 5.2, 24], look: [-9.6, 3, 14] },
        { at: 4.5, pos: [6, 22, 36], look: [0, 1, 2] },
        { at: 5, pos: [-4, 46, 44], look: [3, 0, -1] },
      ];
      // tall phone screens: the caption sits under the subject, so look straight at it
      const TALL: Record<number, Key['look']> = {
        2: [-22, 2.5, 1.5],
        3: [-9, 1.8, -2.5],
        4: [-11.5, 3, 14],
      };
      const path = new Journey(keys);
      const tall = new Journey(keys.map((k) => ({ ...k, look: TALL[k.at] ?? k.look })));

      return ({ s, t, dt }) => {
        (camera.aspect < 0.8 ? tall : path).apply(camera, s);

        /* 1: the network draws itself from Ankara outwards; pulses run on finished lines */
        arcs.forEach((a, i) => {
          const g = seg(s, a.at, a.at + 0.32);
          a.geo.setDrawRange(0, Math.floor((a.count * g) / 3) * 3);
          a.pulse.visible = g > 0.99;
          if (a.pulse.visible) a.pulse.position.copy(a.curve.getPoint((t * 0.28 + i * 0.37) % 1));
        });
        rings.forEach((m, i) => {
          const a = arcs[i - 1];
          const g = i === 0 ? seg(s, 0.1, 0.3) : a ? seg(s, a.at + 0.25, a.at + 0.4) : 0;
          m.scale.setScalar(Math.max(0.001, g * (1 + Math.sin(t * 3 + i) * 0.06)));
        });

        /* 2: the hospital model rises out of the map */
        const rise = seg(s, 1.35, 1.95);
        hospital.scale.y = Math.max(0.001, rise);
        glassM.emissiveIntensity =
          0.1 + bump(s, 1.8, 2.05, 2.5, 2.8) * (0.9 + Math.sin(t * 2.5) * 0.2);

        /* 3: clinic and its three turning orbits */
        clinic.scale.setScalar(Math.max(0.001, seg(s, 2.3, 2.8)));
        orbits.forEach((o, i) => (o.rotation.y = t * (0.5 + i * 0.25) * (i % 2 ? -1 : 1)));

        /* 4: check-up scan */
        check.scale.setScalar(Math.max(0.001, seg(s, 3.3, 3.8)));
        const sy = TOP + 0.5 + (Math.sin(t * 1.6) * 0.5 + 0.5) * 2.6;
        scanRing.position.y = sy;
        scanDisc.position.y = sy;
        figM.emissiveIntensity = 0.08 + bump(s, 3.7, 3.95, 4.4, 4.7) * 0.35;
        cards.forEach((c, i) => {
          c.position.y = TOP + 2 + i * 0.5 + Math.sin(t * 1.3 + i) * 0.12;
          c.lookAt(camera.position);
        });

        /* clouds drift; the light turns a little warmer toward the end */
        clouds.forEach((c, i) => {
          c.position.x += dt * (0.4 + (i % 3) * 0.15);
          if (c.position.x > 60) c.position.x = -60;
        });
        sun.position.set(lerp(-30, 24, seg(s, 0, 5)), 40, 26);
        hemi.intensity = 1.25 - seg(s, 4.3, 5) * 0.15;
      };
    },
  );

export default init;
