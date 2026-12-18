/**
 * Evcil hayvan, realistic afternoon take ("Gerçek Pati"): the Pati Oyunu story with a real
 * labrador. In the park it chases a ball, stumbles and holds a front paw up; at the vet it stands
 * on the examination table and gets its paw bandaged; in the operating room it sleeps calmly
 * under a drape while the lamp is on; in the neighbour's garden its wagging tail knocks a clay pot
 * off a low wall. At the end the camera rises over the park in the low sun.
 * Stations: 0 opening, 1 park, 2 vet, 3 surgery, 4 neighbour, 5 closing.
 */
import {
  BackSide,
  Box3,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  Frustum,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Quaternion,
  RepeatWrapping,
  Sphere,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
} from 'three';
import type { SceneInit } from '../core';
import { box, bump, Journey, type Key, lerp, PointLight, rng, seg, Vector3 } from '../sinema/kit';
import { addBloom, loadModel, modelBase, realPerson } from '../sinema/real';
import { realDog } from '../sinema/kopek';
import { track } from '../sinema/loading';
import { cinema } from '../sinema/run';

/* ------------------------------------------------------------- surfaces */

const loader = new TextureLoader();
/** A photographed surface (Poly Haven) tiled every `tile` metres over a w × h face. */
function surface(
  base: string,
  name: string,
  w: number,
  h: number,
  tile: number,
  o: { color?: number; rough?: number; normal?: boolean; metal?: number } = {},
): MeshStandardMaterial {
  const t = (f: string, srgb: boolean): Texture => {
    let settle: () => void = () => undefined;
    void track(new Promise<void>((r) => (settle = r)));
    const tex = loader.load(`${base}/${f}`, settle, undefined, settle);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(w / tile, h / tile);
    tex.anisotropy = 8;
    if (srgb) tex.colorSpace = SRGBColorSpace;
    return tex;
  };
  return new MeshStandardMaterial({
    map: t(`${name}.webp`, true),
    normalMap: o.normal ? t(`${name}-n.webp`, false) : null,
    normalScale: new Vector2(0.8, 0.8),
    color: o.color ?? 0xffffff,
    roughness: o.rough ?? 0.85,
    metalness: o.metal ?? 0,
  });
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Soft round shadow under the dog and furniture where the sun does not reach. */
function blob(size: number, strength = 0.55): Mesh {
  const tex = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, `rgba(0,0,0,${strength})`);
    r.addColorStop(0.55, `rgba(0,0,0,${strength * 0.45})`);
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  const m = new Mesh(
    new PlaneGeometry(size, size * 0.55),
    new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Places every mesh of a loaded model in `into`, scaled so its height is `h`, feet on y = 0. */
function placeModel(
  url: string,
  into: Group,
  h: number,
  setup?: (root: Object3D) => void,
): Promise<Object3D> {
  return loadModel(url).then((gltf) => {
    const root = gltf.scene.clone(true);
    root.updateMatrixWorld(true);
    let minY = Infinity;
    let maxY = -Infinity;
    root.traverse((o) => {
      if (o instanceof Mesh) {
        const geo: BufferGeometry = o.geometry as BufferGeometry;
        geo.computeBoundingBox();
        const b = geo.boundingBox;
        if (!b) return;
        const lo = b.min.clone().applyMatrix4(o.matrixWorld).y;
        const hi = b.max.clone().applyMatrix4(o.matrixWorld).y;
        minY = Math.min(minY, lo, hi);
        maxY = Math.max(maxY, lo, hi);
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const s = h / Math.max(0.001, maxY - minY);
    root.scale.setScalar(s);
    root.position.y = -minY * s;
    setup?.(root);
    into.add(root);
    return root;
  });
}

/* ---------------------------------------------------------------- trees */

/** Many copies of the tree model as instanced meshes (two draw calls for the whole park). */
function forest(base: string, spots: [number, number, number, number][], into: Group) {
  void loadModel(`${base}/agac.glb`).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    gltf.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mat = (o.material as MeshStandardMaterial).clone();
      // the bark of the model is pale: darken it to a real trunk, the leaves a little deeper
      if (mat.alphaTest > 0 || mat.transparent) {
        mat.color.setRGB(0.78, 0.86, 0.7);
        mat.alphaTest = 0.45;
        mat.transparent = false;
        mat.side = DoubleSide;
      } else mat.color.setRGB(0.42, 0.36, 0.3);
      const im = new InstancedMesh(o.geometry, mat, spots.length);
      spots.forEach(([x, z, s, r], i) => {
        q.setFromAxisAngle(up, r);
        m.compose(new Vector3(x, 0, z), q, new Vector3(s, s * (0.92 + (r % 0.3)), s));
        im.setMatrixAt(i, m.multiply(o.matrixWorld));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      into.add(im);
    });
  });
}

/** Grass blades over a patch of lawn: thin bent cards, instanced. */
function grass(cx: number, cz: number, w: number, d: number, n: number, seed: number): Mesh {
  const g = new PlaneGeometry(0.05, 0.16, 1, 3);
  g.translate(0, 0.08, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) * (1 - y / 0.17));
    p.setZ(i, (y / 0.16) ** 2 * 0.05);
  }
  g.computeVertexNormals();
  const mat = new MeshStandardMaterial({
    color: 0x6f9a3c,
    roughness: 0.9,
    side: DoubleSide,
  });
  const im = new InstancedMesh(g, mat, n);
  const r = rng(seed);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    q.setFromAxisAngle(up, r() * Math.PI * 2);
    const s = 0.35 + r() * 0.45;
    m.compose(
      new Vector3(cx + (r() - 0.5) * w, 0, cz + (r() - 0.5) * d),
      q,
      new Vector3(s, s * (0.7 + r() * 0.6), s),
    );
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.setHSL(0.22 + r() * 0.06, 0.45 + r() * 0.2, 0.28 + r() * 0.14));
  }
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}

/* ------------------------------------------------------------- buildings */

/** Daytime facade of a distant apartment block: render, window rows with sky in the glass. */
function facade(tint: string): CanvasTexture {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = tint;
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const gx = 18 + x * 60;
        const gy = 16 + y * 62;
        const sky = g.createLinearGradient(0, gy, 0, gy + 36);
        sky.addColorStop(0, '#7f93a6');
        sky.addColorStop(1, '#3d4a57');
        g.fillStyle = '#e9e4da';
        g.fillRect(gx - 3, gy - 3, 34, 42);
        g.fillStyle = sky;
        g.fillRect(gx, gy, 28, 36);
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(gx - 4, gy + 39, 36, 4);
      }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** A pane of glass: a little reflective, mostly see-through. */
const glass = () =>
  new MeshStandardMaterial({
    color: 0xb9c8cc,
    roughness: 0.05,
    metalness: 0.6,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });

/** A window frame (dark aluminium) around an opening in a wall facing ±x or ±z. */
function frame(w: number, h: number, depth: number, m: Material): Group {
  const g = new Group();
  const t = 0.06;
  g.add(box(w, t, depth, m, 0, h / 2 - t / 2, 0));
  g.add(box(w, t, depth, m, 0, -h / 2 + t / 2, 0));
  g.add(box(t, h, depth, m, -w / 2 + t / 2, 0, 0));
  g.add(box(t, h, depth, m, w / 2 - t / 2, 0, 0));
  return g;
}

/* ------------------------------------------------------------- the scene */

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-evcil-hayvan');
  return cinema(env, { bg: 0xc9cdd0, fog: [30, 170], exposure: 0.95, fov: 38 }, (world) => {
    const { scene, camera, small, renderer } = world;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    addBloom(world, small ? 0.18 : 0.25, 0.35, 0.92);

    /* ---------------------------------------------------- sky and sun */
    const skyTex = loader.load(`${BASE}/gok.webp`, (t) => {
      t.mapping = EquirectangularReflectionMapping;
      t.colorSpace = SRGBColorSpace;
      const pm = new PMREMGenerator(renderer);
      scene.environment = pm.fromEquirectangular(t).texture;
      pm.dispose();
    });
    skyTex.colorSpace = SRGBColorSpace;
    const sky = new Mesh(
      new SphereGeometry(300, 48, 24),
      new MeshBasicMaterial({ map: skyTex, side: BackSide, fog: false }),
    );
    // turn the photographed sun to where the sunlight comes from
    sky.rotation.y = -2.71;
    sky.position.y = -18;
    scene.add(sky);
    scene.environmentIntensity = 0.55;
    scene.environmentRotation.y = -2.71;

    const SUN = new Vector3(-0.45, 0.38, 0.8).normalize();
    const sun = new DirectionalLight(0xffd6a0, 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -11;
    sc.right = sc.top = 11;
    sc.near = 1;
    sc.far = 90;
    scene.add(sun, sun.target);
    scene.add(new HemisphereLight(0xc4d6ec, 0x5d6a3e, 0.85));
    /** The sun's shadow box follows what the camera looks at. */
    const aimSun = (at: Vector3) => {
      sun.target.position.copy(at);
      sun.position.copy(at).addScaledVector(SUN, 45);
    };

    /* ---------------------------------------------------- ground */
    const lawn = new Mesh(
      new PlaneGeometry(420, 420),
      surface(BASE, 'cim', 420, 420, 2.6, { normal: true, color: 0xd8e2c8, rough: 0.95 }),
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.receiveShadow = true;
    scene.add(lawn);
    // a gravel path curving through the park
    const pathMat = surface(BASE, 'yol', 3, 40, 1.6, { normal: true, color: 0xd8d0c0 });
    for (const [x, z, ry, len] of [
      [-4, 7.2, 0.1, 40],
      [12, 10.5, 0.55, 16],
      [-21, 9.5, -0.35, 12],
    ] as const) {
      const p = new Mesh(new PlaneGeometry(2.6, len), pathMat);
      p.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + ry);
      p.position.set(x, 0.012, z);
      p.receiveShadow = true;
      scene.add(p);
    }
    if (!small) {
      scene.add(grass(-4, 1, 16, 9, 9000, 3));
      scene.add(grass(-26, 4.5, 9, 6, 2600, 5));
    } else scene.add(grass(-3, 1, 9, 6, 2200, 3));

    /* ---------------------------------------------------- park trees */
    const r = rng(41);
    const spots: [number, number, number, number][] = [];
    const clear = (x: number, z: number) =>
      // keep the play area, the clinic, the garden and the camera's way free
      (x > -14 && x < 8 && z > -6 && z < 6) ||
      (x > 9 && x < 32 && z > -20 && z < 2) ||
      (x > -36 && x < -18 && z > -10 && z < 14) ||
      (x > -30 && x < 14 && z > 4 && z < 24);
    for (let i = 0; i < (small ? 26 : 48); i++) {
      const a = r() * Math.PI * 2;
      const d = 16 + r() * 46;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d - 4;
      if (clear(x, z)) continue;
      spots.push([x, z, 1.5 + r() * 0.8, r() * 6.28]);
    }
    spots.push([-12, -9, 1.9, 1], [2, -12.5, 1.7, 2], [-15, -13, 1.6, 4], [10, 6, 1.8, 0.5]);
    const trees = new Group();
    forest(BASE, spots, trees);
    scene.add(trees);
    // shrubs along the park edges
    void loadModel(`${BASE}/cali.glb`).then((gltf) => {
      const src = gltf.scene;
      const rr = rng(9);
      for (let i = 0; i < (small ? 10 : 22); i++) {
        const x = -16 + rr() * 30;
        const z = -8 - rr() * 3;
        const c = src.clone(true);
        c.scale.setScalar(1.6 + rr() * 1.2);
        c.rotation.y = rr() * 6.28;
        c.position.set(x, 0, z);
        c.traverse((o) => {
          if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
        });
        scene.add(c);
      }
    });

    /* ---------------------------------------------------- distant blocks */
    const tints = ['#e8dfcf', '#d9d4cc', '#efe6d6', '#d8c7b3', '#cfd3d4'];
    for (let i = 0; i < (small ? 10 : 18); i++) {
      const a = (i / (small ? 10 : 18)) * Math.PI * 2 + 0.2;
      const d = 95 + (i % 3) * 18;
      const w = 18 + (i % 4) * 4;
      const h = 15 + ((i * 7) % 5) * 4;
      const tex = facade(tints[i % tints.length] ?? '#e8dfcf');
      tex.repeat.set(w / 12, h / 12);
      const m = new MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const b = new Mesh(new PlaneGeometry(w, h), m);
      b.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d - 4);
      b.lookAt(0, h / 2, -4);
      scene.add(b);
    }

    /* ---------------------------------------------------- 1. the park */
    const ball = new Mesh(
      new SphereGeometry(0.034, 20, 14),
      new MeshStandardMaterial({
        map: canvasTex(128, 64, (g) => {
          g.fillStyle = '#d7e64a';
          g.fillRect(0, 0, 128, 64);
          g.strokeStyle = '#f4f6ea';
          g.lineWidth = 3;
          g.beginPath();
          for (let x = 0; x <= 128; x += 2)
            g.lineTo(x, 32 + Math.sin((x / 128) * Math.PI * 4) * 18);
          g.stroke();
        }),
        roughness: 0.95,
      }),
    );
    ball.castShadow = true;
    scene.add(ball);

    /* ---------------------------------------------------- 2–3. the clinic */
    // two rooms side by side along z: examination (north) and operating room (south)
    const C = new Vector3(20, 0, -9);
    const clinic = new Group();
    /** Walls and floors of the clinic: what hides the dog from the camera. */
    const solid: Object3D[] = [];
    clinic.position.copy(C);
    scene.add(clinic);
    const H = 3;
    const outer = surface(BASE, 'siva', 12, 3.6, 2.5, { color: 0xf2ede4 });
    const inner = surface(BASE, 'siva', 6, 3, 2, { color: 0xf3f1ea, rough: 0.9 });
    const tiles = surface(BASE, 'fayans', 6, 1.4, 1.2, {
      normal: true,
      rough: 0.35,
      color: 0xf6f6f2,
    });
    const floor = surface(BASE, 'zemin', 6, 10, 1.8, { color: 0xe8e8e8, rough: 0.45 });
    const ceil = new MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.95 });
    const alu = new MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.4, metalness: 0.7 });
    const add = (o: Object3D) => {
      solid.push(o);
      o.traverse((c) => {
        if (c instanceof Mesh) c.castShadow = c.receiveShadow = true;
      });
      clinic.add(o);
    };
    // floor, ceiling and roof (x -2.6..2.6, z -6.6..2.2)
    add(box(5.4, 0.04, 9, floor, 0, 0, -2.2));
    const ceiling = box(5.4, 0.08, 9, ceil, 0, H + 0.04, -2.2);
    ceiling.castShadow = true;
    clinic.add(ceiling);
    add(box(5.8, 0.5, 9.4, outer, 0, H + 0.33, -2.2));
    // walls: the park side (x = -2.6) has a big window in each room
    const wallAt = (
      x: number,
      z: number,
      w: number,
      d: number,
      holes: [number, number, number, number][] = [],
    ) => {
      // a wall from y 0 to H along x (d small) or z (w small), with rectangular holes
      // (centre along, bottom, width, height); outside render, inside tiles and plaster
      const along = w > d ? 'x' : 'z';
      const len = along === 'x' ? w : d;
      const th = along === 'x' ? d : w;
      const cuts = [...holes].sort((a, b) => a[0] - b[0]);
      let at = -len / 2;
      const piece = (from: number, to: number, y0: number, y1: number) => {
        if (to - from < 0.01 || y1 - y0 < 0.01) return;
        const c = (from + to) / 2;
        const l = to - from;
        const lower = Math.min(y1, 1.4);
        const parts: [number, number, Material][] = [];
        if (y0 < 1.4) parts.push([y0, lower, tiles]);
        if (y1 > 1.4) parts.push([Math.max(y0, 1.4), y1, inner]);
        for (const [a, b, m] of parts) {
          const mesh =
            along === 'x'
              ? box(l, b - a, th, m, x + c, (a + b) / 2, z)
              : box(th, b - a, l, m, x, (a + b) / 2, z + c);
          add(mesh);
        }
      };
      for (const [c, y0, cw, ch] of cuts) {
        piece(at, c - cw / 2, 0, H);
        piece(c - cw / 2, c + cw / 2, 0, y0);
        piece(c - cw / 2, c + cw / 2, y0 + ch, H);
        at = c + cw / 2;
      }
      piece(at, len / 2, 0, H);
    };
    // west wall (park side): windows into both rooms
    wallAt(-2.65, -2.2, 0.18, 9, [
      [2.2, 0.9, 2.4, 1.6],
      [-2.4, 0.9, 2.2, 1.6],
    ]);
    // east wall: a window in the operating room, the way the camera leaves
    wallAt(2.65, -2.2, 0.18, 9, [[-2.2, 0.9, 2.2, 1.6]]);
    for (const [z0, z1] of [
      [-6.7, -5.5],
      [-3.3, 2.3],
    ] as const)
      add(box(0.04, H + 0.1, z1 - z0, outer, 2.76, (H + 0.1) / 2, (z0 + z1) / 2));
    add(box(0.04, 0.9, 2.2, outer, 2.76, 0.45, -4.4));
    add(box(0.04, 0.5, 2.2, outer, 2.76, 2.75, -4.4));
    {
      const f = frame(2.2, 1.6, 0.2, alu);
      f.rotation.y = Math.PI / 2;
      f.position.set(2.65, 1.7, -4.4);
      clinic.add(f);
    }
    wallAt(0, 2.25, 5.5, 0.18);
    wallAt(0, -6.65, 5.5, 0.18);
    // the wall between the rooms, with a doorway near the east side
    wallAt(0, -2.2, 5.3, 0.14, [[-2.0, 0, 1.0, 2.15]]);
    // outside face of the west wall: render over the tiles
    for (const [z0, z1] of [
      [-6.7, -4.95],
      [-3.75, 0.55],
      [1.85, 2.3],
    ] as const)
      add(box(0.04, H + 0.1, z1 - z0, outer, -2.76, (H + 0.1) / 2, (z0 + z1) / 2));
    add(box(0.04, 0.9, 2.4, outer, -2.76, 0.45, 0));
    add(box(0.04, 0.5, 2.4, outer, -2.76, 2.75, 0));
    add(box(0.04, 0.9, 2.2, outer, -2.76, 0.45, -4.4));
    add(box(0.04, 0.5, 2.2, outer, -2.76, 2.75, -4.4));
    for (const z of [0, -4.4]) {
      const w = z === 0 ? 2.4 : 2.2;
      const f = frame(w, 1.6, 0.2, alu);
      f.rotation.y = Math.PI / 2;
      f.position.set(-2.65, 1.7, z);
      clinic.add(f);
      const pane = new Mesh(new PlaneGeometry(w - 0.1, 1.5), glass());
      pane.rotation.y = -Math.PI / 2;
      pane.position.set(-2.66, 1.7, z);
      clinic.add(pane);
    }
    // ceiling lights: LED panels and the light they give
    for (const [x, z] of [
      [0, 0.2],
      [0, -4.6],
    ] as const) {
      const panel = new Mesh(
        new PlaneGeometry(1.2, 0.6),
        new MeshBasicMaterial({ color: new Color(1.15, 1.13, 1.08) }),
      );
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, H - 0.005, z);
      clinic.add(panel);
      const l = new PointLight(0xfff4e6, 4.5, 9, 1.6);
      l.position.set(x, H - 0.3, z);
      clinic.add(l);
    }

    // examination room: steel table, cabinet, the vet
    const steel = new MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.28, metalness: 1 });
    const exam = new Group();
    exam.position.set(0.1, 0, 0.1);
    clinic.add(exam);
    // a low hydraulic table, long side towards the window
    exam.rotation.y = Math.PI / 2;
    exam.add(box(1.3, 0.04, 0.62, steel, 0, 0.6, 0));
    exam.add(box(1.34, 0.06, 0.66, steel, 0, 0.56, 0));
    const leg = new Mesh(new CylinderGeometry(0.07, 0.09, 0.54, 20), steel);
    leg.position.y = 0.28;
    exam.add(leg);
    exam.add(box(0.7, 0.04, 0.5, steel, 0, 0.02, 0));
    exam.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
    });
    const tableShadow = blob(1.8, 0.45);
    tableShadow.position.set(0.1, 0.006, 0.1);
    tableShadow.rotation.z = Math.PI / 2;
    clinic.add(tableShadow);
    // a cabinet with drawers and shelves against the east wall
    const wood = surface(BASE, 'tahta', 1.6, 0.9, 1.2, { color: 0xe0d2bc, rough: 0.6 });
    const white = new MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.4 });
    add(box(0.6, 0.9, 1.8, white, 2.25, 0.45, 0.6));
    add(box(0.62, 0.04, 1.84, wood, 2.25, 0.92, 0.6));
    for (let i = 0; i < 3; i++) add(box(0.02, 0.24, 1.6, alu, 1.94, 0.18 + i * 0.27, 0.6));
    add(box(0.32, 0.03, 1.4, wood, 2.4, 1.75, 0.6));
    add(box(0.32, 0.03, 1.4, wood, 2.4, 2.15, 0.6));
    // small things on the counter and shelves: jars, a box of gloves, folded towels
    const jar = new MeshStandardMaterial({
      color: 0xdfe9ef,
      roughness: 0.15,
      transparent: true,
      opacity: 0.7,
    });
    for (const [x, y, z, rr2, hh] of [
      [2.2, 0.94, 0.1, 0.06, 0.16],
      [2.25, 0.94, 0.3, 0.05, 0.12],
      [2.4, 1.77, 0.1, 0.05, 0.14],
      [2.4, 1.77, 0.32, 0.06, 0.18],
      [2.4, 2.17, 0.9, 0.05, 0.14],
    ] as const) {
      const j = new Mesh(new CylinderGeometry(rr2, rr2, hh, 18), jar);
      j.position.set(x, y + hh / 2, z);
      clinic.add(j);
    }
    add(
      box(
        0.24,
        0.12,
        0.14,
        new MeshStandardMaterial({ color: 0x5d8ec4, roughness: 0.6 }),
        2.25,
        1.0,
        1.1,
      ),
    );
    for (let i = 0; i < 3; i++)
      add(
        box(
          0.3,
          0.05,
          0.36,
          new MeshStandardMaterial({ color: 0x9cc7b6, roughness: 1 }),
          2.4,
          1.79 + i * 0.05,
          1.05,
        ),
      );
    const vet = realPerson(BASE, 'veteriner', 0.82);
    // across the table from the window, looking at the dog
    vet.group.position.set(C.x + 0.95, 0, C.z - 0.95);
    vet.group.rotation.y = -2.35;
    scene.add(vet.group);

    // operating room: the table, the surgical lamp and the monitor of the medical set
    const or = new Group();
    or.position.set(C.x - 0.2, 0, C.z - 4.6);
    scene.add(or);
    const screenTex = canvasTex(256, 128, (g) => {
      g.fillStyle = '#04100c';
      g.fillRect(0, 0, 256, 128);
      g.strokeStyle = '#3dfc8b';
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x < 256; x++) {
        const k = x % 64;
        const y = k === 30 ? 30 : k === 31 ? 86 : k === 32 ? 50 : 62 + Math.sin(x * 0.2) * 2;
        g.lineTo(x, y);
      }
      g.stroke();
      g.strokeStyle = '#59c8ff';
      g.beginPath();
      for (let x = 0; x < 256; x++) g.lineTo(x, 104 + Math.sin(x * 0.12) * 8);
      g.stroke();
    });
    const lampFaces: MeshStandardMaterial[] = [];
    // the top of the operating table's pad, found once the model is in
    const OR_TABLE = new Vector3(C.x, 0.86, C.z - 4.6);
    const tmpV = new Vector3();
    /** -1 when the pillow is at the -x end of the bed, 1 at the +x end. */
    let pillow = -1;
    void placeModel(`${BASE}/ameliyat.glb`, or, 2.85, (root) => {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = (o.material as MeshStandardMaterial).clone();
        o.material = m;
        if (/Display|Fernseher/.test(m.name)) {
          m.map = screenTex;
          m.emissiveMap = screenTex;
          m.emissive.set(0xffffff);
          m.emissiveIntensity = 0.9;
          m.color.set(0x111111);
        }
        if (m.name === 'Mat_Grau') m.roughness = 0.35;
        // white sheets a little off-white, the pad in surgical blue
        if (m.name === 'Mat_Weiss') {
          // matte, a shade darker: white sheets under the lamp must not bloom
          m.color.set(0xa9aeae);
          m.roughness = 1;
          m.envMapIntensity = 0.4;
        }
        if (m.name === 'Mat_Blue') m.color.set(0x3f7390);
        // the lamp heads: their underside glows when the lamp is on
        if (o.name.includes('Oplicht')) {
          m.emissive.set(0xfff3dd);
          m.emissiveIntensity = 0;
          lampFaces.push(m);
        }
      });
    }).then((root) => {
      root.updateMatrixWorld(true);
      const pad = root.getObjectByName('Obj_OP_Bett_Mat_Blue_0');
      const sheet = root.getObjectByName('Obj_OP_Bett_Mat_Weiss_0');
      if (pad && sheet) {
        const pb = new Box3().setFromObject(pad);
        const bed = new Box3().setFromObject(sheet).union(pb);
        bed.getCenter(OR_TABLE).setY(pb.max.y);
        // the head goes to the pillow end
        pillow = Math.sign(pb.getCenter(tmpV).x - OR_TABLE.x) || -1;
      }
    });
    const lamp = new SpotLight(0xfff6e8, 0, 6, 0.42, 0.55, 1.4);
    lamp.castShadow = !small;
    lamp.shadow.mapSize.setScalar(1024);
    lamp.shadow.bias = -0.0005;
    lamp.position.set(C.x + 0.1, 2.55, C.z - 4.6);
    lamp.target.position.set(C.x + 0.3, 0.8, C.z - 4.6);
    scene.add(lamp, lamp.target);
    const nurse = realPerson(BASE, 'hemsire', 0.9);
    nurse.group.position.set(C.x - 1.0, 0, C.z - 4.1);
    nurse.group.rotation.y = 0.4;
    scene.add(nurse.group);
    // the surgical drape over the sleeping dog: a soft cloth hanging over the table edges
    const drape = (() => {
      const w = 1.0;
      const d = 0.84;
      const g = new PlaneGeometry(w, d, 40, 32);
      g.rotateX(-Math.PI / 2);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        // over the dog's body (an ellipse) the cloth rises, at the table edge it hangs down
        const e = (x / 0.4) ** 2 + (z / 0.23) ** 2;
        let y = e < 1 ? 0.31 * Math.sqrt(1 - e) ** 0.6 : 0;
        y += Math.sin(x * 23 + z * 7) * 0.006;
        const edge = Math.max(Math.abs(z) - 0.3, 0);
        y -= edge * 1.6;
        p.setY(i, y);
        p.setZ(i, Math.sign(z) * Math.min(Math.abs(z), 0.3 + edge * 0.18));
      }
      g.computeVertexNormals();
      const m = new Mesh(
        g,
        new MeshStandardMaterial({ color: 0x4a7f96, roughness: 0.95, side: DoubleSide }),
      );
      m.castShadow = m.receiveShadow = true;
      return m;
    })();
    scene.add(drape);

    /* ---------------------------------------------------- 4. the garden */
    const G = new Vector3(-27, 0, 1);
    const garden = new Group();
    scene.add(garden);
    const gAdd = (o: Object3D) => {
      o.traverse((c) => {
        if (c instanceof Mesh) c.castShadow = c.receiveShadow = true;
      });
      garden.add(o);
    };
    const patio = surface(BASE, 'teras', 8, 6.5, 1.4, { color: 0xe8dccb, rough: 0.8 });
    gAdd(box(8.4, 0.04, 6.6, patio, G.x - 1.2, 0.02, G.z - 0.9));
    // the neighbour's house: two storeys of render with windows and a glass door to the patio
    const house = surface(BASE, 'siva', 18, 7, 2.5, { color: 0xf0e4d0 });
    gAdd(box(0.4, 7, 18, house, G.x - 5.6, 3.5, G.z + 1));
    gAdd(box(1.2, 0.3, 18.4, outer, G.x - 5.3, 7.1, G.z + 1));
    for (const [z, y, w, h] of [
      [G.z - 3.2, 1.25, 1.4, 1.5],
      [G.z + 0.6, 1.2, 2.2, 2.3],
      [G.z + 4.6, 1.25, 1.4, 1.5],
      [G.z - 3.2, 4.6, 1.4, 1.5],
      [G.z + 0.6, 4.6, 1.4, 1.5],
      [G.z + 4.6, 4.6, 1.4, 1.5],
    ] as const) {
      const f = frame(w, h, 0.12, alu);
      f.rotation.y = Math.PI / 2;
      f.position.set(G.x - 5.38, y + h / 2, z);
      garden.add(f);
      const pane = new Mesh(
        new PlaneGeometry(w - 0.1, h - 0.1),
        new MeshStandardMaterial({ color: 0x5a6670, roughness: 0.06, metalness: 0.85 }),
      );
      pane.rotation.y = Math.PI / 2;
      pane.position.set(G.x - 5.39, y + h / 2, z);
      garden.add(pane);
    }
    // a raised planter wall with the clay pots, along the side of the patio
    const ledgeZ = G.z - 4.1;
    gAdd(box(7.6, 0.45, 0.4, outer, G.x - 1.4, 0.225, ledgeZ));
    gAdd(box(7.7, 0.04, 0.46, wood, G.x - 1.4, 0.47, ledgeZ));
    // the bistro table and chairs on the patio
    void placeModel(`${BASE}/masa.glb`, garden, 0.95, (root) => {
      root.position.x = G.x - 3.4;
      root.position.z = G.z + 1.6;
      root.rotation.y = 0.4;
    });
    // a wooden fence between the park and the garden, open where the gate is
    const fence = surface(BASE, 'tahta', 1, 1.1, 1.1, { color: 0xd8c6ad, rough: 0.85 });
    for (let z = -6; z <= 10; z += 0.16) {
      if (z > 1.6 && z < 3.4) continue;
      gAdd(box(0.04, 1.1, 0.14, fence, G.x + 4.6, 0.55, z));
    }
    for (const [z0, z1] of [
      [-6, 1.6],
      [3.4, 10],
    ] as const) {
      gAdd(box(0.06, 0.08, z1 - z0, fence, G.x + 4.55, 0.3, (z0 + z1) / 2));
      gAdd(box(0.06, 0.08, z1 - z0, fence, G.x + 4.55, 0.9, (z0 + z1) / 2));
    }
    for (let x = G.x - 5.4; x <= G.x + 4.6; x += 0.16)
      gAdd(box(0.14, 1.1, 0.04, fence, x, 0.55, G.z - 7));
    // the gate, swung open into the garden
    const gate = new Group();
    for (let i = 0; i < 11; i++) gate.add(box(0.04, 1.1, 0.14, fence, 0, 0.55, 0.08 + i * 0.16));
    gate.add(box(0.06, 0.08, 1.76, fence, -0.04, 0.3, 0.88));
    gate.add(box(0.06, 0.08, 1.76, fence, -0.04, 0.9, 0.88));
    gate.position.set(G.x + 4.6, 0, 3.4);
    gate.rotation.y = Math.PI * 0.62;
    gAdd(gate);

    // the pots: clay pots with a plant each; one of them gets knocked down
    interface Pot {
      g: Group;
      at: Vector3;
    }
    const pots: Pot[] = [-4.2, -2.6, -1.0, 0.6, 2.0].map((dx) => {
      const g = new Group();
      const at = new Vector3(G.x + dx, 0.49, ledgeZ + 0.02);
      g.position.copy(at);
      garden.add(g);
      return { g, at };
    });
    const soil = new MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 });
    void loadModel(`${BASE}/saksi.glb`).then((gltf) => {
      const pot = gltf.scene;
      void loadModel(`${BASE}/cali.glb`).then((g2) => {
        pots.forEach((p, i) => {
          const c = pot.clone(true);
          c.scale.setScalar(1.45);
          c.traverse((o) => {
            if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
          });
          p.g.add(c);
          const top = new Mesh(new CylinderGeometry(0.165, 0.15, 0.02, 20), soil);
          top.position.y = 0.28;
          p.g.add(top);
          const plant = g2.scene.clone(true);
          plant.scale.setScalar(0.55 + (i % 2) * 0.1);
          plant.position.set(-0.1, 0.28, 0);
          plant.rotation.y = i * 1.7;
          plant.traverse((o) => {
            if (o instanceof Mesh) o.castShadow = true;
          });
          p.g.add(plant);
        });
      });
    });
    const KNOCK = 2;
    const fallen = pots[KNOCK];
    // where it lands: on its side on the patio, rolled a little, soil spilled out of it
    const spill = new Group();
    const crumbs = new Group();
    const rs = rng(77);
    const heap = new Mesh(new SphereGeometry(0.2, 18, 10), soil);
    heap.scale.set(1.2, 0.16, 0.8);
    heap.receiveShadow = true;
    spill.add(heap);
    for (let i = 0; i < 26; i++) {
      const c = new Mesh(new SphereGeometry(0.012 + rs() * 0.018, 6, 4), soil);
      const a = rs() * 6.28;
      const d = 0.15 + rs() * 0.35;
      c.position.set(Math.cos(a) * d, 0.006, Math.sin(a) * d * 0.7);
      c.scale.y = 0.5;
      crumbs.add(c);
    }
    spill.add(crumbs);
    // two shards broken off the rim
    const clay = new MeshStandardMaterial({ color: 0xb06a46, roughness: 0.9, side: DoubleSide });
    for (const [x, z, ry, rz] of [
      [0.32, 0.12, 0.6, 1.2],
      [-0.24, 0.26, 2.2, 1.5],
    ] as const) {
      const s = new Mesh(new CylinderGeometry(0.19, 0.17, 0.1, 10, 1, true, 0, 0.9), clay);
      s.position.set(x, 0.03, z);
      s.rotation.set(0, ry, rz);
      s.castShadow = true;
      spill.add(s);
    }
    spill.visible = false;
    garden.add(spill);

    /* ---------------------------------------------------- the dog */
    const dog = realDog(BASE, 'kopek', 0.66);
    scene.add(dog.group);
    const dogShadow = blob(1.0, 0.5);
    scene.add(dogShadow);
    // the bandage: white gauze around the front left forearm
    const bandage = new Mesh(
      new CylinderGeometry(0.056, 0.06, 0.13, 18, 1, true),
      new MeshStandardMaterial({ color: 0xcdc9c0, roughness: 1, side: DoubleSide }),
    );
    bandage.visible = false;
    void dog.ready.then(() => {
      dog.paw.add(bandage);
    });

    /* ---------------------------------------------------- the camera */
    const KEYS: Key[] = [
      { at: 0, pos: [-17, 6.5, 15], look: [-3, 0.6, -1] },
      { at: 0.5, pos: [-9, 2.4, 8.5], look: [-3, 0.5, 0] },
      { at: 1, pos: [-2.55, 0.8, 2.05], look: [-1.6, 0.3, -0.2] },
      { at: 1.5, pos: [10.5, 2.0, -7.5], look: [20, 1.1, -9] },
      { at: 2, pos: [17.7, 1.45, -9.3], look: [20.25, 0.88, -9.0] },
      { at: 2.35, pos: [18.0, 1.75, -10.3], look: [18.0, 1.5, -12.5] },
      { at: 2.6, pos: [18.1, 1.75, -11.8], look: [21, 1.2, -12.8] },
      { at: 3, pos: [22.05, 1.9, -11.75], look: [19.7, 0.85, -13.8] },
      { at: 3.2, pos: [22.3, 1.8, -13.2], look: [30, 2, -13.4] },
      { at: 3.3, pos: [24.5, 2.4, -13.4], look: [30, 4, -12] },
      { at: 3.42, pos: [24, 10, -6], look: [-10, 0, 0] },
      { at: 3.5, pos: [4, 7, -6], look: [-24, 0.6, 0] },
      { at: 4, pos: [-25.2, 1.25, -0.2], look: [-28.6, 0.4, -2.6] },
      { at: 4.5, pos: [-13, 13, 13], look: [-21, 0.5, -2] },
      { at: 5, pos: [6, 26, 30], look: [-8, 0, -4] },
    ];
    const path = new Journey(KEYS);

    /* ---------------------------------------------------- dog keyframes */
    const tmp = new Vector3();
    const look = new Vector3();
    const PARK_A = new Vector3(-9, 0, 1.8);
    const PARK_B = new Vector3(-1.1, 0, 0.2);
    const TABLE = new Vector3(C.x + 0.1, 0.62, C.z + 0.1);
    const GATE = new Vector3(G.x + 5.6, 0, 2.6);
    const TURN = new Vector3(G.x + 3.0, 0, ledgeZ + 0.62);
    const STOP = new Vector3(G.x - 2.4, 0, ledgeZ + 0.62);
    const LAWN = new Vector3(G.x + 7.5, 0, 5.5);
    const SPOTS = [PARK_B, TABLE, OR_TABLE, GATE];
    let zone = 0;
    const view = new Frustum();
    const tmpM = new Matrix4();
    const tmpS = new Sphere();
    const ray = new Raycaster();
    let phase = 0;
    let wag = 0;
    let lastX = new Vector3();

    return ({ s, dt }) => {
      path.apply(camera, s);
      // on a tall phone screen the caption sits mid-screen: shift the picture per stop
      if (camera.aspect < 0.8) {
        // the dog above the caption at the vet and in the operating room, below it in the park
        // and in the garden (where the fallen pot is too)
        const y =
          20 +
          10 * bump(s, 1.6, 1.85, 2.15, 2.4) +
          10 * bump(s, 2.6, 2.9, 3.4, 3.6) -
          46 * bump(s, 0.6, 0.85, 1.15, 1.4) -
          34 * bump(s, 3.65, 3.85, 4.15, 4.35);
        // in the park the dog stands right of the middle: bring it back into the narrow frame;
        // at the vet a wider lens keeps the bandaged paw clear of the caption
        const x = 34 * bump(s, 0.6, 0.85, 1.15, 1.4);
        camera.fov = 38 * 1.35 * (1 + 0.28 * bump(s, 1.6, 1.85, 2.15, 2.4));
        // (setViewOffset takes the aspect from the full size, so keep it)
        const w = 1000 * camera.aspect;
        camera.setViewOffset(w, 1000, x * w * 0.01, y * 10, w, 1000);
      }
      const d = Math.min(dt, 0.05);

      /* where the dog is, how it moves */
      let stride = 0;
      let limp = 0;
      let rest = 0;
      let wagSize: number;
      let wagRate = 7;
      let lookSide = 0;
      let nod = 0;
      let heading: number;
      let lie = false;
      const pos = new Vector3();
      // which place the dog is in: it only moves on while neither place is on screen
      const want = s < 1.12 ? 0 : s < 2.1 ? 1 : s < 3.3 ? 2 : 3;
      if (want !== zone) {
        camera.updateMatrixWorld();
        view.setFromProjectionMatrix(
          tmpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        const seen = (p: Vector3) => {
          if (!view.intersectsSphere(tmpS.set(p, 1.2))) return false;
          // behind the clinic walls it is out of sight too
          const far = camera.position.distanceTo(p);
          ray.set(
            camera.position,
            tmp
              .copy(p)
              .setY(p.y + 0.4)
              .sub(camera.position)
              .normalize(),
          );
          ray.far = far;
          return ray.intersectObjects(solid, true).length === 0;
        };
        const late = Math.abs(s - ([0, 1.12, 2.1, 3.3][Math.max(want, zone)] ?? 0)) > 0.4;
        if (late || (!seen(dog.group.position) && !seen(SPOTS[want] ?? PARK_B))) zone = want;
      }
      if (zone === 0) {
        // park: waits, runs after the ball, stumbles, holds the paw up
        const run = seg(s, 0.5, 0.9);
        pos.lerpVectors(PARK_A, PARK_B, run * run * (3 - 2 * run));
        // after the stumble it turns to face us, holding the sore paw up
        heading = lerp(
          Math.atan2(-(PARK_B.z - PARK_A.z), PARK_B.x - PARK_A.x),
          -2.89,
          seg(s, 0.92, 0.99),
        );
        stride = run > 0 && run < 1 ? 1 : 0;
        wagSize = run > 0 && run < 1 ? 0.6 : 0.35;
        const trip = bump(s, 0.84, 0.88, 0.9, 0.95);
        limp = seg(s, 0.92, 1.0);
        nod = trip * 0.6 + limp * 0.6;
        lookSide = limp * 0.25;
        wagSize *= 1 - limp * 0.7;
        pos.y = -trip * 0.04;
      } else if (zone === 1) {
        // on the examination table, favouring the paw until it is bandaged
        pos.copy(TABLE);
        heading = Math.PI / 2;
        // it keeps the bandaged paw a little lifted, so we see the gauze
        limp = 0.75;
        lookSide = -0.35;
        nod = 0.1;
        wagSize = 0.25;
        wagRate = 4;
      } else if (zone === 2) {
        // lying calmly on the operating table, the back under the drape, head up
        pos.copy(OR_TABLE);
        pos.x += pillow * 0.12;
        pos.y -= 0.27;
        heading = pillow > 0 ? 0 : Math.PI;
        lie = true;
        rest = 1;
        // head resting low, turned a little towards us
        lookSide = pillow > 0 ? -0.8 : 0.8;
        nod = 0.45;
        wagSize = 0;
      } else if (s < 4.45) {
        // garden: in through the gate, along the planter wall, then looks back at the pot
        const a = seg(s, 3.4, 3.66);
        const b = seg(s, 3.66, 3.86);
        if (b <= 0) {
          pos.lerpVectors(GATE, TURN, a);
          heading = Math.atan2(-(TURN.z - GATE.z), TURN.x - GATE.x);
        } else {
          pos.lerpVectors(TURN, STOP, b);
          heading = Math.PI;
        }
        stride = (a > 0 && a < 1) || (b > 0 && b < 1) ? 0.6 : 0;
        wagSize = s < 3.86 ? 0.9 : 0.3;
        wagRate = s < 3.86 ? 11 : 5;
        lookSide = seg(s, 3.86, 3.95) * 0.9;
        nod = seg(s, 3.86, 3.95) * 0.2;
      } else {
        // closing: trots back out onto the lawn
        const a = seg(s, 4.45, 4.95);
        pos.lerpVectors(STOP, LAWN, a);
        heading = Math.atan2(-(LAWN.z - STOP.z), LAWN.x - STOP.x);
        stride = a > 0 && a < 1 ? 0.8 : 0;
        wagSize = 0.6;
      }
      const moved = tmp.copy(pos).sub(lastX).length();
      if (moved < 0.5) phase += (moved / 0.95) * Math.PI * 2;
      lastX = pos.clone();
      wag += d * wagRate;
      dog.group.position.copy(pos);
      dog.group.rotation.set(0, heading, 0);
      dog.pose(d, { phase, stride, limp, rest, wag, wagSize, look: lookSide, nod });
      bandage.visible = s > 1.92 && s < 3.4;
      dogShadow.visible = !lie;
      dogShadow.position.set(pos.x, Math.max(pos.y, 0) + 0.008, pos.z);
      dogShadow.rotation.z = heading;
      drape.position.set(OR_TABLE.x - pillow * 0.1, OR_TABLE.y, OR_TABLE.z);
      drape.visible = lie;

      /* the ball: thrown in, bounces, rolls ahead of the dog and stops */
      const fly = seg(s, 0.45, 0.95);
      const bx = lerp(-12, 1.4, 1 - (1 - fly) ** 2);
      const hop = Math.abs(Math.sin(fly * Math.PI * 3)) * (1 - fly) * 1.4;
      ball.position.set(bx, 0.034 + hop, lerp(2.6, -0.5, fly));
      ball.rotation.z = -bx / 0.034;
      ball.visible = s < 1.6;

      /* the clinic: the vet's lamp, the operating lamp */
      const on = bump(s, 2.5, 2.7, 3.3, 3.45);
      lamp.intensity = on * 5;
      for (const m of lampFaces) m.emissiveIntensity = on * 0.7;

      /* the pot: the tail hooks it at 3.8, it tips off the wall and lands on its side */
      if (fallen) {
        const k = seg(s, 3.76, 3.84);
        const at = fallen.at;
        const g = fallen.g;
        if (k <= 0) {
          g.position.copy(at);
          g.rotation.set(0, 0, 0);
        } else {
          // tips over the front edge, drops 0.49 m, rolls a little
          g.position.set(at.x + k * 0.18, Math.max(0.17, at.y - 0.49 * k * k), at.z + k * 0.62);
          g.rotation.set(k * 1.48, k * 0.7, k * 0.24);
        }
        spill.visible = k >= 1;
        spill.position.set(at.x + 0.12, 0.045, at.z + 0.95);
        spill.rotation.y = 0.5;
      }

      /* light follows the action */
      if (s < 1.6) look.set(-3, 0, 0.5);
      else if (s < 3.45) look.copy(C);
      else if (s < 4.5) look.set(G.x + 1, 0, G.z - 1);
      else look.set(-10, 0, 0);
      aimSun(look);
    };
  });
};

export default init;
