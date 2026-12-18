/**
 * BES, realistic daylight take ("Gerçek Bahçe"): the Zaman Bahçesi story in the garden of a modern
 * suburban house. A sapling planted in spring grows into a real tree while the seasons turn under
 * photographed skies: blossom, full summer leaf with a sprinkler watering at a steady rhythm,
 * golden leaves that fall at random angles, light snow, and at last a summer evening on a bench
 * in the tree's shade. The camera keeps one continuous walk around the tree.
 * Stations: 0 opening, 1 spring sapling, 2 summer, 3 autumn, 4 winter, 5 retirement, 6 closing.
 */
import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type PointsMaterial,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import { bump, Journey, type Key, lerp, rng, seg, Swarm } from '../sinema/kit';
import { loadModel, loadTexture, modelBase } from '../sinema/real';
import { blob, prop, shade, sunLight, walker } from '../sinema/gunduz';
import { slab, surface } from '../sinema/klinik';
import { cardIds, foliage, type FoliageUniforms, skies, snowy } from '../sinema/mevsim';
import { cinema } from '../sinema/run';

/** The house: corner of the plot, its front turned to the garden (towards the tree). */
const HOUSE = new Vector3(-14, 0, -12);
const HOUSE_YAW = Math.PI / 4;
/** The bench under the grown tree. */
const BENCH = new Vector3(2.3, 0, 2.1);
/** Garden fence. */
const FENCE = { x0: -30, x1: 20, z0: -30, z1: 20 };

/** Sun direction of the photos: Poly Haven puts the sun at u ≈ 0.6; turn it to come from +x. */
const TURN = Math.atan2(Math.sin(0.6 * Math.PI * 2), -Math.cos(0.6 * Math.PI * 2)) - 0.35;

/** Height of the tree model (m) at scale 1. */
const TREE_H = 5.8;
/** Tree scale at each station: sapling, sapling, young, half-grown, grown, mature, mature. */
const GROWTH = [0.3, 0.32, 0.55, 0.78, 1.0, 1.3, 1.32];

/** Light at each station (0 opening … 6 closing). */
const SKY = [0, 0, 1, 2, 3, 4, 4];
const SUN_I = [2.5, 2.5, 2.9, 2.6, 0.8, 2.1, 1.9];
const SUN_C = [0xfff1dc, 0xfff1dc, 0xfff6e8, 0xffd9a8, 0xe6ecf4, 0xffdcb0, 0xffd6a8];
const HEMI = [0.8, 0.8, 0.8, 0.75, 1.15, 1.2, 1.35];
const ENV = [0.8, 0.8, 0.85, 0.85, 1.15, 1.15, 1.3];
const FOG = [0xcfdbe6, 0xcfdbe6, 0xd3e0ec, 0xdcd3c2, 0xd6dadf, 0xe6cfb4, 0xe6c8a6];
/** Lawn colour (grain × tint) at each station. */
const LAWN = [0x5f8a34, 0x5f8a34, 0x4f7a2c, 0x86883e, 0x6f735c, 0x4f8c2a, 0x47962a];

/** A flat, soft-edged stain on the ground (fresh soil around the sapling). */
function stain(w: number, d: number, rgb: string, alpha: number, seed: number): Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(seed);
    for (let i = 0; i < 30; i++) {
      const x = 64 + (r() - 0.5) * 40;
      const y = 64 + (r() - 0.5) * 40;
      const rad = 16 + r() * 22;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, `rgba(${rgb},${alpha})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const m = new Mesh(
    new PlaneGeometry(w, d),
    new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

/** One fallen maple leaf, white (tinted per instance): five pointed lobes, veins and a stem. */
function leafTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.translate(64, 70);
    g.fillStyle = '#ffffff';
    g.beginPath();
    // lobes at -90° (tip), ±45° and ±110°, each a pointed bulge
    const lobes: [number, number][] = [
      [-90, 52],
      [-38, 44],
      [-142, 44],
      [15, 30],
      [165, 30],
    ];
    const pt = (deg: number, r: number) => {
      const a = (deg * Math.PI) / 180;
      return [Math.cos(a) * r, Math.sin(a) * r] as const;
    };
    const order = [3, 1, 0, 2, 4];
    const [sx, sy] = pt(60, 10);
    g.moveTo(sx, sy);
    for (const k of order) {
      const [deg, len] = lobes[k] ?? [0, 0];
      const [ax, ay] = pt(deg - 22, len * 0.55);
      const [tx, ty] = pt(deg, len);
      const [bx, by] = pt(deg + 22, len * 0.55);
      g.quadraticCurveTo(ax * 1.1, ay * 1.1, tx, ty);
      g.quadraticCurveTo(bx * 1.1, by * 1.1, ...pt(deg + 30, len * 0.38));
    }
    g.lineTo(...pt(120, 10));
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(120,90,60,0.55)';
    g.lineWidth = 2;
    for (const [deg, len] of lobes) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(...pt(deg, len * 0.8));
      g.stroke();
    }
    g.strokeStyle = 'rgba(110,80,50,0.9)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(4, 40);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Mixes station values (numbers) for a station position. */
function at(list: number[], s: number): number {
  const i = Math.min(list.length - 2, Math.max(0, Math.floor(s)));
  const f = seg(s - i, 0.35, 0.75);
  return lerp(list[i] ?? 0, list[i + 1] ?? 0, f);
}

/** The same for colours. */
function colourAt(list: number[], s: number, out: Color, a = new Color(), b = new Color()): Color {
  const i = Math.min(list.length - 2, Math.max(0, Math.floor(s)));
  const f = seg(s - i, 0.35, 0.75);
  return out.copy(a.set(list[i] ?? 0)).lerp(b.set(list[i + 1] ?? 0), f);
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-bes');
  return cinema(env, { bg: 0xcfdbe6, fog: [70, 320], exposure: 1.0, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    camera.far = 800;

    /* ------------------------------------------------------------ sky and sun */
    const sky = skies(
      world,
      [
        { url: `${BASE}/gok-ilkbahar.webp`, sunU: 0.6, sunV: 0.42 },
        { url: `${BASE}/gok-yaz.webp`, sunU: 0.6, sunV: 0.55 },
        { url: `${BASE}/gok-sonbahar.webp`, sunU: 0.6, sunV: 0.21 },
        { url: `${BASE}/gok-kis.webp`, sunU: 0.62, sunV: 0.19 },
        { url: `${BASE}/gok-aksam.webp`, sunU: 0.613, sunV: 0.11 },
      ],
      TURN,
    );
    const sunDir = new Vector3(1, 1, 0).normalize();
    const sun = sunLight(world, sunDir, !small);
    const hemi = new HemisphereLight(0xd8e6ff, 0x6f6a4e, 0.45);
    scene.add(hemi);
    // evening fill from behind the camera: the man on the bench and the sunlit houses read
    const fill = new DirectionalLight(0xffe4c8, 0);
    scene.add(fill, fill.target);
    const snowU = { snow: { value: 0 } };
    /** Ground point the camera looks at (sun shadows and snow follow it). */
    const focus = new Vector3();

    /* ------------------------------------------------------------ lawn */
    const lawnTint = new Color(LAWN[0]);
    const lawnM = new MeshStandardMaterial({
      map: loadTexture(`${BASE}/cim.webp`, 700 / 2.4),
      normalMap: loadTexture(`${BASE}/cim-n.webp`, 700 / 2.4, false),
      roughness: 0.95,
    });
    const snowTex = loadTexture(`${BASE}/kar.webp`, 1);
    lawnM.customProgramCacheKey = () => 'lawn';
    lawnM.onBeforeCompile = (sh) => {
      sh.uniforms.uTint = { value: lawnTint };
      sh.uniforms.uSnow = snowU.snow;
      sh.uniforms.uSnowMap = { value: snowTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWxz;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvWxz = (modelMatrix * vec4(transformed, 1.0)).xz;',
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vWxz;
uniform vec3 uTint;
uniform float uSnow;
uniform sampler2D uSnowMap;
float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ln(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lh(i), lh(i + vec2(1.0, 0.0)), f.x), mix(lh(i + vec2(0.0, 1.0)), lh(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
{
  float g = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  float n = ln(vWxz * 0.11) * 0.6 + ln(vWxz * 0.43) * 0.4;
  diffuseColor.rgb = g * uTint * 7.0 * mix(0.8, 1.15, n);
  float fine = ln(vWxz * 1.9) * 0.5 + ln(vWxz * 7.0) * 0.5;
  float cover = smoothstep(0.0, 1.0, uSnow * 2.4 - fine * 0.5);
  // fresh snow: soft white with a little of the photo's grain, gentle drifts and rare glints
  vec3 sw = mix(vec3(0.93, 0.95, 0.99), texture2D(uSnowMap, vWxz * 0.35).rgb, 0.3);
  float drift = ln(vWxz * 0.35) * 0.6 + ln(vWxz * 1.3) * 0.4;
  sw *= mix(0.94, 1.05, drift);
  sw += step(0.996, lh(floor(vWxz * 40.0))) * 0.25;
  diffuseColor.rgb = mix(diffuseColor.rgb, sw, clamp(cover, 0.0, 1.0));
}`,
        );
    };
    // 700 m: its edge lies beyond the end of the fog, so the ground never visibly ends
    const lawn = new Mesh(new PlaneGeometry(700, 700), lawnM);
    lawn.rotation.x = -Math.PI / 2;
    lawn.receiveShadow = true;
    scene.add(lawn);

    /* ------------------------------------------------------------ the house and its yard */
    // the yard is laid out in the house's own frame: x along the front, z out into the garden
    const yard = new Group();
    yard.position.copy(HOUSE);
    yard.rotation.y = HOUSE_YAW;
    scene.add(yard);
    const plasterTex = loadTexture(`${BASE}/siva.webp`, 1);
    const fixed = new Set<Material>();
    const dress = (root: Object3D) => {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = o.material as MeshStandardMaterial;
        if (fixed.has(m)) return;
        fixed.add(m);
        if (m.transparent) {
          // glass: dark, glossy, mirrors the sky
          m.color.set(0x3d4a56);
          m.opacity = 0.9;
          m.roughness = 0.05;
          m.metalness = 0.85;
        } else {
          m.roughness = Math.max(m.roughness, 0.75);
          const c = m.color;
          const light = c.r + c.g + c.b > 2.1;
          snowy(m, snowU, 0.35, light ? plasterTex : undefined);
        }
      });
    };
    const house = prop(BASE, 'ev', { height: 8.7 }, !small);
    void house.ready.then((model) => {
      dress(model);
    });
    // the model is centred by prop(); move it back so its front steps sit where the yard expects
    house.group.position.set(0.75, 0, -3.5);
    yard.add(house.group);
    // terrace in front of the steps, and stepping stones out to the tree
    const stoneM = surface(BASE, { map: 'yol', normal: 'yol-n', tile: 1.6, roughness: 0.9 });
    snowy(stoneM, snowU, 0.4);
    /** The paving photo is warm beige; lay it as light grey concrete stone. */
    const grey = (m: MeshStandardMaterial, key: string) => {
      const before = m.onBeforeCompile.bind(m);
      m.customProgramCacheKey = () => key;
      m.onBeforeCompile = (sh, r) => {
        before(sh, r);
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n  diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(1.18, 1.2, 1.24);',
        );
      };
    };
    grey(stoneM, 'stone-grey');
    const terrace = slab(10, 0.08, 3.8, stoneM, 1, 0.0, 8.5);
    terrace.receiveShadow = true;
    yard.add(terrace);
    const r = rng(23);
    // stepping stones: light grey stone laid flush with the lawn, one paver each
    const stepM = surface(BASE, { map: 'yol', normal: 'yol-n', tile: 4, roughness: 0.92 });
    snowy(stepM, snowU, 0.4);
    grey(stepM, 'step-grey');
    for (let z = 11; z < 16.6; z += 0.82) {
      const st = slab(0.6 + r() * 0.06, 0.04, 0.46, stepM, 1.2 + (z - 11) * 0.03, -0.012, z);
      st.rotation.y = (r() - 0.5) * 0.12;
      st.receiveShadow = true;
      yard.add(st);
    }

    /* ------------------------------------------------------------ fence */
    const wood = surface(BASE, { map: 'tahta', normal: 'tahta-n', tile: 1.4, roughness: 0.85 });
    snowy(wood, snowU, 0.2);
    const fence = new Group();
    const side = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const g = new Group();
      g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      for (let y = 0.12; y < 1.62; y += 0.15) g.add(slab(len, 0.12, 0.025, wood, 0, y + 0.06, 0));
      for (let x = -len / 2; x <= len / 2 + 0.01; x += 2.4)
        g.add(slab(0.09, 1.72, 0.09, wood, x, 0.86, -0.05));
      fence.add(g);
    };
    side(FENCE.x0, FENCE.z1, FENCE.x1, FENCE.z1);
    side(FENCE.x1, FENCE.z0, FENCE.x1, FENCE.z1);
    side(FENCE.x0, FENCE.z0, FENCE.x1, FENCE.z0);
    side(FENCE.x0, FENCE.z0, FENCE.x0, FENCE.z1);
    if (!small) shade(fence);
    scene.add(fence);

    /* ------------------------------------------------------------ the neighbourhood */
    const neighbours: [number, number, number][] = [
      [36, -4, -Math.PI / 2],
      [-4, 37, Math.PI],
      [38, 34, -Math.PI * 0.75],
      [-38, 30, Math.PI * 0.6],
      [60, 18, -Math.PI / 2],
      [16, 62, Math.PI],
    ];
    for (const [x, z, ry] of small ? neighbours.slice(0, 4) : neighbours) {
      const n = prop(BASE, 'ev', { height: 8.7 }, false);
      void n.ready.then(dress);
      n.group.position.set(x, 0, z);
      n.group.rotation.y = ry;
      scene.add(n.group);
    }

    /* ------------------------------------------------------------ trees */
    let leaves: FoliageUniforms | null = null;
    const leafMeshes: Mesh[] = [];
    const treeFile = loadModel(`${BASE}/agac.glb`).then((gltf) => {
      gltf.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = o.material as MeshStandardMaterial;
        if (m.alphaTest > 0 || m.transparent) {
          cardIds((o as Mesh).geometry);
          m.side = DoubleSide;
          leaves = foliage(m);
          leafMeshes.push(o as Mesh);
        } else snowy(m, snowU, 0.25);
      });
      return gltf.scene;
    });
    /** A tree of the same model, `h` metres tall. */
    const tree = (x: number, z: number, h: number, ry: number) => {
      const g = new Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      g.scale.setScalar(h / TREE_H);
      void treeFile.then((root) => {
        const t = root.clone(true);
        if (!small) shade(t);
        t.traverse((o) => {
          if (o instanceof Mesh && leafMeshes.some((l) => l.geometry === o.geometry))
            leafMeshes.push(o as Mesh);
        });
        g.add(t);
      });
      scene.add(g);
      return g;
    };
    const hero = tree(0, 0, TREE_H * (GROWTH[0] ?? 0.3), 0.4);
    // trees in the neighbours' gardens and along the street
    const others: [number, number, number][] = [
      [27, -16, 7.5],
      [26, 9, 8.5],
      [-12, 27, 7],
      [10, 28, 9],
      [-36, -6, 8],
      [44, 40, 9.5],
      [-26, 46, 8.5],
      [30, 52, 9],
    ];
    for (const [x, z, h] of small ? others.slice(0, 5) : others) tree(x, z, h, x * 0.7);

    // sapling: a stake, two ties and fresh soil around the trunk
    const stake = new Group();
    const stakeM = new MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.85 });
    const pole = new Mesh(new CylinderGeometry(0.022, 0.026, 1.7, 8), stakeM);
    pole.position.set(0.12, 0.8, 0.05);
    stake.add(pole);
    for (const y of [0.75, 1.3]) {
      const tie = new Mesh(new TorusGeometry(0.06, 0.008, 6, 16), stakeM);
      tie.rotation.x = Math.PI / 2;
      tie.position.set(0.06, y, 0.02);
      stake.add(tie);
    }
    scene.add(stake);
    const soil = stain(1.5, 1.5, '58,40,26', 0.9, 4);
    soil.position.y = 0.012;
    scene.add(soil);
    const trunkBlob = blob(1.4, 1.4, 0.35);
    trunkBlob.position.y = 0.01;
    scene.add(trunkBlob);

    /* ------------------------------------------------------------ grass tufts */
    const tuftTint = new Color(0x6a8f3a);
    const tufts: InstancedMesh[] = [];
    void loadModel(`${BASE}/ot.glb`).then((gltf) => {
      const meshes: Mesh[] = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (o instanceof Mesh) meshes.push(o as Mesh);
      });
      const first = meshes[0];
      if (!first) return;
      const m = (first.material as MeshStandardMaterial).clone();
      m.side = DoubleSide;
      m.customProgramCacheKey = () => 'tuft';
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTint = { value: tuftTint };
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uTint;')
          .replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n  diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * uTint * 6.5;',
          );
      };
      const total = small ? 900 : 2600;
      const rt = rng(91);
      const yardInv = new Matrix4().copy(yard.matrixWorld).invert();
      yard.updateMatrixWorld(true);
      yardInv.copy(yard.matrixWorld).invert();
      const local = new Vector3();
      const mat = new Matrix4();
      const q = new Quaternion();
      const up = new Vector3(0, 1, 0);
      meshes.forEach((src, k) => {
        const n = Math.floor(total / meshes.length);
        const im = new InstancedMesh(src.geometry, m, n);
        let placed = 0;
        let guard = 0;
        while (placed < n && guard++ < n * 6) {
          const a = rt() * Math.PI * 2;
          const d = Math.sqrt(rt()) * (rt() < 0.6 ? 10 : 24);
          const x = Math.cos(a) * d;
          const z = Math.sin(a) * d;
          if (Math.hypot(x, z) < 0.7) continue;
          if (Math.hypot(x - BENCH.x, z - BENCH.z) < 1.1) continue;
          local.set(x, 0, z).applyMatrix4(yardInv);
          // house, terrace and stepping stones
          if (local.z < 10.6 && Math.abs(local.x - 1) < 7.5) continue;
          if (Math.abs(local.x - 1.3) < 0.55 && local.z < 16.8) continue;
          const sc = (0.9 + rt() * 0.9) * (k === 1 ? 1.2 : 1);
          q.setFromAxisAngle(up, rt() * Math.PI * 2);
          mat.compose(
            new Vector3(x, 0, z),
            q,
            new Vector3(sc, sc, sc).multiply(src.getWorldScale(new Vector3())),
          );
          im.setMatrixAt(placed++, mat);
        }
        im.count = placed;
        im.instanceMatrix.needsUpdate = true;
        im.receiveShadow = true;
        tufts.push(im);
        scene.add(im);
      });
    });

    /* ------------------------------------------------------------ fallen leaves (autumn) */
    const leafCard = new PlaneGeometry(0.2, 0.2);
    leafCard.rotateX(-Math.PI / 2);
    const fallenM = new MeshStandardMaterial({
      map: leafTexture(),
      alphaTest: 0.4,
      side: DoubleSide,
      roughness: 0.75,
    });
    const PALETTE = [0xf0b030, 0xe58a24, 0xd0601c, 0xb04a1a, 0xe8c44c, 0x9a6024, 0xc89a3a].map(
      (c) => new Color(c),
    );
    const GROUND = small ? 900 : 2400;
    const ground = new InstancedMesh(leafCard, fallenM, GROUND);
    {
      const rg = rng(57);
      const m = new Matrix4();
      const q = new Quaternion();
      const e = new Object3D();
      for (let i = 0; i < GROUND; i++) {
        const a = rg() * Math.PI * 2;
        const d = Math.pow(rg(), 0.6) * 7.5;
        e.position.set(Math.cos(a) * d, 0.012 + rg() * 0.02, Math.sin(a) * d);
        e.rotation.set((rg() - 0.5) * 0.5, rg() * Math.PI * 2, (rg() - 0.5) * 0.5);
        e.scale.setScalar(0.8 + rg() * 0.6);
        e.updateMatrix();
        m.copy(e.matrix);
        q.identity();
        ground.setMatrixAt(i, m);
        ground.setColorAt(i, PALETTE[i % PALETTE.length] ?? new Color());
      }
    }
    // bounds are measured over the visible count, which starts at 0: never cull
    ground.frustumCulled = false;
    ground.count = 0;
    scene.add(ground);

    // leaves on their way down: random tumbling, each lands at its own angle
    const FALL = small ? 90 : 220;
    const falling = new InstancedMesh(leafCard, fallenM, FALL);
    const drops = Array.from({ length: FALL }, (_, i) => ({
      phase: Math.random(),
      speed: 0.12 + Math.random() * 0.08,
      a: Math.random() * Math.PI * 2,
      d: 0.4 + Math.random() * 2.2,
      spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      rate: 2 + Math.random() * 4,
      drift: (Math.random() - 0.5) * 1.6,
      c: PALETTE[i % PALETTE.length] ?? new Color(),
    }));
    drops.forEach((p, i) => falling.setColorAt(i, p.c));
    falling.frustumCulled = false;
    falling.count = 0;
    scene.add(falling);

    /* ------------------------------------------------------------ snow */
    const flakes = new Swarm(
      small ? 350 : 900,
      0.1,
      (p) => {
        p.x = focus.x + (Math.random() - 0.5) * 26;
        p.y = 0.5 + Math.random() * 11;
        p.z = focus.z + (Math.random() - 0.5) * 26;
        p.vx = 0.3 + (Math.random() - 0.5) * 0.4;
        p.vy = -0.9 - Math.random() * 0.5;
        p.vz = (Math.random() - 0.5) * 0.4;
        p.max = 14;
      },
      (_, out) => out.setRGB(0.97, 0.98, 1),
      false,
    );
    (flakes.points.material as PointsMaterial).opacity = 0.85;
    scene.add(flakes.points);

    /* ------------------------------------------------------------ the sprinkler (summer) */
    const sprinkler = prop(BASE, 'fiskiye', { length: 0.5 }, !small);
    sprinkler.group.position.set(-1.8, 0, -0.6);
    sprinkler.group.rotation.y = 0.8;
    scene.add(sprinkler.group);
    // its garden hose, lying loose on the lawn back to the terrace tap
    const hose = new Mesh(
      new TubeGeometry(
        new CatmullRomCurve3(
          [
            [-1.95, -0.66],
            [-2.7, -0.2],
            [-4.1, -1.3],
            [-5.6, -1.7],
            [-6.9, -2.5],
            [-7.9, -3.1],
          ].map(([x, z]) => new Vector3(x, 0.018, z)),
        ),
        80,
        0.014,
        6,
      ),
      new MeshStandardMaterial({ color: 0x2f6d3a, roughness: 0.45 }),
    );
    hose.receiveShadow = true;
    scene.add(hose);
    const SPR = new Vector3(-1.8, 0.22, -0.6);
    // an oscillating sprinkler: a row of jets along its tube throws a fan of water that swings
    // slowly from side to side, steady as a clock
    const across = new Vector3(0.85, 0, 0.53);
    const tube = new Vector3(-0.53, 0, 0.85);
    const spray = new Swarm(
      small ? 320 : 800,
      0.065,
      (p) => {
        const swing = Math.sin(performance.now() * 0.0011) * 0.85;
        const phi = swing + (Math.random() - 0.5) * 0.08;
        const along = (Math.random() - 0.5) * 0.36;
        const sp = 4.6 + Math.random() * 0.5;
        p.x = SPR.x + tube.x * along;
        p.y = SPR.y;
        p.z = SPR.z + tube.z * along;
        const h = Math.sin(phi) * sp;
        p.vx = across.x * h + tube.x * along * 1.5;
        p.vy = Math.cos(phi) * sp;
        p.vz = across.z * h + tube.z * along * 1.5;
        p.max = 1.05;
      },
      (age, out) => out.setRGB(1, 1, 1).multiplyScalar(1 - age * 0.25),
      false,
      -9.8,
    );
    (spray.points.material as PointsMaterial).opacity = 0.95;
    scene.add(spray.points);
    const wet = stain(3.2, 3.2, '30,42,20', 0.35, 9);
    wet.position.set(-0.6, 0.011, -0.4);
    scene.add(wet);

    /* ------------------------------------------------------------ bench and people */
    const bench = prop(BASE, 'bank', { length: 1.6 }, !small);
    bench.group.position.copy(BENCH);
    // its back to the house, the seat facing the garden
    bench.group.rotation.y = Math.PI * 1.73;
    scene.add(bench.group);
    void bench.ready.then((m) => {
      dress(m);
    });
    const benchBlob = blob(2.0, 1.0, 0.45);
    benchBlob.position.set(BENCH.x, 0.012, BENCH.z);
    benchBlob.rotation.z = Math.PI / 4;
    scene.add(benchBlob);
    const sitter = prop(BASE, 'oturan', { height: 1.3 }, !small);
    // on the front of the seat, in front of the backrest, facing the garden
    sitter.group.position.set(BENCH.x + 0.3, 0, BENCH.z + 0.33);
    sitter.group.rotation.y = Math.PI * 1.25;
    scene.add(sitter.group);

    const man = walker(BASE, 'insan', 1.8, !small);
    scene.add(man.group);
    const manBlob = blob(0.9, 0.9, 0.45);
    scene.add(manBlob);
    const woman = walker(BASE, 'kadin', 1.66, !small);
    woman.group.position.set(-0.9, 0, 0.7);
    woman.group.rotation.y = -0.4;
    scene.add(woman.group);
    const womanBlob = blob(0.8, 0.8, 0.45);
    womanBlob.position.set(-0.9, 0.012, 0.7);
    scene.add(womanBlob);
    // the man walks from the terrace over the stepping stones to the sapling
    yard.updateMatrixWorld(true);
    const walkFrom = new Vector3(1.3, 0, 9.6).applyMatrix4(yard.matrixWorld);
    const walkTo = new Vector3(0.75, 0, -0.95);

    /* ------------------------------------------------------------ camera */
    // wide screens: `shift` moves the subject right (+) or left (-) of centre, away from the
    // caption card; tall screens: the same walk from a little farther and higher, the subject
    // centred above the caption
    type P3 = [number, number, number];
    const shots: [number, P3, P3, number][] = [
      [0, [11, 3.0, 12.5], [-1.6, 1.5, -1.6], 2.3],
      [0.5, [8.5, 2.8, 9.5], [-0.8, 1.3, -0.8], 1.4],
      [1, [3.3, 1.6, 4.1], [-0.1, 1.0, 0], 0.95],
      [1.5, [-1.2, 2.2, 7.5], [0, 1.5, 0], 0.8],
      [2, [-3.6, 1.75, 5.8], [-0.6, 1.3, 0.2], -0.6],
      [2.5, [1.5, 3.0, 9.5], [0, 2.2, 0], 0.8],
      [3, [6.2, 2.0, 6.4], [0, 2.4, 0], 1.3],
      [3.5, [7, 2.8, 8.5], [0, 2.8, 0], 1],
      [4, [2.6, 2.2, 9.4], [-2.4, 2.8, -2.6], -1.2],
      [4.5, [7.5, 2.2, 8.4], [1.4, 1.8, 1.4], 0.8],
      [5, [6.3, 1.55, 6.5], [1.7, 1.25, 1.5], 1.0],
      [5.5, [3, 3, 12], [0, 3.6, 0], 0.5],
      [6, [-9.5, 2.1, -2.5], [6, 4.6, 3], 0],
    ];
    // tall screens: distance and height of the middle of what is framed, so that it fits the
    // band above the caption card (the card sits mid-screen when the camera arrives)
    const TALL: [number, number][] = [
      [14, 1.4],
      [8.5, 1.2],
      [6, 1.0],
      [6.8, 1.4],
      [9, 1.8],
      [11.5, 2.1],
      [14.5, 2.5],
      [16, 2.7],
      [17, 3.0],
      [17, 2.8],
      [13, 2.4],
      [14, 2.8],
      [0, 0],
    ];
    const make = (tall: boolean) =>
      shots.map(([at, pos, subj, shift], i): Key => {
        const q = new Vector3(...subj);
        const p = new Vector3(...pos);
        const [dist, cy] = TALL[i] ?? [0, 0];
        if (tall && dist > 0) {
          q.y = cy;
          // retirement: the man on the bench is what the frame is about
          if (at === 5) q.set(BENCH.x * 0.7, cy, BENCH.z * 0.7);
          const away = new Vector3(p.x - q.x, 0, p.z - q.z).normalize();
          p.copy(q).addScaledVector(away, dist);
          p.y = cy + dist * 0.12;
        }
        const d = new Vector3(q.x - p.x, 0, q.z - p.z).normalize();
        const k = tall ? 0 : -shift;
        // tall screens look a little below the middle: the subject rises into the band above
        // the caption
        // (the opening is the exception: there the copy covers the top, the form follows below)
        const drop = tall && dist > 0 ? dist * (at === 0 ? -0.22 : 0.17) : 0;
        return { at, pos: [p.x, p.y, p.z], look: [q.x - d.z * k, q.y - drop, q.z + d.x * k] };
      });
    const widePath = new Journey(make(false));
    const tallPath = new Journey(make(true));

    /* ------------------------------------------------------------ frame */
    const ca = new Color();
    const cb = new Color();
    const look = new Vector3();
    const tmp = new Vector3();
    const sunA = new Vector3();
    const sunB = new Vector3();
    const m4 = new Matrix4();
    const q4 = new Quaternion();
    const e3 = new Object3D();
    const fogC = scene.fog?.color;
    let snowing = false;

    return ({ s, t, dt }) => {
      (camera.aspect < 0.8 ? tallPath : widePath).apply(camera, s);
      camera.getWorldDirection(look);
      focus.copy(camera.position).addScaledVector(look, 12).setY(0);

      /* light of the season */
      const i = Math.min(SKY.length - 2, Math.max(0, Math.floor(s)));
      const f = seg(s - i, 0.35, 0.75);
      const ka = SKY[i] ?? 0;
      const kb = SKY[i + 1] ?? 0;
      sky.set(ka, kb, ka === kb ? 0 : f);
      sunA.copy(sky.suns[ka] ?? sunDir);
      sunB.copy(sky.suns[kb] ?? sunDir);
      sunDir.copy(sunA).lerp(sunB, f);
      sunDir.y = Math.max(sunDir.y, 0.2);
      sunDir.normalize();
      sun.follow(focus);
      sun.light.intensity = at(SUN_I, s);
      colourAt(SUN_C, s, sun.light.color, ca, cb);
      hemi.intensity = at(HEMI, s);
      fill.intensity = seg(s, 4.5, 4.9) * 1.3;
      fill.position.copy(camera.position).add(tmp.set(0, 3, 0));
      fill.target.position.copy(focus);
      scene.environmentIntensity = at(ENV, s);
      if (fogC) colourAt(FOG, s, fogC, ca, cb);
      colourAt(LAWN, s, lawnTint, ca, cb);
      tuftTint.copy(lawnTint).multiplyScalar(1.15);

      /* seasons on the trees */
      const spring = 1 - seg(s, 1.25, 1.75) + bump(s, 4.25, 4.5, 4.6, 4.85);
      const autumn = bump(s, 2.3, 2.75, 3.35, 3.75);
      const loss = seg(s, 2.55, 3.55) * (1 - seg(s, 4.3, 4.75));
      const snow = bump(s, 3.45, 3.85, 4.25, 4.45);
      if (leaves) {
        leaves.bloom.value = 0.6 * spring;
        leaves.fresh.value = 0.8 * spring;
        leaves.autumn.value = autumn;
        leaves.loss.value = loss;
      }
      for (const l of leafMeshes) l.castShadow = !small && loss < 0.6;
      snowU.snow.value = snow;

      /* the tree grows between the stations */
      const gs = at(GROWTH, s);
      hero.scale.setScalar(gs);
      const young = 1 - seg(gs, 0.5, 0.62);
      stake.visible = young > 0.01;
      stake.scale.setScalar(Math.max(0.001, young));
      soil.visible = gs < 0.6;
      trunkBlob.scale.setScalar(0.6 + gs);

      /* grass lies low under the snow */
      for (const im of tufts) im.visible = snow < 0.6;
      lawnM.normalScale.setScalar(1 - 0.85 * snow);

      /* autumn: leaves on the lawn, more falling */
      ground.count = Math.floor(GROUND * Math.min(1, loss * 1.6 + autumn * 0.2) * (1 - snow));
      const fallOn = bump(s, 2.45, 2.75, 3.4, 3.7);
      const H = TREE_H * gs;
      let shown = 0;
      if (fallOn > 0.01) {
        drops.forEach((p) => {
          if (Math.random() > fallOn && p.phase < 0.02) return;
          const ph = (t * p.speed + p.phase) % 1;
          const top = H * (0.55 + 0.35 * ((p.a * 7) % 1));
          const fallY = top * (1 - ph / 0.8);
          const landed = ph >= 0.8;
          const x = Math.cos(p.a) * p.d * gs + p.drift * Math.min(ph, 0.8);
          const z = Math.sin(p.a) * p.d * gs + Math.sin(t * 0.7 + p.a) * 0.3 * Math.min(ph, 0.8);
          e3.position.set(x, landed ? 0.015 : Math.max(0.015, fallY), z);
          if (landed) e3.rotation.set((p.a % 0.4) - 0.2, p.a * 3, (p.d % 0.3) - 0.15);
          else {
            q4.setFromAxisAngle(p.spin, t * p.rate + p.a);
            e3.quaternion.copy(q4);
          }
          e3.scale.setScalar(1);
          e3.updateMatrix();
          m4.copy(e3.matrix);
          falling.setMatrixAt(shown++, m4);
        });
      }
      falling.count = shown;
      falling.instanceMatrix.needsUpdate = true;

      /* snow falling */
      if (snow > 0.05 && !snowing) flakes.burst(small ? 200 : 520);
      snowing = snow > 0.02;
      flakes.rate = snow * (small ? 60 : 160);
      flakes.points.visible = s > 3.3 && s < 4.7;
      flakes.update(dt);

      /* summer: the sprinkler sweeps at a steady rhythm */
      const water = bump(s, 1.55, 1.8, 2.35, 2.6);
      sprinkler.group.visible = water > 0.01 || (s > 1.4 && s < 2.8);
      hose.visible = sprinkler.group.visible;
      spray.rate = water * (small ? 260 : 650);
      spray.update(dt);
      wet.visible = s > 1.6 && s < 2.9;
      (wet.material as MeshBasicMaterial).opacity = seg(s, 1.7, 2) * (1 - seg(s, 2.5, 2.9));

      /* people: planting day and the evening on the bench */
      const day1 = s < 1.45;
      woman.group.visible = day1;
      womanBlob.visible = day1;
      man.group.visible = day1;
      manBlob.visible = day1;
      if (day1) {
        const w = seg(s, 0.05, 0.85);
        const u = w * w * (3 - 2 * w);
        tmp.copy(walkFrom).lerp(walkTo, u);
        man.group.position.copy(tmp);
        man.group.rotation.y = -Math.atan2(walkTo.z - walkFrom.z, walkTo.x - walkFrom.x);
        if (w >= 1) man.group.rotation.y = 2.3;
        const steps = Math.round(walkFrom.distanceTo(walkTo) / 2.9);
        man.hold(w < 1 ? u * steps * man.duration : 0);
        manBlob.position.set(tmp.x, 0.012, tmp.z);
      }
      woman.hold(0);
      const evening = s > 4.55;
      sitter.group.visible = evening;
      bench.group.visible = s > 4.4;
      benchBlob.visible = bench.group.visible;
    };
  });
};

export default init;
