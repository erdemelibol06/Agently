/**
 * Realistic layer of the "sinema" designs (gercek-*): real 3D models (glTF, meshopt + WebP),
 * photographed asphalt, wet reflections, glow (bloom) and detailed facades. The procedural kit
 * stays for particles, journeys and shields; this file adds what makes a night street look real.
 * Model and texture files live in public/deneyim/<id>/m and are listed in LICENSES.txt.
 */
import {
  AdditiveBlending,
  type AnimationClip,
  AnimationMixer,
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RepeatWrapping,
  SpotLight,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { track } from './loading';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { rng, type World } from './kit';

/* ----------------------------------------------------------------- loading */

/**
 * Folder of the design's models, next to its poster. Read from the page (not hard-coded) so
 * the same scene works on a site's root and in the template gallery under /t/<template>/.
 */
export function modelBase(stage: HTMLElement, id: string): string {
  const poster = stage.closest('[data-xp]')?.querySelector<HTMLImageElement>('img.cine__poster');
  const src = poster?.getAttribute('src');
  return src ? src.replace(/[^/]*$/, 'm') : `/deneyim/${id}/m`;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();
export function loadModel(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = track(loader.loadAsync(url));
    cache.set(url, p);
  }
  return p;
}

const texLoader = new TextureLoader();
export function loadTexture(url: string, repeat: number, color = true): Texture {
  let settle: () => void = () => undefined;
  void track(new Promise<void>((r) => (settle = r)));
  const t = texLoader.load(url, settle, undefined, settle);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------ the look */

/** Soft night reflections on paint and glass, without any image download. */
export function nightEnvironment(world: World, strength = 0.18) {
  const pmrem = new PMREMGenerator(world.renderer);
  world.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  world.scene.environmentIntensity = strength;
  pmrem.dispose();
}

/** Glow around lamps, lights and fire. Replaces the world's plain render. */
export function addBloom(world: World, strength = 0.9, radius = 0.55, threshold = 0.72) {
  const { renderer, scene, camera } = world;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(256, 256), strength, radius, threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const resize = world.resize;
  world.resize = (w, h) => {
    resize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  };
  world.render = () => {
    composer.render();
  };
  // slow device: plain render without the glow
  world.savers.push(() => {
    world.render = () => {
      renderer.render(scene, camera);
    };
    composer.dispose();
  });
  return bloom;
}

/** A mirror under the wet roads (large screens only: it renders the scene twice). */
export function addWetMirror(world: World, size: number) {
  const res = world.small ? 256 : 512;
  const m = new Reflector(new PlaneGeometry(size, size), {
    textureWidth: res,
    textureHeight: res,
    color: new Color(0x8c96a8),
  });
  // slow device: a coarser reflection first (glow goes after it)
  world.savers.unshift(() => {
    m.getRenderTarget().setSize(192, 192);
  });
  // still too slow: no reflection at all (it draws the whole scene a second time)
  world.savers.push(() => {
    m.visible = false;
  });
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.005;
  world.scene.add(m);
  return m;
}

/** Wet asphalt: photographed texture, glossy where water lies. */
export function asphalt(base: string, repeat: number, see: boolean): MeshStandardMaterial {
  return new MeshStandardMaterial({
    map: loadTexture(`${base}/asfalt.webp`, repeat),
    roughnessMap: loadTexture(`${base}/asfalt-p.webp`, repeat, false),
    normalMap: loadTexture(`${base}/asfalt-n.webp`, repeat, false),
    normalScale: new Vector2(0.6, 0.6),
    color: 0x6c707a,
    roughness: 0.55,
    metalness: 0.1,
    // with the mirror underneath, the road lets part of the reflection through
    transparent: see,
    opacity: see ? 0.88 : 1,
  });
}

/* ----------------------------------------------------------------- glow */

let glowTex: CanvasTexture | null = null;
function glowTexture(): CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.2, 'rgba(255,255,255,0.7)');
    r.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  glowTex = new CanvasTexture(c);
  return glowTex;
}

/** A soft light point (lamp, headlight, alarm): bloom turns it into a real glow. */
export function glow(color: number, size: number, strength = 3): Sprite {
  const s = new Sprite(
    new SpriteMaterial({
      map: glowTexture(),
      color: new Color(color).multiplyScalar(strength),
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: true,
    }),
  );
  s.scale.setScalar(size);
  return s;
}

/* ----------------------------------------------------------------- cars */

let shadowM: MeshBasicMaterial | null = null;
/** Soft dark patch under a car: it sits on the road instead of floating. */
function shadowMat(): MeshBasicMaterial {
  if (shadowM) return shadowM;
  const [c, g] = canvas(64, 64);
  if (g) {
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,0.92)');
    r.addColorStop(0.6, 'rgba(0,0,0,0.6)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  shadowM = new MeshBasicMaterial({
    map: new CanvasTexture(c),
    transparent: true,
    depthWrite: false,
  });
  return shadowM;
}

export interface RealCar {
  /** Place and turn this; the car faces +x. */
  group: Group;
  length: number;
  roll: (distance: number) => void;
  /** Hazard lights (amber, all four corners). */
  blink: (on: boolean) => void;
  /** Head and tail lights. */
  lights: (on: boolean, beam?: boolean) => void;
  /** 0 clean … 1 burnt out. */
  burn: (k: number) => void;
  /** 0 own paint … 1 flat grey: a car that a policy leaves out. */
  fade: (k: number) => void;
}

/** Which way each model's nose points in its file. */
const FRONT: Record<string, 1 | -1> = {
  sedan: 1,
  hatchback: -1,
  suv: 1,
  wagon: -1,
  compact: -1,
  minivan: 1,
  pickup: 1,
  spor: -1,
};

/**
 * A real car model. The group exists at once (so the scene can place it); the model drops in
 * when its file arrives. `beam` adds a headlight spot that lights the road ahead.
 */
export function realCar(base: string, model: string, beam = false): RealCar {
  const group = new Group();
  const inner = new Group();
  if ((FRONT[model] ?? 1) < 0) inner.rotation.y = Math.PI;
  group.add(inner);

  const wheels: { o: Object3D; q: Quaternion; axis: Vector3 }[] = [];
  let radius = 0.33;
  let spin = 0;
  const paint: { m: MeshStandardMaterial; c: Color; r: number; mt: number }[] = [];
  const fadeAmount = { value: 0 };
  const glass: Object3D[] = [];
  const head: Sprite[] = [];
  const tail: Sprite[] = [];
  const hazard: Sprite[] = [];
  const out = { length: 4.3 };
  const spot = beam ? new SpotLight(0xfff1d6, 0, 42, 0.42, 0.55, 1.4) : null;
  if (spot) {
    spot.position.set(1.8, 0.75, 0);
    spot.target.position.set(14, 0, 0);
    group.add(spot, spot.target);
  }
  let litOn = false;
  let beamOn = false;

  void loadModel(`${base}/${model}.glb`).then((gltf) => {
    const car = gltf.scene.clone(true);
    car.traverse((o) => {
      if (/^wheel\d$/.test(o.name)) {
        const axis = new Vector3(0, 0, 1);
        const p = o.parent;
        if (p) axis.applyQuaternion(p.quaternion.clone().invert());
        wheels.push({ o, q: o.quaternion.clone(), axis });
      }
      if (!(o instanceof Mesh)) return;
      const m = o.material as MeshStandardMaterial;
      if (m.transparent) {
        glass.push(o);
        return;
      }
      if (/body/i.test(o.name) || m.name.includes('Body')) {
        const own = m.clone();
        o.material = own;
        paint.push({ m: own, c: own.color.clone(), r: own.roughness, mt: own.metalness });
      }
    });
    inner.add(car);
    const box = new Box3().setFromObject(inner);
    const size = box.getSize(new Vector3());
    out.length = size.x;
    const w0 = wheels[0]?.o;
    if (w0) radius = new Box3().setFromObject(w0).getSize(new Vector3()).y / 2 || radius;
    const L = size.x / 2;
    const H = size.y;
    const W = size.z / 2;
    for (const z of [-W * 0.62, W * 0.62]) {
      const h = glow(0xfff3dc, 0.55, 2.2);
      h.position.set(L - 0.02, H * 0.46, z);
      const t = glow(0xff2a1a, 0.4, 2.4);
      t.position.set(-L + 0.02, H * 0.56, z);
      head.push(h);
      tail.push(t);
      group.add(h, t);
    }
    for (const [x, z] of [
      [L - 0.05, W * 0.85],
      [L - 0.05, -W * 0.85],
      [-L + 0.05, W * 0.85],
      [-L + 0.05, -W * 0.85],
    ] as const) {
      const a = glow(0xffa21a, 0.6, 3);
      a.position.set(x, H * 0.5, z);
      a.visible = false;
      hazard.push(a);
      group.add(a);
    }
    const shadow = new Mesh(new PlaneGeometry(size.x * 1.15, size.z * 1.25), shadowMat());
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.035;
    group.add(shadow);
    if (spot) spot.position.set(L, H * 0.46, 0);
    rig.lights(litOn, beamOn);
  });

  const rig: RealCar = {
    group,
    get length() {
      return out.length;
    },
    roll(d) {
      spin -= d / radius;
      for (const w of wheels) {
        w.o.quaternion.copy(w.q).multiply(new Quaternion().setFromAxisAngle(w.axis, spin));
      }
    },
    blink(on) {
      for (const h of hazard) h.visible = on;
    },
    lights(on, withBeam = false) {
      litOn = on;
      beamOn = withBeam;
      for (const h of head) h.visible = on;
      for (const t of tail) t.visible = on;
      if (spot) spot.intensity = on && withBeam ? 90 : 0;
    },
    burn(k) {
      const black = new Color(0x0e0d0c);
      for (const p of paint) {
        p.m.color.copy(p.c).lerp(black, k);
        p.m.roughness = p.r + (1 - p.r) * k;
        p.m.metalness = p.mt * (1 - k);
      }
      for (const g of glass) g.visible = k < 0.55;
      if (k > 0.3) rig.lights(false);
    },
    fade(k) {
      // the paint is a texture, so its colour is drained in the shader: a light, flat grey
      fadeAmount.value = k;
      for (const p of paint) {
        if (k > 0 && !p.m.userData.fades) {
          p.m.userData.fades = true;
          p.m.onBeforeCompile = (sh) => {
            sh.uniforms.uFade = fadeAmount;
            sh.fragmentShader = sh.fragmentShader
              .replace('void main() {', 'uniform float uFade;\nvoid main() {')
              .replace(
                '#include <map_fragment>',
                '#include <map_fragment>\n' +
                  'float fadeL = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n' +
                  'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3 + 0.45 * fadeL), uFade);',
              );
          };
          p.m.needsUpdate = true;
        }
        p.m.roughness = p.r + (0.9 - p.r) * k;
        p.m.metalness = p.mt * (1 - k);
      }
    },
  };
  return rig;
}

/* ---------------------------------------------------------------- people */

export interface RealPerson {
  group: Group;
  /** Advance the walk; speed 0 holds the pose. */
  walk: (dt: number, speed: number) => void;
}

/**
 * A scanned person with a walk cycle, about 1.78 m tall, facing +x; `shade` darkens the clothes.
 * `copy` gives this person its own copy of the model (skeleton included), for scenes that show
 * the same file more than once; without it a second person would take over the first one's model.
 */
export function realPerson(base: string, file: string, shade = 1, copy = false): RealPerson {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = copy ? cloneSkinned(gltf.scene) : gltf.scene;
    const box = new Box3().setFromObject(body);
    const h = box.getSize(new Vector3()).y || 1;
    body.scale.setScalar(1.78 / h);
    const inner = new Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        const m = (o.material as MeshStandardMaterial).clone();
        m.color.multiplyScalar(shade);
        o.material = m;
        o.frustumCulled = false;
      }
    });
    group.add(inner);
    const clip: AnimationClip | undefined = gltf.animations[0];
    if (clip) {
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
    }
  });
  return {
    group,
    walk(dt, speed) {
      mixer?.update(dt * speed);
    },
  };
}

/**
 * Like `realPerson`, but every call gets its own copy of the model (skeleton included), so a
 * scene can show several people from one file.
 */
export function realPersonCopy(base: string, file: string, shade = 1): RealPerson {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = cloneSkinned(gltf.scene);
    body.updateMatrixWorld(true);
    const box = new Box3().setFromObject(body);
    const h = box.getSize(new Vector3()).y || 1;
    body.scale.multiplyScalar(1.78 / h);
    const inner = new Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        const m = (o.material as MeshStandardMaterial).clone();
        m.color.multiplyScalar(shade);
        o.material = m;
        o.frustumCulled = false;
      }
    });
    group.add(inner);
    const clip: AnimationClip | undefined = gltf.animations[0];
    if (clip) {
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
    }
  });
  return {
    group,
    walk(dt, speed) {
      mixer?.update(dt * speed);
    },
  };
}

/* ------------------------------------------------------------- buildings */

interface Facade {
  map: CanvasTexture;
  glow: CanvasTexture;
  rough: CanvasTexture;
}

/** Wall colours of a few apartment and office blocks. */
const WALLS = [
  ['#7d756b', '#5f5850'],
  ['#8a8f96', '#6a6f76'],
  ['#6b5d52', '#54483f'],
  ['#9a9286', '#78716a'],
];

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/**
 * One storey-repeating facade (4 bays × 4 storeys, 12 m × 12 m): concrete with grain, window
 * frames, balconies on some styles, lit rooms with curtains and ceiling lamps.
 */
function makeFacade(style: number): Facade {
  const W = 256;
  const H = 256;
  const r = rng(40 + style);
  const [c1, g] = canvas(W, H);
  const [c2, e] = canvas(W, H);
  const [c3, q] = canvas(W, H);
  const [wall = '#7d756b', dark = '#5f5850'] = WALLS[style % WALLS.length] ?? [];
  if (g && e && q) {
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    // concrete grain
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + r() * 0.05})`;
      g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
    }
    e.fillStyle = '#000';
    e.fillRect(0, 0, W, H);
    q.fillStyle = '#e6e6e6';
    q.fillRect(0, 0, W, H);
    const bay = W / 4;
    const floor = H / 4;
    for (let f = 0; f < 4; f++) {
      const y0 = f * floor;
      // floor slab
      g.fillStyle = dark;
      g.fillRect(0, y0 + floor - 5, W, 5);
      for (let b = 0; b < 4; b++) {
        const x0 = b * bay;
        const wx = x0 + 9;
        const wy = y0 + 12;
        const ww = bay - 18;
        const wh = floor - 26;
        // frame and glass
        g.fillStyle = '#2a2b2e';
        g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        const glass = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
        glass.addColorStop(0, '#2c3a4c');
        glass.addColorStop(1, '#141a22');
        g.fillStyle = glass;
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = '#2a2b2e';
        g.fillRect(wx + ww / 2 - 1, wy, 2, wh);
        q.fillStyle = '#222';
        q.fillRect(wx, wy, ww, wh);
        if (style % 2 === 1) {
          // balcony rail
          g.fillStyle = 'rgba(30,30,32,0.9)';
          g.fillRect(wx - 4, wy + wh - 12, ww + 8, 3);
          for (let k = 0; k < ww + 8; k += 5) g.fillRect(wx - 4 + k, wy + wh - 12, 1, 14);
        }
        // a lit room behind the glass: warm or cool, curtains, a lamp
        if (r() < 0.42) {
          const warm = r() < 0.75;
          const room = e.createLinearGradient(0, wy, 0, wy + wh);
          room.addColorStop(0, warm ? '#ffd9a0' : '#d8e6ff');
          room.addColorStop(1, warm ? '#b86b28' : '#6c86b0');
          e.fillStyle = room;
          e.fillRect(wx, wy, ww, wh);
          if (r() < 0.6) {
            e.fillStyle = warm ? 'rgba(90,40,10,0.55)' : 'rgba(20,30,60,0.5)';
            const side = r() < 0.5;
            e.fillRect(side ? wx : wx + ww * 0.6, wy, ww * 0.4, wh);
          }
          e.fillStyle = 'rgba(255,255,255,0.9)';
          e.fillRect(wx + ww * (0.3 + r() * 0.4), wy + 2, 4, 2);
          e.fillStyle = '#000';
          e.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          g.fillStyle = 'rgba(0,0,0,0.6)';
          g.fillRect(wx, wy, ww, wh);
        }
      }
    }
  }
  const map = new CanvasTexture(c1);
  map.colorSpace = SRGBColorSpace;
  const glowMap = new CanvasTexture(c2);
  glowMap.colorSpace = SRGBColorSpace;
  const rough = new CanvasTexture(c3);
  for (const t of [map, glowMap, rough]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 4;
  }
  return { map, glow: glowMap, rough };
}

/** Shop fronts for the ground floor: lit glass, signs without names, shutters on some. */
function makeShops(): CanvasTexture[] {
  const W = 256;
  const H = 64;
  const r = rng(77);
  const [c1, g] = canvas(W, H);
  const [c2, e] = canvas(W, H);
  if (g && e) {
    g.fillStyle = '#3b3833';
    g.fillRect(0, 0, W, H);
    e.fillStyle = '#000';
    e.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) {
      const x = i * 64 + 4;
      g.fillStyle = '#1a1c20';
      g.fillRect(x, 18, 56, 44);
      if (r() < 0.25) {
        // closed: a grey roller shutter
        g.fillStyle = '#6d6f73';
        g.fillRect(x, 18, 56, 44);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        for (let y = 20; y < 62; y += 3) g.fillRect(x, y, 56, 1);
        continue;
      }
      const shop = e.createLinearGradient(0, 18, 0, 62);
      shop.addColorStop(0, '#fff4dc');
      shop.addColorStop(1, '#c98f4a');
      e.fillStyle = shop;
      e.fillRect(x, 18, 56, 44);
      e.fillStyle = 'rgba(0,0,0,0.35)';
      for (let k = 0; k < 3; k++) e.fillRect(x + 4 + k * 18, 40 + r() * 8, 12, 22);
      // nameless light-box sign
      e.fillStyle = ['#ff8a3d', '#9fd0ff', '#ffffff', '#7dffb0'][i] ?? '#fff';
      e.fillRect(x + 6, 4, 44, 8);
    }
  }
  return [c1, c2].map((c, i) => {
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    if (i === 0) t.anisotropy = 4;
    return t;
  });
}

let facades: Facade[] | null = null;
let shops: CanvasTexture[] | null = null;
const roofMat = new MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.9 });

/** Box UVs in metres / tile size, so every facade keeps its real scale. */
function scaleUvs(geo: BoxGeometry, w: number, h: number, d: number, tile: number) {
  const uv = geo.getAttribute('uv');
  // faces: +x, -x, +y, -y, +z, -z (4 vertices each)
  const span = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su = 1, sv = 1] = span[f] ?? [];
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * (su / tile), uv.getY(i) * (sv / tile));
    }
  }
  uv.needsUpdate = true;
}

/** An apartment or office block with lit windows and a row of shops at street level. */
export function building(w: number, h: number, d: number, style: number, shopFront = true): Group {
  facades ??= [0, 1, 2, 3].map(makeFacade);
  shops ??= makeShops();
  const f = facades[style % facades.length] ?? facades[0];
  const g = new Group();
  if (!f) return g;
  const base = shopFront ? 4.2 : 0;
  const upper = new BoxGeometry(w, h - base, d);
  scaleUvs(upper, w, h - base, d, 12);
  const wallMat = new MeshStandardMaterial({
    map: f.map,
    emissiveMap: f.glow,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    roughnessMap: f.rough,
    roughness: 1,
    metalness: 0.05,
  });
  const tower = new Mesh(upper, [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  tower.position.y = base + (h - base) / 2;
  g.add(tower);
  if (shopFront) {
    const [map = null, lit = null] = shops;
    const low = new BoxGeometry(w, base, d);
    scaleUvs(low, w, base, d, 1);
    const uv = low.getAttribute('uv');
    // one shop row per 16 m, the whole height
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 16, uv.getY(i) / base);
    uv.needsUpdate = true;
    const shopMat = new MeshStandardMaterial({
      map,
      emissiveMap: lit,
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.5,
    });
    const row = new Mesh(low, [shopMat, shopMat, roofMat, roofMat, shopMat, shopMat]);
    row.position.y = base / 2;
    g.add(row);
  }
  return g;
}

/* ---------------------------------------------------------- street props */

const steel = new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.45, metalness: 0.7 });

/** A street lamp facing +x: tapered pole, arm, LED head and its glow. */
export function streetLamp(): Group {
  const g = new Group();
  const pole = new Mesh(new CylinderGeometry(0.07, 0.13, 7.6, 10), steel);
  pole.position.y = 3.8;
  const arm = new Mesh(new BoxGeometry(1.7, 0.09, 0.09), steel);
  arm.position.set(0.8, 7.55, 0);
  const headBox = new Mesh(new BoxGeometry(0.75, 0.12, 0.32), steel);
  headBox.position.set(1.55, 7.5, 0);
  const lens = new Mesh(
    new BoxGeometry(0.6, 0.02, 0.24),
    new MeshStandardMaterial({ color: 0x000000, emissive: 0xffe3b0, emissiveIntensity: 6 }),
  );
  lens.position.set(1.55, 7.43, 0);
  const halo = glow(0xffd9a0, 2.4, 1.4);
  halo.position.set(1.55, 7.3, 0);
  g.add(pole, arm, headBox, lens, halo);
  return g;
}

/** A traffic light on a pole; `state` 0 red, 1 amber, 2 green. */
export function trafficLight(): { group: Group; set: (state: number) => void } {
  const g = new Group();
  const pole = new Mesh(new CylinderGeometry(0.06, 0.08, 3.4, 8), steel);
  pole.position.y = 1.7;
  const housing = new Mesh(
    new BoxGeometry(0.32, 0.95, 0.3),
    new MeshStandardMaterial({ color: 0x141518, roughness: 0.6 }),
  );
  housing.position.set(0, 3.7, 0);
  g.add(pole, housing);
  const colors = [0xff2a1a, 0xffb21a, 0x3cff7a];
  const lamps = colors.map((c, i) => {
    const s = glow(c, 0.55, 2.6);
    s.position.set(0.17, 4.0 - i * 0.3, 0);
    g.add(s);
    return s;
  });
  return {
    group: g,
    set(state) {
      lamps.forEach((l, i) => (l.visible = i === state));
    },
  };
}

/** Puddles: glossy dark patches on the road that catch the lamps. */
export function puddles(
  count: number,
  area: [x: number, z: number, w: number, d: number],
  seed = 5,
) {
  const r = rng(seed);
  const [c, g] = canvas(128, 128);
  if (g) {
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 62);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.7, '#bbb');
    grad.addColorStop(1, '#000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const alpha = new CanvasTexture(c);
  const m = new MeshStandardMaterial({
    color: 0x0b0d11,
    roughness: 0.04,
    metalness: 0.6,
    alphaMap: alpha,
    transparent: true,
    depthWrite: false,
  });
  const group = new Group();
  for (let i = 0; i < count; i++) {
    const p = new Mesh(new PlaneGeometry(1.5 + r() * 3.5, 0.8 + r() * 2.2), m);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = r() * Math.PI;
    p.position.set(area[0] + (r() - 0.5) * area[2], 0.025, area[1] + (r() - 0.5) * area[3]);
    group.add(p);
  }
  return group;
}

/** A surface shared by kerbs, pavements and concrete walls. */
export const concrete = (color = 0x4a4c50, rough = 0.85): Material =>
  new MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
