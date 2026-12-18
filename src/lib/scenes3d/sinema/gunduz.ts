/**
 * Daylight layer of the realistic journeys (gercek-*): a photographed sky dome that also lights
 * the scene, a sun with soft shadows, props normalised from real models, people that can walk or
 * hold a pose, sea water and contact shadows. The night look lives in real.ts; this file never
 * changes it.
 */
import {
  AnimationMixer,
  BackSide,
  Box3,
  CanvasTexture,
  ClampToEdgeWrapping,
  DirectionalLight,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import type { Color } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { rng, type World } from './kit';
import { loadModel } from './real';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/* ------------------------------------------------------------------- sky */

export interface DaySky {
  dome: Mesh<SphereGeometry, MeshBasicMaterial>;
  /** Direction towards the sun painted in the photo (world space). */
  sun: Vector3;
  /** Warms or dims the sky photo (evening). */
  tint: (c: Color) => void;
}

/**
 * The upper half of a sky photo (equirectangular, horizon at the bottom row) on a dome. Once it
 * has loaded, the same dome lights the scene as an environment, so paint and glass reflect the
 * real sky. `turn` spins the dome; `sunU`/`sunV` say where the sun sits in the photo (0..1).
 */
export function daySky(
  world: World,
  url: string,
  o: { turn?: number; sunU: number; sunV: number; ground?: number; env?: number },
): DaySky {
  const tex = new TextureLoader().load(url, () => {
    // light from the photo: the dome plus a plain ground below the horizon
    const sc = new Scene();
    const d = new Mesh(dome.geometry, new MeshBasicMaterial({ map: tex, side: BackSide }));
    d.rotation.y = dome.rotation.y;
    sc.add(d);
    const ground = new Mesh(
      new SphereGeometry(300, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new MeshBasicMaterial({ color: o.ground ?? 0x6d665c, side: BackSide }),
    );
    sc.add(ground);
    const pmrem = new PMREMGenerator(world.renderer);
    world.scene.environment = pmrem.fromScene(sc, 0.02).texture;
    world.scene.environmentIntensity = o.env ?? 0.9;
    pmrem.dispose();
  });
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  // sphere v runs 0 (bottom) … 1 (top); the photo covers the upper half only
  tex.repeat.set(1, 2);
  tex.offset.set(0, -1);
  const dome = new Mesh(
    new SphereGeometry(360, 48, 24),
    new MeshBasicMaterial({ map: tex, side: BackSide, fog: false, depthWrite: false }),
  );
  dome.rotation.y = o.turn ?? 0;
  dome.renderOrder = -1;
  world.scene.add(dome);
  // where the photo's sun ends up: SphereGeometry puts u at (-cos 2πu, ·, sin 2πu)
  const el = o.sunV * (Math.PI / 2);
  const sun = new Vector3(
    -Math.cos(o.sunU * Math.PI * 2) * Math.cos(el),
    Math.sin(el),
    Math.sin(o.sunU * Math.PI * 2) * Math.cos(el),
  ).applyAxisAngle(new Vector3(0, 1, 0), o.turn ?? 0);
  return {
    dome,
    sun,
    tint(c) {
      dome.material.color.copy(c);
    },
  };
}

/** The sun: a directional light with soft shadows that follow `focus` (large screens). */
export function sunLight(world: World, dir: Vector3, shadows: boolean) {
  const light = new DirectionalLight(0xfff1dc, 2.6);
  const span = 26;
  if (shadows) {
    world.renderer.shadowMap.enabled = true;
    world.renderer.shadowMap.type = PCFShadowMap;
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    const c = light.shadow.camera;
    c.left = c.bottom = -span;
    c.right = c.top = span;
    c.near = 1;
    c.far = 220;
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.04;
  }
  world.scene.add(light, light.target);
  return {
    light,
    /** Keeps the shadowed area around what the camera looks at. */
    follow(focus: Vector3) {
      light.target.position.copy(focus);
      light.position.copy(focus).addScaledVector(dir, 110);
    },
  };
}

/** Lets every mesh below `root` cast and receive sun shadows. */
export function shade(root: Object3D, cast = true) {
  root.traverse((o) => {
    if (o instanceof Mesh || o instanceof InstancedMesh) {
      o.castShadow = cast;
      o.receiveShadow = true;
    }
  });
}

/* ---------------------------------------------------------------- props */

export interface Prop {
  /** Place and turn this; the model sits on y = 0, centred on x/z. */
  group: Group;
  /** The loaded model (inside `group`), after `ready`. */
  model: Group;
  ready: Promise<Group>;
}

/**
 * A real model scaled to a size in metres: `height`, or `length` of its longest side. The group
 * exists at once; the model drops in when its file arrives.
 */
export function prop(
  base: string,
  file: string,
  size: { height?: number; length?: number },
  shadows = true,
): Prop {
  const group = new Group();
  const model = new Group();
  group.add(model);
  const ready = loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = gltf.scene.clone(true);
    const box = new Box3().setFromObject(body);
    const s = box.getSize(new Vector3());
    const k = size.height
      ? size.height / (s.y || 1)
      : (size.length ?? 1) / (Math.max(s.x, s.y, s.z) || 1);
    body.scale.setScalar(k);
    const c = box.getCenter(new Vector3());
    body.position.set(-c.x * k, -box.min.y * k, -c.z * k);
    model.add(body);
    if (shadows) shade(body);
    return model;
  });
  return { group, model, ready };
}

/* --------------------------------------------------------------- people */

export interface Walker {
  /** Place and turn this; the person faces +x. */
  group: Group;
  /** Advance the walk by `dt` seconds at `speed` (1 = normal pace). */
  walk: (dt: number, speed: number) => void;
  /** Holds one frame of the cycle (seconds into the clip): a standing step. */
  hold: (time: number) => void;
  /** Length of the walk cycle in seconds (known once the file has loaded). */
  readonly duration: number;
}

/** A scanned person with a walk cycle (clone-safe: several can share one file). */
export function walker(base: string, file: string, height = 1.78, shadows = true): Walker {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  let clock = 0;
  let duration = 1;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = cloneSkinned(gltf.scene);
    const box = new Box3().setFromObject(body);
    body.scale.setScalar(height / (box.getSize(new Vector3()).y || 1));
    const inner = new Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        o.frustumCulled = false;
        o.castShadow = shadows;
      }
    });
    group.add(inner);
    const clip = gltf.animations[0];
    if (clip) {
      duration = clip.duration;
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
      mixer.setTime(clock);
    }
  });
  return {
    group,
    walk(dt, speed) {
      clock += dt * speed;
      mixer?.setTime(clock);
    },
    hold(time) {
      clock = time;
      mixer?.setTime(time);
    },
    get duration() {
      return duration;
    },
  };
}

/* -------------------------------------------------------------- contact */

let blobTex: CanvasTexture | null = null;
/** A soft dark patch where something touches the ground (phones have no shadow maps). */
export function blob(w: number, d: number, opacity = 0.5): Mesh {
  if (!blobTex) {
    const [c, g] = canvas(64, 64);
    if (g) {
      const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      r.addColorStop(0, 'rgba(0,0,0,1)');
      r.addColorStop(0.55, 'rgba(0,0,0,0.55)');
      r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    }
    blobTex = new CanvasTexture(c);
  }
  const m = new Mesh(
    new PlaneGeometry(w, d),
    new MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

/* ------------------------------------------------------------------ sea */

/** Wave relief drawn once: a tileable normal map from a sum of soft ripples. */
function waveNormals(seed = 3): CanvasTexture {
  const N = 256;
  const [c, g] = canvas(N, N);
  if (g) {
    const r = rng(seed);
    const waves = Array.from({ length: 14 }, () => ({
      kx: Math.round((r() - 0.5) * 12),
      ky: Math.round(2 + r() * 9),
      a: 0.4 + r(),
      p: r() * Math.PI * 2,
    }));
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let v = 0;
        for (const w of waves) v += w.a * Math.sin(((w.kx * x + w.ky * y) / N) * Math.PI * 2 + w.p);
        h[y * N + x] = v;
      }
    const img = g.createImageData(N, N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = (h[y * N + ((x + 1) % N)] ?? 0) - (h[y * N + ((x + N - 1) % N)] ?? 0);
        const dy = (h[((y + 1) % N) * N + x] ?? 0) - (h[((y + N - 1) % N) * N + x] ?? 0);
        const n = new Vector3(-dx * 0.35, -dy * 0.35, 1).normalize();
        const i = (y * N + x) * 4;
        img.data[i] = (n.x * 0.5 + 0.5) * 255;
        img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
        img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Open sea: glossy, sky-reflecting water whose ripples drift with time. */
export function sea(w: number, d: number) {
  const a = waveNormals(3);
  const mesh = new Mesh(
    new PlaneGeometry(w, d),
    new MeshStandardMaterial({
      color: 0x1f5a6e,
      roughness: 0.1,
      metalness: 0.15,
      normalMap: a,
      normalScale: new Vector2(0.55, 0.55),
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  a.repeat.set(w / 9, d / 9);
  return {
    mesh,
    update(t: number) {
      a.offset.set(t * 0.012, t * 0.02);
    },
  };
}
