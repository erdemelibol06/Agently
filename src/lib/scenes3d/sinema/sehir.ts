/**
 * Helpers for a whole realistic city seen from a drone (gercek-sehir): a photographed sky that
 * also lights the scene, instanced real trees, a crowd of real walking people, repainted cars,
 * soft contact shadows under buildings and one large shield over the city.
 */
import type { MeshStandardMaterial } from 'three';
import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  CanvasTexture,
  Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Euler,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type BufferGeometry,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { rng, type World } from './kit';
import { loadModel } from './real';

/* -------------------------------------------------------------------- sky */

/**
 * An equirectangular sky photo as background and as the light of every surface (image-based
 * lighting). `turn` spins the sky about the vertical axis so its sun sits where the scene wants.
 */
export function photoSky(world: World, url: string, turn: number, light = 1) {
  const { scene, renderer } = world;
  scene.backgroundRotation = new Euler(0, turn, 0);
  scene.environmentRotation = new Euler(0, turn, 0);
  scene.environmentIntensity = light;
  new TextureLoader().load(url, (tex) => {
    tex.mapping = EquirectangularReflectionMapping;
    tex.colorSpace = SRGBColorSpace;
    scene.background = tex;
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
  });
}

/**
 * Direction towards the sun of a sky photo: `u`, `v` are the sun's place in the image (0..1),
 * `turn` the same spin as `photoSky`. `lift` raises it a little (longer days, softer shadows).
 */
export function sunOf(u: number, v: number, turn: number, lift = 0): Vector3 {
  const phi = (u - 0.5) * Math.PI * 2;
  const el = (0.5 - v) * Math.PI + lift;
  const d = new Vector3(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el));
  return d.applyEuler(new Euler(0, turn, 0));
}

/* ------------------------------------------------------------------ trees */

/**
 * Many copies of one real model (a tree) drawn with instancing: one draw call per part of the
 * model, whatever the count. `at` holds [x, z, height, turn] per copy.
 */
export function grove(
  base: string,
  file: string,
  at: [number, number, number, number][],
  prep?: (m: MeshStandardMaterial) => void,
): Group {
  const group = new Group();
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    let top = 0;
    let bottom = Infinity;
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const g = o.geometry as BufferGeometry;
      g.computeBoundingBox();
      const b = g.boundingBox?.clone().applyMatrix4(o.matrixWorld);
      if (b) {
        top = Math.max(top, b.max.y);
        bottom = Math.min(bottom, b.min.y);
      }
    });
    const h = top - (Number.isFinite(bottom) ? bottom : 0) || 1;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mat = o.material as MeshStandardMaterial;
      prep?.(mat);
      const im = new InstancedMesh(o.geometry as BufferGeometry, mat, at.length);
      at.forEach(([x, z, size, turn], i) => {
        const k = size / h;
        q.setFromAxisAngle(up, turn);
        m.compose(new Vector3(x, -bottom * k, z), q, new Vector3(k, k, k));
        im.setMatrixAt(i, m.multiply(o.matrixWorld));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = true;
      im.receiveShadow = true;
      group.add(im);
    });
  });
  return group;
}

/* ----------------------------------------------------------------- people */

export interface Walker {
  group: Group;
  /** Advance the walk cycle; speed 0 holds the pose. */
  walk: (dt: number, speed: number) => void;
}

/**
 * Several copies of one animated model (a person, a dog), each with its own skeleton and walk
 * cycle. `height` is the standing height in metres; copies face +x. `shades` darken or tint the
 * clothes of each copy so a crowd is not one person repeated.
 */
export function walkers(
  base: string,
  file: string,
  height: number,
  shades: number[],
  length = false,
): Walker[] {
  const out = shades.map(() => ({ group: new Group(), mixer: null as AnimationMixer | null }));
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const clip = gltf.animations[0];
    out.forEach((w, i) => {
      const body = cloneSkinned(gltf.scene);
      body.updateMatrixWorld(true);
      const size = new Box3().setFromObject(body).getSize(new Vector3());
      // dogs are measured by their length, people by their height
      body.scale.setScalar(height / ((length ? size.z : size.y) || 1));
      const inner = new Group();
      inner.rotation.y = Math.PI / 2;
      inner.add(body);
      const tint = new Color(shades[i] ?? 0xffffff);
      body.traverse((o) => {
        if (o instanceof Mesh) {
          const m = (o.material as MeshStandardMaterial).clone();
          m.color.multiply(tint);
          o.material = m;
          o.frustumCulled = false;
          o.castShadow = true;
        }
      });
      w.group.add(inner);
      if (clip) {
        w.mixer = new AnimationMixer(body);
        const action = w.mixer.clipAction(clip);
        action.play();
        // copies do not step in time with each other
        action.time = (i * 0.37) % clip.duration;
      }
    });
  });
  return out.map((w) => ({
    group: w.group,
    walk(dt, speed) {
      w.mixer?.update(dt * speed);
    },
  }));
}

/* ------------------------------------------------------------------- cars */

/**
 * Gives a loaded car model a new paint colour. The paint of these models is a texture, so the
 * colour is swapped in the shader by brightness: dark trims stay dark, the paint takes the new
 * hue. Returns false while the model has not arrived yet (call again next frame).
 */
export function repaint(car: Object3D, color: number): boolean {
  let found = false;
  const tint = new Color(color);
  car.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    if (!(/body/i.test(o.name) || m.name.includes('Body'))) return;
    found = true;
    if (m.userData.paint) return;
    m.userData.paint = true;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPaint = { value: tint };
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'uniform vec3 uPaint;\nvoid main() {')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n' +
            'float paintL = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n' +
            'float paintS = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - ' +
            'min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));\n' +
            // only the coloured paint changes; greys (tyres, trims, chrome) keep theirs
            'diffuseColor.rgb = mix(diffuseColor.rgb, uPaint * (0.35 + 1.3 * paintL), ' +
            'smoothstep(0.08, 0.25, paintS));',
        );
    };
    m.needsUpdate = true;
  });
  return found;
}

/* ---------------------------------------------------------------- shadows */

let softTex: CanvasTexture | null = null;
/** A dark patch with soft edges, the ground darkening under and around a building or tree. */
function softPatch(): CanvasTexture {
  if (softTex) return softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.filter = 'blur(7px)';
    g.fillStyle = '#000';
    g.fillRect(12, 12, 40, 40);
  }
  softTex = new CanvasTexture(c);
  return softTex;
}

/**
 * Contact shadows: soft dark rectangles on the ground under each footprint [x, z, w, d], so
 * buildings stand on the ground even where no shadow map is drawn (phones).
 */
export function footShadows(spots: [number, number, number, number][], strength = 0.55) {
  const mat = new MeshBasicMaterial({
    map: softPatch(),
    transparent: true,
    opacity: strength,
    depthWrite: false,
    color: 0x000000,
    alphaMap: softPatch(),
  });
  const plane = new PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  const im = new InstancedMesh(plane, mat, spots.length);
  const m = new Matrix4();
  spots.forEach(([x, z, w, d], i) => {
    m.makeScale(w * 1.6, 1, d * 1.6).setPosition(x, 0.06, z);
    im.setMatrixAt(i, m);
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.renderOrder = -1;
  return im;
}

/* ----------------------------------------------------------------- shield */

/**
 * One large shield over the whole city: clear in the middle so the city stays readable, a
 * faint glowing rim at the edges and a thin line of light where it meets the ground.
 * `show(k)` grows it from nothing (0) to full (1).
 */
export function cityShield(radius: number, color: number) {
  const group = new Group();
  const uniforms = {
    uColor: { value: new Color(color) },
    uK: { value: 0 },
  };
  const dome = new Mesh(
    new SphereGeometry(radius, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: `
        varying vec3 vN;
        varying vec3 vView;
        varying float vY;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vView = normalize(cameraPosition - w.xyz);
          vY = position.y / ${radius.toFixed(1)};
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uK;
        varying vec3 vN;
        varying vec3 vView;
        varying float vY;
        void main() {
          float rim = 1.0 - abs(dot(normalize(vN), normalize(vView)));
          float a = pow(rim, 4.0) * 0.34 + 0.006;
          // a faint lattice of latitude lines, like a field
          float lat = smoothstep(0.985, 1.0, abs(sin(vY * 40.0)));
          a += lat * 0.035;
          gl_FragColor = vec4(uColor * a * uK, 1.0);
        }`,
    }),
  );
  group.add(dome);
  const ringMat = new MeshBasicMaterial({
    color: new Color(color).multiplyScalar(0.7),
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  // the ground line: the lowest sliver of the dome
  const band = new Mesh(
    new SphereGeometry(radius, 96, 2, 0, Math.PI * 2, Math.PI / 2 - 0.006, 0.006),
    ringMat,
  );
  group.add(band);
  group.visible = false;
  return {
    group,
    show(k: number) {
      group.visible = k > 0.001;
      uniforms.uK.value = k;
      ringMat.opacity = 0.7 * k;
      group.scale.setScalar(0.25 + 0.75 * Math.min(1, k * 1.2));
    },
  };
}

/* ------------------------------------------------------------------- misc */

/** Box-like UVs for a flat ground strip so its texture keeps real size (one tile = `tile` m). */
export function groundStrip(w: number, d: number, mat: Material, tile: number): Mesh {
  const geo = new PlaneGeometry(w, d);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * d) / tile);
  uv.needsUpdate = true;
  geo.rotateX(-Math.PI / 2);
  const m = new Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}

/** Positions scattered inside a rectangle, at least `gap` apart: [x, z] pairs. */
export function scatter(
  seed: number,
  n: number,
  rect: [x0: number, z0: number, x1: number, z1: number],
  gap: number,
  keep: (x: number, z: number) => boolean = () => true,
): [number, number][] {
  const r = rng(seed);
  const out: [number, number][] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const x = rect[0] + r() * (rect[2] - rect[0]);
    const z = rect[1] + r() * (rect[3] - rect[1]);
    if (!keep(x, z)) continue;
    if (out.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) continue;
    out.push([x, z]);
  }
  return out;
}
