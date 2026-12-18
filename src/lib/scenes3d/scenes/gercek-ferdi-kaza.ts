/**
 * Ferdi kaza, realistic daylight take ("Gerçek An"): the Ağır Çekim story in a seaside city with a
 * scanned person, real props and a photographed sky. The camera follows the person from a street
 * of apartment blocks to the beach. At every stop something nearby tips over and the moment
 * freezes while the caption is read (always still touching the ground or its ledge, never
 * floating); then it finishes, a step away from the person, who stays unhurt and on their feet:
 * a ladder slips, a parked bicycle falls into a puddle, a flowerpot drops from a balcony and a
 * gust pulls the beach umbrella out of the sand. The light warms towards evening.
 * Stations: 0 opening, 1 ladder, 2 bicycle, 3 flowerpot, 4 umbrella, 5 closing.
 */
import {
  BufferAttribute,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import { box, Journey, type Key, lerp, rng, seg, Swarm } from '../sinema/kit';
import { asphalt, loadModel, loadTexture, modelBase, realCar } from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import { blob, daySky, prop, sea, shade, sunLight, walker } from '../sinema/gunduz';
import { cinema } from '../sinema/run';

/** Pavement and promenade top; the street of blocks stands on it. */
const KERB = 0.16;
/** Sand level of the beach, half a metre below the promenade and its sea wall. */
const SAND = -0.34;

/** A flat, irregular stain on the ground (wet patch, spilt soil). */
function stain(
  w: number,
  d: number,
  rgb: string,
  alpha: number,
  seed: number,
): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(seed);
    for (let i = 0; i < 26; i++) {
      const x = 64 + (r() - 0.5) * 60;
      const y = 64 + (r() - 0.5) * 60;
      const rad = 10 + r() * 26;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, `rgba(${rgb},${alpha})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
  }
  const m = new Mesh(
    new PlaneGeometry(w, d),
    new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-ferdi-kaza');
  return cinema(env, { bg: 0xbfd3e6, fog: [140, 420], exposure: 1.0, fov: 42 }, (world) => {
    const { scene, camera, small } = world;
    camera.far = 800;
    const sky = daySky(world, `${BASE}/gok.webp`, {
      turn: 1.8,
      sunU: 0.594,
      sunV: 0.52,
      ground: 0x8a8478,
      env: 0.85,
    });
    // the light comes from the south-west, down the street, so the shadows of the blocks across
    // the street stay on the road and the fronts the story plays against are in the sun
    const sun = sunLight(world, new Vector3(-0.55, 0.75, -0.36).normalize(), !small);
    const hemi = new HemisphereLight(0xcfe2ff, 0x9c8f7a, 0.55);
    scene.add(hemi);

    /* ------------------------------------------------------------ ground */
    const road = new Mesh(new PlaneGeometry(150, 9), asphalt(BASE, 1, false));
    for (const t of ['map', 'roughnessMap', 'normalMap'] as const)
      road.material[t]?.repeat.set(30, 1.8);
    road.material.color.set(0xa9adb3);
    road.rotation.x = -Math.PI / 2;
    road.position.set(-17, 0.01, 0);
    road.receiveShadow = true;
    scene.add(road);
    // cross streets and yards behind the blocks: plain asphalt
    const yard = new Mesh(
      new PlaneGeometry(150, 200),
      new MeshStandardMaterial({ color: 0x55575a, roughness: 0.95 }),
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(-17, 0, 0);
    yard.receiveShadow = true;
    scene.add(yard);
    const paint = new MeshStandardMaterial({ color: 0xd9d5c8, roughness: 0.6 });
    for (let x = -90; x < 56; x += 6) scene.add(box(3, 0.02, 0.14, paint, x, 0.025, 0));

    // sun-bleached stones: the photo's pavers are lighter in the Aegean sun
    const sideX = pavers(BASE, 150, 4.5);
    sideX.color.setScalar(1.45);
    const kerb = worn(BASE, 150, 0.6, 0xb4b2ae);
    for (const z of [1, -1]) {
      const p = box(150, KERB, 4.5, sideX, -17, KERB / 2, z * 6.75);
      p.receiveShadow = true;
      scene.add(p, box(150, KERB + 0.02, 0.28, kerb, -17, (KERB + 0.02) / 2, z * 4.6));
    }
    // seafront promenade along the coast
    const promM = pavers(BASE, 8, 220);
    promM.color.setScalar(1.45);
    const prom = box(8, KERB, 220, promM, 62, KERB / 2, 0);
    prom.receiveShadow = true;
    scene.add(prom);
    // the sea wall: stone face down to the sand, a low parapet, and steps where the path goes down
    const stone = worn(BASE, 220, 1, 0xd6cfc0);
    const wallTop = KERB + 0.34;
    const STEPS = [2.4, 7.6];
    for (const [z0, z1] of [
      [-110, STEPS[0] ?? 0],
      [STEPS[1] ?? 0, 110],
    ] as const) {
      const len = z1 - z0;
      const mid = (z0 + z1) / 2;
      scene.add(
        box(0.4, wallTop - SAND, len, stone, 66, (wallTop + SAND) / 2, mid),
        box(0.52, 0.07, len, stone, 66, wallTop + 0.035, mid),
      );
    }
    const stepW = (STEPS[1] ?? 0) - (STEPS[0] ?? 0);
    const stepZ = ((STEPS[0] ?? 0) + (STEPS[1] ?? 0)) / 2;
    scene.add(box(0.4, KERB - SAND, stepW, stone, 66, (KERB + SAND) / 2, stepZ));
    for (let k = 1; k <= 2; k++) {
      const top = KERB - ((KERB - SAND) * k) / 3;
      scene.add(box(0.42, top - SAND, stepW, stone, 66 + 0.41 * k, (top + SAND) / 2, stepZ));
    }

    // beach: flat sand that dips under the sea; damp and darker near the water
    const sandG = new PlaneGeometry(70, 240, 70, 4);
    sandG.rotateX(-Math.PI / 2);
    const sp = sandG.getAttribute('position');
    const col = new Float32Array(sp.count * 3);
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i) + 101;
      sp.setY(i, x < 95 ? SAND : SAND - (x - 95) * 0.09);
      const wet = Math.min(1, Math.max(0, (x - 93) / 4));
      const k = 1 - wet * 0.38;
      col.set([k, k * 0.98, k * 0.95], i * 3);
    }
    sandG.computeVertexNormals();
    sandG.setAttribute('color', new BufferAttribute(col, 3));
    const sandM = new MeshStandardMaterial({ roughness: 0.95, vertexColors: true });
    // the photo is a brown sand; its grain is kept and tinted to the pale Aegean sand
    sandM.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n  diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(2.3, 2.0, 1.55);',
      );
    };
    const sandRepeat = (f: string, c: boolean) => {
      const tex = loadTexture(`${BASE}/${f}`, 1, c);
      tex.repeat.set(70 / 1.5, 240 / 1.5);
      return tex;
    };
    sandM.map = sandRepeat('kum.webp', true);
    sandM.normalMap = sandRepeat('kum-n.webp', false);
    sandM.normalScale.set(0.7, 0.7);
    const beach = new Mesh(sandG, sandM);
    beach.position.set(101, 0, 0);
    beach.receiveShadow = true;
    scene.add(beach);
    // footprints from the steps to the umbrella
    {
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 64;
      const g = c.getContext('2d');
      if (g) {
        const grad = g.createRadialGradient(16, 30, 2, 16, 30, 16);
        grad.addColorStop(0, 'rgba(120,96,64,0.55)');
        grad.addColorStop(1, 'rgba(120,96,64,0)');
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(16, 30, 12, 28, 0, 0, Math.PI * 2);
        g.fill();
      }
      const printM = new MeshBasicMaterial({
        map: new CanvasTexture(c),
        transparent: true,
        depthWrite: false,
      });
      const printG = new PlaneGeometry(0.11, 0.26);
      printG.rotateX(-Math.PI / 2);
      const way = new CatmullRomCurve3(
        [
          [67.4, 5],
          [69.5, 4],
          [74, 0.5],
          [77.8, -1.2],
        ].map(([x = 0, z = 0]) => new Vector3(x, SAND + 0.004, z)),
      );
      const n = Math.floor(way.getLength() / 0.38);
      const at = new Vector3();
      const dir = new Vector3();
      for (let i = 0; i < n; i++) {
        way.getPointAt(i / n, at);
        way.getTangentAt(i / n, dir);
        const side = i % 2 ? 0.09 : -0.09;
        const m = new Mesh(printG, printM);
        m.position.set(at.x - dir.z * side, at.y, at.z + dir.x * side);
        m.rotation.y = -Math.atan2(dir.z, dir.x) + Math.PI / 2;
        m.renderOrder = 1;
        scene.add(m);
      }
    }
    const water = sea(600, 700);
    water.mesh.position.set(396, SAND - 0.05, 0);
    scene.add(water.mesh);
    // the line of foam where the waves run up
    const foamM = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
    const foam = new Mesh(new PlaneGeometry(1.2, 240), foamM);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(96.4, SAND - 0.038, 0);
    scene.add(foam);

    /* ------------------------------------------------------------ camera */
    // Agently video: dikey tuval telefon kadrajını kullanır (sayfa genişliğine değil tuvale bakılır).
    const wide = camera.aspect >= 0.8;
    // `shift` moves the subject right (+) or left (-) of centre, away from the caption card
    const shot = (
      at: number,
      pos: [number, number, number],
      subj: [number, number, number],
      shift = 0,
      phone?: [number, number, number],
    ): Key => {
      if (!wide && phone) subj = phone;
      const d = new Vector3(subj[0] - pos[0], 0, subj[2] - pos[2]).normalize();
      const k = (wide ? shift : 0) * -1;
      // phones: the view offset already puts the aim a third down the screen, above the
      // caption; aim a little low so the subject sits in the middle of that space
      const far = wide ? 1 : 1.05;
      const p: [number, number, number] = [
        subj[0] + (pos[0] - subj[0]) * far,
        subj[1] + (pos[1] - subj[1]) * far,
        subj[2] + (pos[2] - subj[2]) * far,
      ];
      const y = subj[1] + (wide ? 0 : -0.15);
      return { at, pos: p, look: [subj[0] - d.z * k, y, subj[2] + d.x * k] };
    };
    const KEYS: Key[] = [
      shot(0, [-34, 7, -1.5], [-12, 2.2, 7]),
      shot(0.5, [-12, 2.6, 1.2], [-4, 1.6, 6.8], 1),
      shot(1, [-3.8, 2.9, -1.4], [-4.7, 0.5, 7.6], 1.7, [-3.8, 0.0, 7.8]),
      shot(1.5, [7, 1.5, 2.6], [15, 1.1, 6.4], 0, [15, 2.4, 6.4]),
      shot(2, [23.5, 1.5, 0.6], [18.8, 0.75, 6.0], -1.0),
      shot(2.5, [27, 1.6, 2.4], [34, 1.9, 6.8], 0, [34, 3.0, 6.8]),
      shot(3, [29.6, 1.7, 3.0], [34.6, 2.6, 7.5], 1.0, [34.4, 3.8, 7.6]),
      shot(3.5, [54, 1.8, 1.0], [63, 1.2, 5.4], 0, [63, 2.4, 5.4]),
      shot(4, [72.8, 1.8, -3.6], [80.4, 1.1, 1.6], -1.2),
      shot(4.5, [90, 9, -14], [79, 1, 4]),
      // the end: open sky over the sea, the horizon low, a calm field for the last line
      wide
        ? { at: 5, pos: [62, 3.2, -18], look: [112, 12, 4] }
        : { at: 5, pos: [63, 3.4, -15], look: [112, 21, 6] },
    ];
    const path = new Journey(KEYS);
    const route = KEYS.flatMap((k, n) => {
      const nx = KEYS[n + 1];
      const mid = nx
        ? [[(k.pos[0] + nx.pos[0]) / 2, (k.pos[1] + nx.pos[1]) / 2, (k.pos[2] + nx.pos[2]) / 2]]
        : [];
      return [k.pos, ...mid] as [number, number, number][];
    });

    /* ------------------------------------------------------------ blocks */
    const r = rng(31);
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    // north side (fronts at z = 9, facing the street): fixed widths so the ladder, the door
    // and the balcony land where the story needs them
    let at = -64;
    let style = 0;
    for (const nx of [4, 3, 5, 4, 3, 4, 4, 3, 4, 3, 3]) {
      const w = nx * 3;
      near.push({
        x: at + w / 2,
        z: 9 + 6,
        nx,
        nz: 4,
        floors: 4 + Math.floor(r() * 3),
        style: style++,
      });
      at += w;
    }
    // south side, across the street
    at = -64;
    while (at < 52) {
      const nx = 3 + Math.floor(r() * 3);
      const w = Math.min(nx * 3, 58 - at - 2);
      if (w < 6) break;
      near.push({
        x: at + w / 2,
        z: -9 - 6,
        nx: w / 3,
        nz: 4,
        floors: 3 + Math.floor(r() * 2),
        style: style++,
      });
      at += w;
    }
    // taller blocks behind, seen over the roofs
    for (let k = 0; k < (small ? 4 : 7); k++) {
      for (const sz of [1, -1]) {
        const x = -70 + k * 18 + r() * 6;
        far.push({
          x,
          z: sz * (40 + r() * 10),
          nx: 5,
          nz: 5,
          floors: 8 + Math.floor(r() * 5),
          style: style++,
        });
      }
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, world.renderer, near, far, sees);
    blocks.position.y = KERB;
    scene.add(blocks);
    // The kit's render is terracotta; seaside blocks are mostly cream, white and pale ochre.
    // The plaster photo is turned grey (its relief stays) and each block gets its own colour.
    const PLASTER = [0xf1ead8, 0xe8ecec, 0xf6f4ee, 0xefd9b6, 0xf0d6c8].map((c) =>
      new Color(c).multiplyScalar(1 / 0.42),
    );
    const KIT_TINTS = [
      [1.0, 0.96, 0.86],
      [0.78, 0.8, 0.84],
      [1.08, 1.06, 1.04],
      [1.0, 0.78, 0.66],
      [0.95, 0.88, 0.74],
    ];
    const greyed = new Set<Material>();
    /** Swaps the photo colour of a kit material for its grey grain times `tint`. */
    const repaint = (m: MeshStandardMaterial, base: number, gain: string) => {
      if (greyed.has(m)) return;
      greyed.add(m);
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>\n  diffuseColor.rgb = vec3(${base.toFixed(2)}) + vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * ${gain};`,
        );
      };
      m.needsUpdate = true;
    };
    // window frames, doors and shutters: painted white, some in Aegean blue
    const PAINT = [new Color(0xf4f2ec), new Color(0xf4f2ec), new Color(0x3d6f9e)];
    const paintObjects = (im: InstancedMesh) => {
      const m = im.material as MeshStandardMaterial;
      repaint(m, 0.4, 'vec3(1.5)');
      const pick = rng(im.count + 7);
      const c = new Color();
      for (let i = 0; i < im.count; i++)
        im.setColorAt(i, c.copy(PAINT[Math.floor(pick() * PAINT.length)] ?? c));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    };
    const recolour = (im: InstancedMesh) => {
      const m = im.material as MeshStandardMaterial;
      if (!m.name.includes('plaster')) return;
      if (!greyed.has(m)) {
        greyed.add(m);
        m.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n  diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * 2.1;',
          );
        };
        m.needsUpdate = true;
      }
      const c = new Color();
      for (let i = 0; i < im.count; i++) {
        im.getColorAt(i, c);
        let best = 0;
        let gap = 9;
        KIT_TINTS.forEach((t, k) => {
          const [r0 = 0, g0 = 0, b0 = 0] = t;
          const d = Math.abs(r0 - c.r) + Math.abs(g0 - c.g) + Math.abs(b0 - c.b);
          if (d < gap) {
            gap = d;
            best = k;
          }
        });
        im.setColorAt(i, PLASTER[best] ?? c);
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    };
    // daylight: plain render, clear glass that reflects the sky, rooms only faintly lit
    const rooms: MeshBasicMaterial[] = [];
    const farWalls: MeshStandardMaterial[] = [];
    void loadModel(`${BASE}/bina.glb`).then(() => {
      blocks.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        if (o instanceof InstancedMesh && o.instanceColor) recolour(o as InstancedMesh);
        else if (o instanceof InstancedMesh) {
          const m = o.material as MeshStandardMaterial;
          if (m.name.includes('objects')) paintObjects(o as InstancedMesh);
          // cornices in pale stone, the plinth band a little lighter
          else if (m.name.includes('trim_01')) repaint(m, 0.05, 'vec3(2.1, 2.02, 1.85)');
          else if (m.name.includes('trim_02')) repaint(m, 0.06, 'vec3(1.6)');
        }
        const ms = (Array.isArray(o.material) ? o.material : [o.material]) as Material[];
        for (const m of ms) {
          if (m instanceof MeshBasicMaterial && m.map) {
            m.color.multiplyScalar(0.32);
            if (!rooms.includes(m)) rooms.push(m);
          } else if (m instanceof MeshStandardMaterial) {
            if (m.emissiveMap) {
              m.emissiveIntensity = 0.15;
              if (!farWalls.includes(m)) farWalls.push(m);
            } else if (m.name.includes('plaster')) m.emissiveIntensity = 0;
            if (m.transparent && !m.depthWrite) {
              // daylight glass mirrors the sky
              m.opacity = 0.86;
              m.color.set(0xc4d2de);
              m.roughness = 0.04;
              m.metalness = 0.92;
            }
          }
        }
      });
      if (!small) shade(blocks);
    });

    /* ------------------------------------------------------------ street furniture */
    const lamps: [number, number][] = [
      [-30, 5.1],
      [-12, 5.1],
      [8, 5.1],
      [44, 5.1],
      [-21, -5.1],
      [1, -5.1],
      [22, -5.1],
      [42, -5.1],
    ];
    // none by the steps, none in front of the last view
    for (let z = -60; z <= 60; z += 15) if (Math.abs(z - 6) > 5 && z !== -15) lamps.push([64.6, z]);
    for (const [x, z] of lamps) {
      const l = prop(BASE, 'fener', { height: 4.2 }, !small);
      l.group.position.set(x, KERB, z);
      scene.add(l.group);
    }
    for (const [x, z, h, ry] of [
      [60.5, -33, 9, 0.3],
      [60.5, 22, 10, 1.4],
      [60.5, -6, 8.5, 2.2],
      [73, -27, 9.5, 0.9],
      [90, 16, 11, 2.6],
      [70, 24, 8, 4.1],
    ] as const) {
      const p = prop(BASE, 'palmiye', { height: h }, !small);
      p.group.position.set(x, x < 66 ? KERB : SAND, z);
      p.group.rotation.y = ry;
      scene.add(p.group);
    }
    const sedan = () => realCar(BASE, 'sedan');
    const hatchback = () => realCar(BASE, 'hatchback');
    for (const [make, x, z, ry] of [
      [sedan, -12, 3.6, 0],
      [hatchback, 47, 3.6, 0],
      [sedan, -22, -3.6, Math.PI],
      [hatchback, 12, -3.6, Math.PI],
    ] as const) {
      const c = make();
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
    }

    /* ------------------------------------------------------------ the person */
    const person = walker(BASE, 'insan', 1.78, !small);
    scene.add(person.group);
    const personBlob = blob(0.9, 0.9, 0.45);
    scene.add(personBlob);
    const stops = [
      new Vector3(-20.5, KERB, 8.3),
      new Vector3(-6.4, KERB, 6.5),
      new Vector3(17.2, KERB, 6.6),
      new Vector3(37.4, KERB, 6.1),
      new Vector3(78.4, SAND, -1.4),
    ];
    const via: [number, number][][] = [
      [[-10, 6.5]],
      [
        [3, 6.4],
        [10, 6.6],
      ],
      [
        [24, 6.7],
        [31, 6.4],
      ],
      [
        [48, 6.3],
        [57, 6.4],
        [63, 6.4],
        [69, 4.2],
        [74, 0.4],
      ],
    ];
    const legs = via.map((mid, i) => {
      const a = stops[i] ?? new Vector3();
      const b = stops[i + 1] ?? new Vector3();
      return new CatmullRomCurve3([a, ...mid.map(([x, z]) => new Vector3(x, KERB, z)), b]);
    });
    const legLength = legs.map((l) => l.getLength());
    // the scanned walk covers about 2.9 m per clip; each leg walks whole clips, so the person
    // always arrives in the clip's first frame, a natural standing step
    const CLIP_M = 2.9;
    const cycles = legLength.map((l) => Math.max(1, Math.round(l / CLIP_M)));
    const watch = [-0.25, -0.2, 0.15, 0.3, -0.5];

    /* ------------------------------------------------------------ 1. ladder */
    // It leans on the wall by the entrance; its top slides sideways along the wall, it falls
    // in its own plane onto one rail, then flops flat. Pivots: the lean at the foot, the fall
    // around the lower rail's foot, the flop around that rail.
    const ladder = prop(BASE, 'merdiven', { height: 2.9 }, !small);
    const ladderAt = new Vector3(-1.05, KERB, 8.25);
    const HALF = 0.33; // half the ladder's width
    const ladderLean = new Group();
    const ladderTip = new Group();
    const ladderFlop = new Group();
    ladderLean.position.set(ladderAt.x - HALF, KERB, ladderAt.z);
    ladderLean.add(ladderTip);
    ladderTip.add(ladderFlop);
    ladderFlop.add(ladder.group);
    ladder.group.position.x = HALF;
    scene.add(ladderLean);
    const ladderBlob = blob(0.9, 0.5, 0.35);
    ladderBlob.position.set(ladderAt.x, KERB + 0.005, ladderAt.z);
    scene.add(ladderBlob);
    /* ------------------------------------------------------------ 2. bicycle */
    const bike = prop(BASE, 'bisiklet', { length: 1.75 }, !small);
    const bikeAt = new Vector3(20.2, KERB, 5.25);
    bike.group.position.copy(bikeAt);
    scene.add(bike.group);
    const puddle = new Mesh(
      new PlaneGeometry(2.6, 1.5),
      new MeshStandardMaterial({
        color: 0x2c3238,
        roughness: 0.03,
        metalness: 0.5,
        transparent: true,
        opacity: 0.85,
        alphaMap: stain(1, 1, '255,255,255', 0.9, 11).material.map,
        depthWrite: false,
      }),
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(20.4, KERB + 0.006, 6.0);
    puddle.renderOrder = 1;
    scene.add(puddle);
    const splash = new Swarm(
      small ? 40 : 80,
      0.06,
      (p) => {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.4 + Math.random() * 1.4;
        p.x = bikeAt.x + (Math.random() - 0.5) * 1.4;
        p.y = KERB + 0.05;
        p.z = bikeAt.z + 0.9;
        p.vx = Math.cos(a) * sp;
        p.vy = 1 + Math.random() * 2;
        p.vz = Math.sin(a) * sp * 0.6 + 0.4;
        p.max = 0.7;
      },
      (age, out) => out.setRGB(0.78, 0.84, 0.88).multiplyScalar(1 - age * 0.6),
      false,
      -9.8,
    );
    scene.add(splash.points);

    /* ------------------------------------------------------------ 3. flowerpot */
    // a first-floor balcony: concrete slab, steel railing with a flat top rail for pots
    const bal = { x0: 32.4, x1: 35.6, z: 7.85, y: KERB + 3 };
    const conc = new MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.9 });
    const under = new MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.95 });
    const steel = new MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.45, metalness: 0.6 });
    const balcony = new Group();
    const w = bal.x1 - bal.x0;
    const cx = (bal.x0 + bal.x1) / 2;
    const deep = 9 - bal.z;
    balcony.add(
      box(w, 0.16, deep, conc, cx, bal.y - 0.08, (9 + bal.z) / 2),
      box(w - 0.04, 0.02, deep - 0.04, under, cx, bal.y - 0.17, (9 + bal.z) / 2),
      box(w, 0.04, 0.2, steel, cx, bal.y + 0.96, bal.z + 0.1),
      box(w, 0.03, 0.03, steel, cx, bal.y + 0.12, bal.z + 0.06),
    );
    for (let x = bal.x0 + 0.03; x <= bal.x1; x += 0.12)
      balcony.add(box(0.018, 0.86, 0.018, steel, x, bal.y + 0.52, bal.z + 0.06));
    for (const x of [bal.x0 + 0.03, bal.x1 - 0.03]) {
      balcony.add(box(0.04, 0.04, deep, steel, x, bal.y + 0.96, (9 + bal.z) / 2));
      for (let z = bal.z + 0.18; z < 9; z += 0.12)
        balcony.add(box(0.018, 0.86, 0.018, steel, x, bal.y + 0.52, z));
    }
    if (!small) shade(balcony);
    scene.add(balcony);
    const ledge = bal.y + 0.98;
    const potH = 0.62;
    for (const x of [cx + 0.85, cx - 0.05]) {
      const p = prop(BASE, 'saksi', { height: potH }, !small);
      p.group.position.set(x, ledge, bal.z + 0.11);
      p.group.rotation.y = x * 2.1;
      scene.add(p.group);
    }
    const pot = prop(BASE, 'saksi', { height: potH }, !small);
    const potFrom = new Vector3(cx - 0.95, ledge, bal.z + 0.11);
    const potTo = new Vector3(cx - 1.1, KERB, 6.9);
    scene.add(pot.group);
    // the broken pot on the pavement: shards of clay, spilt soil and the plant on its side
    const broken = new Group();
    broken.visible = false;
    broken.position.copy(potTo);
    scene.add(broken);
    const soil = stain(1.4, 1.1, '62,44,30', 0.85, 7);
    soil.position.y = 0.006;
    broken.add(soil);
    const clay = new MeshStandardMaterial({ color: 0xc27a52, roughness: 0.85, side: DoubleSide });
    const rs = rng(77);
    for (let i = 0; i < 11; i++) {
      const big = i < 3;
      const g = new CylinderGeometry(
        0.2,
        0.15,
        big ? 0.16 : 0.06 + rs() * 0.08,
        5,
        1,
        true,
        0,
        big ? 1.3 : 0.4 + rs() * 0.5,
      );
      const m = new Mesh(g, clay);
      const a = rs() * Math.PI * 2;
      const d = big ? 0.1 + rs() * 0.25 : 0.25 + rs() * 0.55;
      m.position.set(Math.cos(a) * d, big ? 0.06 : 0.02, Math.sin(a) * d * 0.8);
      m.rotation.set(Math.PI / 2 + (rs() - 0.5) * 0.8, rs() * Math.PI * 2, (rs() - 0.5) * 0.6);
      if (!small) m.castShadow = true;
      broken.add(m);
    }
    const plant = new Group();
    plant.position.set(-0.1, 0.02, 0.05);
    plant.rotation.set(0, 0.6, 1.35);
    broken.add(plant);
    void pot.ready.then((model) => {
      const leaves = model.clone(true);
      leaves.traverse((o) => {
        if (o instanceof Mesh && /pot/i.test(o.name)) o.visible = false;
        if (o instanceof Mesh && /pot/i.test(o.name) && o.material instanceof MeshStandardMaterial)
          clay.map = o.material.map;
      });
      clay.color.set(0xffffff);
      clay.needsUpdate = true;
      plant.add(leaves);
    });
    const crumbs = new Swarm(
      small ? 40 : 70,
      0.05,
      (p) => {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.4 + Math.random() * 1.2;
        p.x = potTo.x;
        p.y = KERB + 0.1;
        p.z = potTo.z;
        p.vx = Math.cos(a) * sp;
        p.vy = 0.8 + Math.random() * 1.6;
        p.vz = Math.sin(a) * sp;
        p.max = 0.9;
      },
      (_, out) => out.setRGB(0.3, 0.21, 0.14),
      false,
      -9.8,
    );
    scene.add(crumbs.points);

    /* ------------------------------------------------------------ 4. umbrella */
    const umbAt = new Vector3(82, SAND, 2.6);
    const umbrella = prop(BASE, 'semsiye', { height: 2.45 }, !small);
    const umbPivot = new Group();
    umbPivot.position.copy(umbAt);
    umbPivot.add(umbrella.group);
    umbrella.group.position.y = -0.25; // the pole is pushed into the sand
    scene.add(umbPivot);
    const umbBlob = blob(2.4, 2.4, 0.3);
    umbBlob.position.set(umbAt.x, SAND + 0.01, umbAt.z);
    scene.add(umbBlob);
    for (const [x, z, ry] of [
      [82.5, 1.3, 0.12],
      [82.3, 0.2, -0.06],
    ] as const) {
      const l = prop(BASE, 'sezlong', { length: 2.0 }, !small);
      l.group.position.set(x, SAND, z);
      l.group.rotation.y = Math.PI / 2 + ry;
      scene.add(l.group);
    }
    // further along the beach, umbrellas still standing
    for (const [x, z] of [
      [84, -9],
      [80, -18],
      [86, 14],
      [83, 22],
    ] as const) {
      const u = prop(BASE, 'semsiye', { height: 2.45 }, !small);
      u.group.position.set(x, SAND - 0.25, z);
      scene.add(u.group);
      const l = prop(BASE, 'sezlong', { length: 2.0 }, !small);
      l.group.position.set(x + 0.6, SAND, z + 1.3);
      l.group.rotation.y = Math.PI / 2;
      scene.add(l.group);
    }
    const gust = new Swarm(
      small ? 60 : 120,
      0.05,
      (p) => {
        p.x = umbAt.x - 3 + Math.random() * 6;
        p.y = SAND + 0.05 + Math.random() * 0.35;
        p.z = umbAt.z - 7 + Math.random() * 3;
        p.vx = (Math.random() - 0.5) * 0.6;
        p.vy = 0.1 + Math.random() * 0.3;
        p.vz = 4 + Math.random() * 3;
        p.max = 1.4;
      },
      (age, out) => out.setRGB(0.86, 0.79, 0.65).multiplyScalar(1 - age * 0.3),
      false,
    );
    scene.add(gust.points);

    /* ------------------------------------------------------------ light over the day */
    const skyNoon = new Color(1, 1, 1);
    const skyEve = new Color(1.05, 0.82, 0.66);
    const sunNoon = new Color(0xfff2dc);
    const sunEve = new Color(0xffc18a);
    const tmpC = new Color();
    const focus = new Vector3();
    const tmp = new Vector3();
    const tan = new Vector3();

    /** An accident in slow motion: tips to the frozen pose, holds, then finishes. */
    const moment = (s: number, k: number) => {
      if (s <= k - 0.36) return 0;
      if (s < k - 0.06) return seg(s, k - 0.36, k - 0.06) * 0.5;
      if (s < k + 0.1) return 0.5 + ((s - (k - 0.06)) / 0.16) * 0.04;
      if (s < k + 0.32) return 0.54 + ((s - (k + 0.1)) / 0.22) * 0.46;
      return 1;
    };
    let last = 0;

    return ({ s, t, dt }) => {
      path.apply(camera, s);
      camera.getWorldDirection(tmp);
      focus.copy(camera.position).addScaledVector(tmp, 14).setY(0);
      sun.follow(focus);

      const eve = seg(s, 3.4, 5);
      sky.tint(tmpC.copy(skyNoon).lerp(skyEve, eve));
      sun.light.color.copy(sunNoon).lerp(sunEve, eve);
      sun.light.intensity = 2.6 - eve * 0.7;
      hemi.intensity = 0.55 - eve * 0.15;
      rooms.forEach((m) => m.color.setScalar(0.5 + eve * 0.4));
      farWalls.forEach((m) => (m.emissiveIntensity = 0.1 + eve * 0.15));

      /* the person: walks the legs, stands at each stop */
      let leg = -1;
      let along = 0;
      for (let k = 0; k < 4; k++) {
        const a = k === 0 ? 0.05 : k + 0.34;
        const b = k === 0 ? 0.62 : k + 0.7;
        if (s >= a && s <= b) {
          leg = k;
          along = (s - a) / (b - a);
        }
      }
      if (leg >= 0) {
        const curve = legs[leg];
        if (curve) {
          const u = along * along * (3 - 2 * along);
          curve.getPointAt(u, tmp);
          curve.getTangentAt(u, tan);
          person.group.position.copy(tmp);
          if (tmp.x > 65.6) person.group.position.y = lerp(KERB, SAND, seg(tmp.x, 65.9, 67));
          person.group.rotation.y = -Math.atan2(tan.z, tan.x);
          person.hold(u * (cycles[leg] ?? 1) * person.duration);
        }
      } else {
        const k = s < 0.05 ? 0 : Math.min(4, Math.round(s));
        const p = stops[k] ?? stops[0];
        if (p) person.group.position.copy(p);
        // after the moment, a small step back
        const yaw = watch[k] ?? 0;
        const back = k > 0 ? seg(s, k + 0.12, k + 0.3) * 0.4 : 0;
        person.group.position.x -= Math.cos(yaw) * back;
        person.group.position.z += Math.sin(yaw) * back;
        person.group.rotation.y = yaw;
        person.hold(-(back / CLIP_M) * person.duration);
      }
      personBlob.position.copy(person.group.position).setY(person.group.position.y + 0.006);

      /* 1: the ladder slides sideways off the wall and lands on the pavement */
      // it tips while the person walks up, freezes mid-fall, and lies on the stones at the stop
      const m1 = moment(s + 0.42, 1);
      const lean = 0.25;
      const fall1 = m1 < 0.54 ? m1 / 0.54 : 1;
      const land1 = seg(m1, 0.54, 1);
      // frozen at about 30°, the foot still on the stones; then down onto a rail and flat
      const tipA = fall1 * fall1 * 0.66 + seg(land1, 0, 0.55) * (Math.PI / 2 - 0.66);
      ladderLean.rotation.x = lean * (1 - Math.min(1, tipA / 1.2));
      ladderTip.rotation.z = tipA;
      ladderFlop.rotation.y = seg(land1, 0.55, 1) * (Math.PI / 2);
      ladderLean.position.y = KERB + seg(land1, 0.55, 1) * 0.09;

      /* 2: the parked bicycle slips on the wet stones and falls into the puddle */
      const m2 = moment(s, 2);
      const f2 = m2 < 0.54 ? m2 / 0.54 : 1;
      const l2 = seg(m2, 0.54, 1);
      bike.group.rotation.set(0.08 + 0.55 * f2 * f2 + 0.68 * l2 * l2, 0, 0);
      bike.group.position.x = bikeAt.x + 0.12 * l2;
      if (s >= 2.32 && last < 2.32) splash.burst(small ? 30 : 60);

      /* 3: the pot tips over the ledge, falls and breaks on the pavement */
      const m3 = moment(s, 3);
      const tip = Math.min(1, m3 / 0.5);
      const drop = seg(m3, 0.54, 0.98);
      pot.group.visible = m3 < 0.99;
      broken.visible = m3 >= 0.99;
      if (drop <= 0) {
        // pivot on the top rail's outer edge
        const a = tip * 0.85 + (m3 - 0.5 > 0 ? (m3 - 0.5) * 6 : 0);
        const edge = bal.z;
        const dz = potFrom.z - edge;
        pot.group.position.set(potFrom.x, potFrom.y + Math.sin(a) * dz, edge + Math.cos(a) * dz);
        pot.group.rotation.set(-a, 0.4, 0);
      } else {
        const d2 = drop * drop;
        pot.group.position.set(
          lerp(potFrom.x, potTo.x, drop),
          lerp(potFrom.y, potTo.y + 0.05, d2),
          lerp(bal.z - 0.25, potTo.z, drop),
        );
        pot.group.rotation.set(-1.1 - drop * 2.4, 0.4 + drop, drop * 0.7);
      }
      if (s >= 3.32 && last < 3.32) crumbs.burst(small ? 30 : 60);

      /* 4: a gust pulls the umbrella out of the sand; it falls away from the person */
      const m4 = moment(s, 4);
      const f4 = m4 < 0.54 ? m4 / 0.54 : 1;
      const l4 = seg(m4, 0.54, 1);
      umbPivot.rotation.set(0.05 + 0.65 * f4 * f4 + 0.42 * l4, 0, -0.12 * l4);
      umbrella.group.position.y = -0.25 + 0.27 * l4;
      umbPivot.position.z = umbAt.z + 0.9 * l4;
      umbBlob.position.z = umbAt.z + 1.6 * f4 + 0.8 * l4;
      gust.rate = (s > 3.6 && s < 4.35 ? 1 : 0) * (small ? 50 : 110);

      water.update(t);
      foamM.opacity = 0.35 + 0.2 * Math.sin(t * 0.9);
      foam.position.x = 96.4 + Math.sin(t * 0.9) * 0.35;

      splash.update(dt);
      crumbs.update(dt);
      gust.update(dt);
      last = s;
    };
  });
};

export default init;
