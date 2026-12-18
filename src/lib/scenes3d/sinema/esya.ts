/**
 * Goods and fittings for the realistic shop scenes (gercek-*): real product models dropped
 * into place at a given size, glass with cracks and holes, and procedural stock that real
 * shops are full of (book spines, folded textiles).
 */
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Path,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import { rng } from './kit';
import { loadModel } from './real';

export interface PropSize {
  /** Target height in metres … */
  h?: number;
  /** … or target width (largest horizontal side). */
  w?: number;
}

/** Runs once per file on the loaded model, before any copy is made (material tweaks). */
const prepared = new Set<string>();

/**
 * A real product model, scaled to `size`, standing on y = 0 and centred on x/z. The group
 * exists at once; the model drops in when its file arrives.
 */
export function prop(
  base: string,
  file: string,
  size: PropSize,
  prep?: (model: Object3D) => void,
): Group {
  const group = new Group();
  const url = `${base}/${file}.glb`;
  void loadModel(url).then((gltf) => {
    if (prep && !prepared.has(url)) {
      prepared.add(url);
      prep(gltf.scene);
    }
    const model = gltf.scene.clone(true);
    const box = new Box3().setFromObject(model);
    const s = box.getSize(new Vector3());
    const k = size.h ? size.h / (s.y || 1) : (size.w ?? 1) / (Math.max(s.x, s.z) || 1);
    model.scale.multiplyScalar(k);
    const c = box.getCenter(new Vector3());
    model.position.set(-c.x * k, -box.min.y * k, -c.z * k);
    group.add(model);
  });
  return group;
}

/* ------------------------------------------------------------------ surfaces */

const loader = new TextureLoader();
const images = new Map<string, { tex: Texture; ready: boolean; copies: Texture[] }>();

/** One download per file; every copy has its own repeat and updates when the image arrives. */
function tiled(url: string, color: boolean, rx: number, ry: number, turn: boolean): Texture {
  let e = images.get(url);
  if (!e) {
    const entry = {
      tex: loader.load(url, () => {
        onReady();
      }),
      ready: false,
      copies: [] as Texture[],
    };
    const onReady = () => {
      entry.ready = true;
      for (const c of entry.copies) c.needsUpdate = true;
    };
    images.set(url, entry);
    e = entry;
  }
  const c = e.tex.clone();
  c.wrapS = c.wrapT = RepeatWrapping;
  c.repeat.set(rx, ry);
  c.anisotropy = 4;
  if (turn) {
    c.center.set(0.5, 0.5);
    c.rotation = Math.PI / 2;
  }
  if (color) c.colorSpace = SRGBColorSpace;
  if (e.ready) c.needsUpdate = true;
  else e.copies.push(c);
  return c;
}

export interface SurfaceOptions {
  /** Colour map in the design's m/ folder, e.g. 'duvar' for m/duvar.webp. */
  map: string;
  /** Normal map, e.g. 'duvar-n'. */
  normal?: string;
  /** How often the image repeats across a face. */
  repeat: [number, number];
  color?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  /** Turn the image a quarter: wood grain along long boards. */
  turn?: boolean;
}

/** A photographed surface (plaster, tiles, wood, cloth) for walls, floors and furniture. */
export function surface(base: string, o: SurfaceOptions): MeshStandardMaterial {
  const [rx, ry] = o.repeat;
  const turn = o.turn ?? false;
  const m = new MeshStandardMaterial({
    map: tiled(`${base}/${o.map}.webp`, true, rx, ry, turn),
    color: o.color ?? 0xffffff,
    roughness: o.roughness ?? 0.8,
    metalness: o.metalness ?? 0,
  });
  if (o.normal) {
    m.normalMap = tiled(`${base}/${o.normal}.webp`, false, rx, ry, turn);
    const k = o.normalScale ?? 1;
    m.normalScale = new Vector2(k, k);
  }
  return m;
}

/* ------------------------------------------------------------------ glass */

/** Clear shop glass: faint tint, sharp reflections from the environment. */
export function shopGlass(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x6f878e,
    transparent: true,
    opacity: 0.1,
    // not too mirror-like: street lamps behind the viewer must not flare in it
    roughness: 0.28,
    metalness: 0.1,
    // the generic studio reflections would show up as bright patches on the panes
    envMapIntensity: 0.15,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** A pane of `w` × `h` with a jagged hole: what is left in the frame after a break. */
export function brokenPane(w: number, h: number, seed: number, mat: MeshStandardMaterial): Mesh {
  const r = rng(seed);
  const outer = new Shape();
  outer.moveTo(-w / 2, -h / 2);
  outer.lineTo(w / 2, -h / 2);
  outer.lineTo(w / 2, h / 2);
  outer.lineTo(-w / 2, h / 2);
  outer.lineTo(-w / 2, -h / 2);
  // the hole reaches almost to the frame: big sheets fall out, sharp teeth stay
  const hole = new Path();
  const n = 22;
  const edge: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const tooth = i % 2 === 0 ? 0.62 + r() * 0.25 : 0.86 + r() * 0.12;
    const x = Math.cos(a) * (w / 2) * tooth;
    const y = Math.sin(a) * (h / 2) * tooth;
    edge.push(new Vector3(x, y, 0.003));
    if (i === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  }
  hole.closePath();
  outer.holes.push(hole);
  const geo = new ShapeGeometry(outer);
  // UVs across the whole pane, so the crack lines spread over what is left of it
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  const pane = new Mesh(geo, mat);
  const lines = new Mesh(
    geo,
    new MeshBasicMaterial({
      map: crackTexture(seed, 2.4),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  lines.position.z = 0.002;
  pane.add(lines);
  // the broken edge catches the light: a bright jagged line around the hole
  pane.add(
    new LineLoop(
      new BufferGeometry().setFromPoints(edge),
      new LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.9 }),
    ),
  );
  return pane;
}

/** Crack lines spreading from one point, as a transparent overlay for a pane. */
export function crackTexture(seed = 41, width = 1.6): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(seed);
    g.strokeStyle = 'rgba(235,250,255,0.9)';
    g.lineWidth = width;
    for (let i = 0; i < 16; i++) {
      let x = 128;
      let y = 128;
      const a = (i / 16) * Math.PI * 2 + r() * 0.3;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += Math.cos(a + (r() - 0.5) * 0.7) * (10 + r() * 14);
        y += Math.sin(a + (r() - 0.5) * 0.7) * (10 + r() * 14);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    for (const rad of [10, 24, 44]) {
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const rr = rad * (0.85 + r() * 0.3);
        if (k === 0) g.moveTo(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr);
        else g.lineTo(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr);
      }
      g.stroke();
    }
  }
  return new CanvasTexture(c);
}

/**
 * A crack in plaster: one thin jagged line running diagonally from the top right corner
 * down to the left, with two short branches. Dark line, a lighter lip below it.
 */
export function wallCrackTexture(seed = 5): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    const r = rng(seed);
    const path = (x0: number, y0: number, dx: number, dy: number, steps: number) => {
      const pts: [number, number][] = [[x0, y0]];
      let x = x0;
      let y = y0;
      for (let k = 0; k < steps; k++) {
        x += dx * (0.6 + r() * 0.8) + (r() - 0.5) * 10;
        y += dy * (0.6 + r() * 0.8) + (r() - 0.5) * 10;
        pts.push([x, y]);
      }
      return pts;
    };
    const draw = (pts: [number, number][], width: number) => {
      for (const [style, off, wd] of [
        ['rgba(255,255,255,0.35)', 1.5, width],
        ['rgba(30,26,22,0.95)', 0, width],
      ] as const) {
        g.strokeStyle = style;
        g.lineWidth = wd;
        g.lineJoin = 'miter';
        g.beginPath();
        pts.forEach(([x, y], i) => {
          if (i === 0) g.moveTo(x, y + off);
          else g.lineTo(x, y + off);
        });
        g.stroke();
      }
    };
    const main = path(506, 4, -26, 13, 18);
    draw(main, 2.6);
    for (const at of [5, 11]) {
      const p = main[at];
      if (p) draw(path(p[0], p[1], -14 + r() * 8, 14, 4), 1.4);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * Broken glass lying on a floor: thin irregular slivers spread in a fan of `radius` around
 * (x, z), denser near the pane. Returns an instanced mesh; show it when the glass breaks.
 */
export function shards(
  count: number,
  x: number,
  z: number,
  radius: number,
  dir: number,
  seed: number,
): InstancedMesh {
  const r = rng(seed);
  const geo = new BoxGeometry(1, 0.006, 1);
  const m = new MeshStandardMaterial({
    color: 0xd8eef2,
    roughness: 0.05,
    metalness: 0.8,
    transparent: true,
    opacity: 0.55,
  });
  const im = new InstancedMesh(geo, m, count);
  const mx = new Matrix4();
  const q = new Quaternion();
  for (let i = 0; i < count; i++) {
    const d = radius * Math.pow(r(), 1.6);
    const a = (r() - 0.5) * Math.PI;
    const s = 0.03 + r() * 0.12;
    q.setFromAxisAngle(new Vector3(0, 1, 0), r() * Math.PI);
    mx.compose(
      new Vector3(x + Math.sin(a) * d, 0.004 + r() * 0.004, z + Math.cos(a) * d * dir),
      q,
      new Vector3(s, 1, s * (0.3 + r() * 0.8)),
    );
    im.setMatrixAt(i, mx);
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

/* ------------------------------------------------------------------ stock */

/** Book spines and paper edges: a band near the top and bottom, a title line. */
function spineTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#d9d9d9';
    g.fillRect(0, 0, 32, 128);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(0, 10, 32, 3);
    g.fillRect(0, 112, 32, 3);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(10, 30, 12, 52);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 34; y < 78; y += 6) g.fillRect(13, y, 6, 2);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const BOOK_COLORS = [
  0x1f3a5f, 0x8a1f24, 0xe8e2d0, 0x2e5e4e, 0xd9a43a, 0x3b3b3b, 0xf1f1ee, 0x6b3a6e, 0xc4552d,
  0x4f7cac, 0x1e1e22, 0xa8b8a0,
];

/**
 * Rows of books standing on shelves. `rows` lists shelf boards as [x0, x1, y, z, facing]:
 * the books stand from x0 to x1 on height y, spines towards +z (facing 1) or -z (facing -1).
 */
export function bookRows(rows: [number, number, number, number, number][], seed = 7): Group {
  const r = rng(seed);
  const list: Matrix4[] = [];
  const cols: Color[] = [];
  for (const [x0, x1, y, z, f] of rows) {
    let x = x0 + 0.01;
    while (x < x1 - 0.06) {
      const t = 0.022 + r() * 0.035;
      const h = 0.19 + r() * 0.11;
      const d = 0.15 + r() * 0.06;
      // now and then a book leans on its neighbour
      const lean = r() < 0.06 ? 0.18 : 0;
      list.push(
        new Matrix4().compose(
          new Vector3(x + t / 2, y + h / 2, z - (f * d) / 2),
          new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), lean),
          new Vector3(t, h, d),
        ),
      );
      cols.push(new Color(BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)] ?? 0x444444));
      x += t + 0.002 + (lean ? 0.04 : 0);
    }
  }
  const im = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshStandardMaterial({ map: spineTexture(), roughness: 0.7 }),
    list.length,
  );
  list.forEach((m, i) => {
    im.setMatrixAt(i, m);
    im.setColorAt(i, cols[i] ?? new Color(0x777777));
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  const g = new Group();
  g.add(im);
  return g;
}

/** Folded textiles (towels, throws) stacked on shelves: soft-edged slabs in calm colours. */
export function textileStacks(
  spots: [x: number, y: number, z: number, count: number][],
  seed = 9,
  cloth?: MeshStandardMaterial,
): Group {
  const r = rng(seed);
  const colors = [0xf2ede4, 0xd8c7ae, 0x9fb5c4, 0x6d8a96, 0xe3b9a8, 0xbfc7b4, 0x3e4a5a, 0xffffff];
  const list: Matrix4[] = [];
  const cols: Color[] = [];
  for (const [x, y, z, n] of spots) {
    const c = colors[Math.floor(r() * colors.length)] ?? 0xffffff;
    let yy = y;
    for (let i = 0; i < n; i++) {
      const h = 0.045 + r() * 0.015;
      list.push(
        new Matrix4().compose(
          new Vector3(x + (r() - 0.5) * 0.02, yy + h / 2, z + (r() - 0.5) * 0.02),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (r() - 0.5) * 0.06),
          new Vector3(0.36, h, 0.28),
        ),
      );
      // stacks are one colour; a different one now and then
      cols.push(new Color(r() < 0.15 ? (colors[Math.floor(r() * colors.length)] ?? c) : c));
      yy += h;
    }
  }
  const geo = new BoxGeometry(1, 1, 1);
  // soften the edges: pull the top and bottom faces in a little
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    p.setX(i, p.getX(i) * 0.98);
    p.setZ(i, p.getZ(i) * 0.98);
  }
  const im = new InstancedMesh(
    geo,
    cloth ?? new MeshStandardMaterial({ roughness: 0.95, color: 0xffffff }),
    list.length,
  );
  list.forEach((m, i) => {
    im.setMatrixAt(i, m);
    im.setColorAt(i, cols[i] ?? new Color(0xffffff));
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  const g = new Group();
  g.add(im);
  return g;
}

/** Backlit letters on a fascia: a generic word for the kind of shop, never a brand. */
export function signBoard(
  text: string,
  w: number,
  h: number,
  color = '#ffffff',
  bright = 1.25,
): Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, c.width, c.height);
    g.font = `600 ${Math.round(c.height * 0.62)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, c.width / 2, c.height * 0.54);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const m = new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
  m.color.setScalar(bright);
  return new Mesh(new PlaneGeometry(w, h), m);
}
