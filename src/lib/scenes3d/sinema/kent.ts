/**
 * Realistic city blocks for the gercek-* designs. Near buildings are assembled storey by storey
 * from a real modular apartment facade kit (Poly Haven, CC0: 3 m wall panels with real window
 * and door models, cornices, crowns), drawn with instancing so hundreds of panels cost a few
 * draw calls. Far buildings are light boxes wearing a texture baked once from the same kit.
 * Faces that no camera position can see are not built at all.
 */
import {
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { rng } from './kit';
import { loadModel, loadTexture } from './real';

export const PANEL = 3;
export const STOREY = 3;

/** Upper-floor window types of the kit. */
export const WINDOWS = ['centered_large_01', 'centered_small_01', 'centered_double_01'] as const;
export type WindowType = (typeof WINDOWS)[number];

/** Plaster tints (the kit's plaster is a warm render): cream, grey, white, terracotta, sand. */
const TINTS = [
  [1.0, 0.96, 0.86],
  [0.78, 0.8, 0.84],
  [1.08, 1.06, 1.04],
  [1.0, 0.78, 0.66],
  [0.95, 0.88, 0.74],
] as const;

export interface BuildingSpec {
  /** Centre of the footprint on the ground. */
  x: number;
  z: number;
  /** Footprint in panels along x and z (one panel is 3 m). */
  nx: number;
  nz: number;
  floors: number;
  style: number;
  /** Storeys left open at street level for the scene's own shop fronts (default 0). */
  base?: number;
  /** false: no dark body is added; the scene builds its own (e.g. to leave a room open). */
  core?: boolean;
  /** Flats on the street floor too: windows and a front door instead of shop fronts. */
  homes?: boolean;
  /** Windows the scene places itself, as [face, panel, storey] (see `panelAt`). */
  holes?: [number, number, number][];
}

/** Optional hooks of `city`: leave out kit pieces or lit rooms, and hear when the kit is in. */
export interface CityOptions {
  /** True drops that piece (e.g. a cornice that has fallen; the scene draws its own). */
  skip?: (name: string, m: Matrix4) => boolean;
  /** True drops the lit room behind a window (e.g. where the scene builds a real room). */
  skipRoom?: (m: Matrix4) => boolean;
  /** Called once the facades are built. */
  ready?: (group: Group) => void;
  /** Plaster colours that replace the default tints (same count is not needed). */
  tints?: readonly (readonly [number, number, number])[];
  /**
   * Last word on the kit's materials, after the night look is set and before far facades are
   * baked (e.g. daylight glass and plaster without the night glow).
   */
  look?: (mat: MeshStandardMaterial, kind: 'plaster' | 'glass' | 'other') => void;
  /**
   * Far blocks as one instanced mesh per baked facade (a few draw calls for thousands of blocks)
   * instead of one mesh each. `farTint` gives each block's colour (multiplies the bake) and
   * `farLit` the share of blocks whose windows light up (default 1).
   */
  instancedFar?: boolean;
  farTint?: (b: BuildingSpec, i: number) => readonly [number, number, number];
  farLit?: number;
}

type Tint = readonly [number, number, number];

export interface Piece {
  /** Kit node name, e.g. wall_window_centered_large_01. */
  name: string;
  /** Placement of the piece's own origin (panels span x -3..0 and face +z locally). */
  m: Matrix4;
  tint?: number;
}

export interface Room {
  /** Centre and size of a lit room behind a window, and its colour. */
  m: Matrix4;
  kind: number;
}

export interface Plan {
  pieces: Piece[];
  rooms: Room[];
}

/** Outward faces of a footprint: centre offset, normal and the yaw that turns +z onto it. */
function faces(b: BuildingSpec) {
  const W = (b.nx * PANEL) / 2;
  const D = (b.nz * PANEL) / 2;
  return [
    { n: [0, 1], yaw: 0, count: b.nx, start: [-W, D], step: [1, 0] },
    { n: [1, 0], yaw: Math.PI / 2, count: b.nz, start: [W, D], step: [0, -1] },
    { n: [0, -1], yaw: Math.PI, count: b.nx, start: [W, -D], step: [-1, 0] },
    { n: [-1, 0], yaw: -Math.PI / 2, count: b.nz, start: [-W, -D], step: [0, 1] },
  ] as const;
}

const UP = new Vector3(0, 1, 0);
function place(x: number, y: number, z: number, yaw: number, scale?: Vector3): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromAxisAngle(UP, yaw),
    scale ?? new Vector3(1, 1, 1),
  );
}

/**
 * Every kit piece and lit room of one building. `sees(x, z, nx, nz)` tells whether a face whose
 * centre is (x, z) with outward normal (nx, nz) can be seen from the camera's route.
 * `windowBox` gives each window type's opening (from the kit) to size the rooms behind glass.
 */
export function facadePlan(
  b: BuildingSpec,
  sees: (x: number, z: number, nx: number, nz: number) => boolean,
  windowBox: (t: WindowType) => { cx: number; cy: number; w: number; h: number },
): Plan {
  const r = rng(1000 + b.style * 31 + Math.round(b.x * 7 + b.z * 13));
  const type: WindowType = WINDOWS[b.style % WINDOWS.length] ?? 'centered_large_01';
  const tint = b.style % TINTS.length;
  const pieces: Piece[] = [];
  const rooms: Room[] = [];
  const top = b.floors * STOREY;
  const open = b.base ?? 0;
  const hole = (fi: number, i: number, k: number) =>
    b.holes?.some(([hf, hi, hk]) => hf === fi && hi === i && hk === k) ?? false;
  for (const [fi, f] of faces(b).entries()) {
    const [nx, nz] = f.n;
    const mid = [
      b.x + f.start[0] + (f.step[0] * f.count * PANEL) / 2,
      b.z + f.start[1] + (f.step[1] * f.count * PANEL) / 2,
    ];
    if (!sees(mid[0] ?? 0, mid[1] ?? 0, nx, nz)) continue;
    for (let i = 0; i < f.count; i++) {
      // the panel's local origin is its right edge (x = 0); it spans 3 m to the left
      const px = b.x + f.start[0] + f.step[0] * (i + 1) * PANEL;
      const pz = b.z + f.start[1] + f.step[1] * (i + 1) * PANEL;
      const door = i === Math.floor(f.count / 2) && f.count > 2;
      for (let k = open; k < b.floors; k++) {
        const y = k * STOREY;
        const m = place(px, y, pz, f.yaw);
        if (k === 0 && b.homes && door) {
          // the entrance of a block of flats
          pieces.push({ name: 'wall_door_centered_small_01', m, tint });
          pieces.push({ name: 'door_centered_small_01', m });
          continue;
        }
        if (k === 0 && !b.homes && open === 0) {
          // street level: shop windows and an entrance
          pieces.push({
            name: door ? 'wall_door_centered_large_01' : 'wall_window_centered_large_01',
            m,
            tint,
          });
          pieces.push({ name: door ? 'door_centered_large_01' : 'window_centered_large_01', m });
          if (!door && r() < 0.62)
            rooms.push({ m: roomAt(m, windowBox('centered_large_01')), kind: 3 });
          continue;
        }
        if (r() < 0.1) {
          pieces.push({ name: 'wall_standard_standard_01', m, tint });
          continue;
        }
        pieces.push({ name: `wall_window_${type}`, m, tint });
        if (hole(fi, i, k)) continue;
        pieces.push({ name: `window_${type}`, m });
        if (r() < 0.4) rooms.push({ m: roomAt(m, windowBox(type)), kind: Math.floor(r() * 3) });
      }
      // trims: plinth, a band at every floor line, the crown on top
      if (open === 0)
        pieces.push({ name: 'dado_standard_standard_01', m: place(px, 0, pz, f.yaw) });
      for (let k = Math.max(1, open); k < b.floors; k++)
        pieces.push({
          name: 'cornice_standard_standard_01',
          m: place(px, k * STOREY - 0.1, pz, f.yaw),
        });
      pieces.push({ name: 'crown_standard_standard_01', m: place(px, top, pz, f.yaw) });
    }
  }
  if (pieces.length) {
    const W = (b.nx * PANEL) / 2;
    const D = (b.nz * PANEL) / 2;
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const)
      pieces.push({ name: 'crown_pier_corner_01', m: place(b.x + sx * W, top, b.z + sz * D, 0) });
  }
  return { pieces, rooms };
}

/** Face 0 looks +z, 1 +x, 2 -z, 3 -x; panel `i` counts along the face, storey `k` from 0. */
export function panelAt(b: BuildingSpec, face: number, i: number, k: number): Matrix4 {
  const all = faces(b);
  const f = all[face] ?? all[0];
  return place(
    b.x + f.start[0] + f.step[0] * (i + 1) * PANEL,
    k * STOREY,
    b.z + f.start[1] + f.step[1] * (i + 1) * PANEL,
    f.yaw,
  );
}

/** Upper-floor window type of a building (`window_<type>` and `wall_window_<type>` pieces). */
export const windowOf = (b: BuildingSpec): WindowType =>
  WINDOWS[b.style % WINDOWS.length] ?? 'centered_large_01';

/**
 * One kit piece as its own object (not instanced), for a window the scene animates: placed by
 * `panelAt`, with the same night glass as the city once the kit has loaded.
 */
export async function kitPiece(base: string, name: string): Promise<Object3D | null> {
  const gltf = await loadModel(`${base}/bina.glb`);
  const node = gltf.scene.children.find((n) => n.name === name);
  if (!node) return null;
  return node.clone(true);
}

/** A lit room just behind the glass of a window panel placed by `m`. */
function roomAt(m: Matrix4, box: { cx: number; cy: number; w: number; h: number }): Matrix4 {
  const local = new Matrix4().compose(
    new Vector3(box.cx, box.cy, -0.22),
    new Quaternion(),
    new Vector3(box.w * 0.92, box.h * 0.92, 1),
  );
  return m.clone().multiply(local);
}

/* ------------------------------------------------------------------ rooms */

/** Interior light seen through a window: warm room, warm room with curtains, TV-blue room, shop. */
function roomTexture(kind: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 64);
    const [a, b] =
      kind === 2
        ? ['#cfe0ff', '#5a74a8']
        : kind === 3
          ? ['#fff6e2', '#d8a868']
          : ['#ffe2b0', '#a8642a'];
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 64);
    if (kind === 1) {
      g.fillStyle = 'rgba(120,50,20,0.65)';
      g.fillRect(0, 0, 10, 64);
      g.fillRect(22, 0, 10, 64);
    }
    if (kind === 3) {
      // shelves and goods in a shop window
      g.fillStyle = 'rgba(60,40,20,0.45)';
      for (let y = 18; y < 64; y += 14) g.fillRect(2, y, 28, 3);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------ city */

interface KitPart {
  geo: Mesh['geometry'];
  mat: MeshStandardMaterial;
  local: Matrix4;
  plaster: boolean;
}

/**
 * Splits every kit node into its meshes, with each mesh's transform in the kit's space. The
 * pieces sit at the kit origin; the node transforms hold the meshopt dequantisation (offset and
 * scale) and must be kept, or every panel shrinks to 2 m and leaves gaps.
 */
function kitParts(root: Object3D): Map<string, KitPart[]> {
  const out = new Map<string, KitPart[]>();
  // the pieces were moved to the origin before compression; what is left in each node's
  // transform is the offset and scale that decode its compressed (quantised) vertices
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  for (const node of root.children) {
    const parts: KitPart[] = [];
    node.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mat = o.material as MeshStandardMaterial;
      parts.push({
        geo: o.geometry as Mesh['geometry'],
        mat,
        local: inv.clone().multiply(o.matrixWorld),
        plaster: mat.name.includes('plaster'),
      });
    });
    out.set(node.name, parts);
  }
  return out;
}

/** Opening of each window type, measured on the kit's window models. */
function windowBoxes(parts: Map<string, KitPart[]>) {
  const boxes = new Map<string, { cx: number; cy: number; w: number; h: number }>();
  for (const t of WINDOWS) {
    const b = new Box3();
    for (const p of parts.get(`window_${t}`) ?? []) {
      p.geo.computeBoundingBox();
      if (p.geo.boundingBox) b.union(p.geo.boundingBox.clone().applyMatrix4(p.local));
    }
    if (b.isEmpty()) b.set(new Vector3(-2.2, 0.8, 0), new Vector3(-0.8, 2.6, 0));
    const s = b.getSize(new Vector3());
    const c = b.getCenter(new Vector3());
    boxes.set(t, { cx: c.x, cy: c.y, w: s.x, h: s.y });
  }
  return (t: WindowType) => boxes.get(t) ?? { cx: -1.5, cy: 1.6, w: 1.4, h: 1.8 };
}

/**
 * Builds the near blocks from the kit and the far blocks from a baked facade. Returns a group at
 * once (dark massing boxes appear immediately) and fills in the facades when the kit arrives.
 */
export function city(
  base: string,
  renderer: WebGLRenderer,
  near: BuildingSpec[],
  far: BuildingSpec[],
  sees: (x: number, z: number, nx: number, nz: number) => boolean,
  options: CityOptions = {},
): Group {
  const group = new Group();
  // the building bodies: dark inside, seen through unlit windows; flat roofs
  const core = new MeshStandardMaterial({ color: 0x101114, roughness: 1 });
  const roof = new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.95 });
  const coreBox = new BoxGeometry(1, 1, 1);
  for (const b of near) {
    if (b.core === false) continue;
    const w = b.nx * PANEL - 0.5;
    const d = b.nz * PANEL - 0.5;
    const y0 = (b.base ?? 0) * STOREY;
    const h = b.floors * STOREY - y0;
    const body = new Mesh(coreBox, [core, core, roof, core, core, core]);
    body.scale.set(w, h, d);
    body.position.set(b.x, y0 + h / 2, b.z);
    group.add(body);
  }
  void loadModel(`${base}/bina.glb`).then((gltf) => {
    const parts = kitParts(gltf.scene);
    const box = windowBoxes(parts);
    for (const list of parts.values())
      for (const p of list) {
        // the render catches a little of the street and sky glow at night
        if (p.plaster) {
          p.mat.emissive.set(0x3a3129);
          p.mat.emissiveIntensity = 0.3;
        }
        if (p.mat.transparent || p.mat.name.includes('glass')) {
          // night glass: dark and glossy, the room light shows through it
          p.mat.transparent = true;
          p.mat.opacity = 0.32;
          p.mat.color.set(0x1a2026);
          p.mat.roughness = 0.04;
          p.mat.metalness = 0.4;
          p.mat.depthWrite = false;
        }
      }
    if (options.look) {
      const seen = new Set<MeshStandardMaterial>();
      for (const list of parts.values())
        for (const p of list) {
          if (seen.has(p.mat)) continue;
          seen.add(p.mat);
          const glass = p.mat.transparent || p.mat.name.includes('glass');
          options.look(p.mat, p.plaster ? 'plaster' : glass ? 'glass' : 'other');
        }
    }
    const tints: readonly Tint[] = options.tints ?? TINTS;
    const plans = near.map((b) => facadePlan(b, sees, box));
    const { skip, skipRoom } = options;
    if (skip || skipRoom)
      for (const pl of plans) {
        if (skip) pl.pieces = pl.pieces.filter((p) => !skip(p.name, p.m));
        if (skipRoom) pl.rooms = pl.rooms.filter((r) => !skipRoom(r.m));
      }
    // one instanced mesh per kit mesh: a few dozen draw calls for the whole city
    const byName = new Map<string, Piece[]>();
    for (const pl of plans)
      for (const p of pl.pieces) {
        const l = byName.get(p.name);
        if (l) l.push(p);
        else byName.set(p.name, [p]);
      }
    const m = new Matrix4();
    const c = new Color();
    for (const [name, list] of byName) {
      for (const part of parts.get(name) ?? []) {
        const im = new InstancedMesh(part.geo, part.mat, list.length);
        list.forEach((p, i) => {
          im.setMatrixAt(i, m.copy(p.m).multiply(part.local));
          if (part.plaster) {
            const t = tints[(p.tint ?? 0) % tints.length] ?? TINTS[0];
            im.setColorAt(i, c.setRGB(t[0], t[1], t[2]));
          }
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        group.add(im);
      }
    }
    const quad = new PlaneGeometry(1, 1);
    for (let kind = 0; kind < 4; kind++) {
      const rooms = plans.flatMap((pl) => pl.rooms.filter((r) => r.kind === kind));
      if (!rooms.length) continue;
      const mat = new MeshBasicMaterial({
        map: roomTexture(kind),
        color: new Color(kind === 3 ? 2.2 : 1.6, kind === 3 ? 2.2 : 1.6, kind === 3 ? 2.2 : 1.6),
      });
      const im = new InstancedMesh(quad, mat, rooms.length);
      rooms.forEach((r, i) => im.setMatrixAt(i, r.m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
    if (options.instancedFar)
      for (const m of farInstances(
        far,
        (st) => bake(renderer, parts, box, st, options.tints),
        options,
      ))
        group.add(m);
    else
      for (const b of far)
        group.add(farBlock(b, bake(renderer, parts, box, b.style, options.tints)));
    options.ready?.(group);
  });
  return group;
}

/* ------------------------------------------------------------- far blocks */

interface Baked {
  map: Texture;
  glow: Texture;
}
const baked = new Map<string, Baked>();

/**
 * Renders a 4 × 3 panel patch of the kit once (lit for colour, then only the lit rooms) into
 * two textures that far buildings repeat. Same windows as the near blocks, a fraction of the cost.
 */
function bake(
  renderer: WebGLRenderer,
  parts: Map<string, KitPart[]>,
  box: (t: WindowType) => { cx: number; cy: number; w: number; h: number },
  style: number,
  custom?: readonly Tint[],
): Baked {
  const tints: readonly Tint[] = custom ?? TINTS;
  const key = style % (WINDOWS.length * TINTS.length);
  const id = custom ? `c${key}` : String(key);
  const hit = baked.get(id);
  if (hit) return hit;
  const spec: BuildingSpec = { x: 0, z: 0, nx: 4, nz: 4, floors: 4, style: key };
  const plan = facadePlan(spec, (_x, _z, nx, nz) => nz > 0 && nx === 0, box);
  const sc = new Scene();
  sc.add(new HemisphereLight(0xffffff, 0x444444, 1.6));
  const sun = new DirectionalLight(0xffffff, 1.4);
  sun.position.set(-3, 6, 10);
  sc.add(sun);
  const back = new Mesh(new PlaneGeometry(12, 12), new MeshBasicMaterial({ color: 0x0c0d10 }));
  back.position.set(0, 6, 6 - 0.3);
  sc.add(back);
  for (const p of plan.pieces) {
    if (p.name.startsWith('crown') || p.name.startsWith('dado')) continue;
    for (const part of parts.get(p.name) ?? []) {
      const mat = part.plaster ? part.mat.clone() : part.mat;
      if (part.plaster) {
        const t = tints[(p.tint ?? 0) % tints.length] ?? TINTS[0];
        mat.color.setRGB(t[0], t[1], t[2]);
      }
      const mesh = new Mesh(part.geo, mat);
      mesh.applyMatrix4(p.m.clone().multiply(part.local));
      sc.add(mesh);
    }
  }
  // the patch is the +z face (x -6..6), storeys 1..3 (y 3..12): skip the shop floor
  const cam = new OrthographicCamera(-6, 6, 12, 3, 0.1, 30);
  cam.position.set(0, 0, 20);
  const target = (w: number, h: number) => {
    const t = new WebGLRenderTarget(w, h);
    t.texture.wrapS = t.texture.wrapT = RepeatWrapping;
    return t;
  };
  const colour = target(512, 384);
  renderer.setRenderTarget(colour);
  renderer.render(sc, cam);
  // the rooms alone, on black
  const lit = new Scene();
  const quad = new PlaneGeometry(1, 1);
  for (const r of plan.rooms) {
    const q = new Mesh(quad, new MeshBasicMaterial({ map: roomTexture(r.kind) }));
    q.applyMatrix4(r.m);
    lit.add(q);
  }
  lit.background = new Color(0x000000);
  const glow = target(256, 192);
  renderer.setRenderTarget(glow);
  renderer.render(lit, cam);
  renderer.setRenderTarget(null);
  const out = { map: colour.texture, glow: glow.texture };
  baked.set(id, out);
  return out;
}

/** A far block: a box whose sides repeat the baked patch (12 m × 9 m), with a flat roof. */
function farBlock(b: BuildingSpec, tex: Baked): Mesh {
  const w = b.nx * PANEL;
  const d = b.nz * PANEL;
  const h = b.floors * STOREY;
  const geo = new BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv');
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
      uv.setXY(i, (uv.getX(i) * su) / 12, (uv.getY(i) * sv) / 9);
    }
  }
  uv.needsUpdate = true;
  const wall = new MeshStandardMaterial({
    map: tex.map,
    emissiveMap: tex.glow,
    emissive: 0xffffff,
    emissiveIntensity: 1.4,
    roughness: 0.9,
  });
  const top = new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.95 });
  const mesh = new Mesh(geo, [wall, wall, top, top, wall, wall]);
  mesh.position.set(b.x, h / 2, b.z);
  return mesh;
}

/**
 * Far blocks grouped by their baked facade: one instanced unit box per group, scaled per block.
 * The shader sizes the facade texture to each block (12 m × 9 m per repeat, like `farBlock`) and
 * lights the windows of only a share of the blocks.
 */
function farInstances(
  far: BuildingSpec[],
  bakeOf: (style: number) => Baked,
  options: CityOptions,
): InstancedMesh[] {
  const groups = new Map<Baked, BuildingSpec[]>();
  for (const b of far) {
    const t = bakeOf(b.style);
    const l = groups.get(t);
    if (l) l.push(b);
    else groups.set(t, [b]);
  }
  const share = (options.farLit ?? 1).toFixed(3);
  const unit = new BoxGeometry(1, 1, 1);
  const out: InstancedMesh[] = [];
  const m = new Matrix4();
  const c = new Color();
  let n = 0;
  for (const [tex, list] of groups) {
    const wall = new MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.glow,
      emissive: 0xffffff,
      emissiveIntensity: 1.4,
      roughness: 0.9,
    });
    wall.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLitK;')
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          #ifdef USE_INSTANCING
            vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz),
              length(instanceMatrix[2].xyz));
            vec2 span = abs(normal.x) > 0.5 ? sc.zy : (abs(normal.y) > 0.5 ? sc.xz : sc.xy);
            vec2 tuv = uv * span / vec2(12.0, 9.0);
            #ifdef USE_MAP
              vMapUv = tuv;
            #endif
            #ifdef USE_EMISSIVEMAP
              vEmissiveMapUv = tuv;
            #endif
            float hsh = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
            vLitK = hsh < ${share} ? 1.0 : 0.0;
          #else
            vLitK = 1.0;
          #endif`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLitK;')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vLitK;',
        );
    };
    wall.customProgramCacheKey = () => `far-instanced-${share}`;
    const top = new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.95 });
    const im = new InstancedMesh(unit, [wall, wall, top, top, wall, wall], list.length);
    list.forEach((b, i) => {
      const w = b.nx * PANEL;
      const d = b.nz * PANEL;
      const h = b.floors * STOREY;
      im.setMatrixAt(i, m.makeScale(w, h, d).setPosition(b.x, h / 2, b.z));
      if (options.farTint) {
        const t = options.farTint(b, n + i);
        im.setColorAt(i, c.setRGB(t[0], t[1], t[2]));
      }
    });
    n += list.length;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    out.push(im);
  }
  return out;
}

/* -------------------------------------------------------------- pavements */

/** Interlocking concrete pavers (the usual city pavement) with real texture and relief. */
export function pavers(base: string, w: number, d: number): MeshStandardMaterial {
  const t = (f: string, color = true) => {
    const tex = loadTexture(`${base}/${f}`, 1, color);
    tex.repeat.set(w / 2.2, d / 2.2);
    return tex;
  };
  return new MeshStandardMaterial({
    map: t('parke.webp'),
    normalMap: t('parke-n.webp', false),
    roughnessMap: t('parke-p.webp', false),
    color: 0x8d8a86,
    roughness: 0.75,
  });
}

/** Worn concrete for kerbs, walls and the underpass. */
export function worn(base: string, w: number, h: number, color = 0x9a9a98): MeshStandardMaterial {
  const t = (f: string, c = true) => {
    const tex = loadTexture(`${base}/${f}`, 1, c);
    tex.repeat.set(w / 3, h / 3);
    return tex;
  };
  return new MeshStandardMaterial({
    map: t('beton.webp'),
    normalMap: t('beton-n.webp', false),
    color,
    roughness: 0.85,
  });
}
