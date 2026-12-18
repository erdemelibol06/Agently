/**
 * DASK, realistic take ("Gerçek Fay") of the Fay Hattı story: a real street of apartment blocks
 * at night, built from the photographed facade kit. The ground starts to shake: the road
 * cracks, lamps and parked cars sway → the block shakes hard: diagonal cracks run between the
 * windows, plaster falls off the piers (the hollow clay blocks show) and a piece of the roof
 * crown breaks loose; every piece on the pavement comes from a visible gap, dust hangs in the
 * air → after the quake a gas flat in the next block catches fire → through a window: the
 * shaken flat, its bookcase leaning on the table, the TV on the floor; the belongings fade:
 * DASK covers the building only → dawn: the damage is repaired, the covered blocks get a cyan
 * outline. Nobody is in the street; nothing falls onto a car.
 * Stations: 0 opening, 1 the ground shakes, 2 the block shakes, 3 fire, 4 belongings, 5 end.
 */
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  DodecahedronGeometry,
  Euler,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  SphereGeometry,
  Sprite,
  type SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SceneInit } from '../core';
import {
  box,
  bump,
  flicker,
  Journey,
  type Key,
  lerp,
  makeFire,
  makeSparks,
  PointLight,
  rng,
  seg,
  Swarm,
} from '../sinema/kit';
import {
  addBloom,
  asphalt,
  glow,
  loadModel,
  loadTexture,
  modelBase,
  nightEnvironment,
  realCar,
  streetLamp,
} from '../sinema/real';
import { type BuildingSpec, city, pavers, worn } from '../sinema/kent';
import { cinema } from '../sinema/run';

const CYAN = 0x4fe0e8;
/** Pavement top: the blocks stand on it. */
const G = 0.16;
/** The street runs along x; the facades of the north row stand at z = −FRONT. */
const FRONT = 9.8;
const KERB = 5.15;

/** Night sky (and the same sky at dawn, faded in at the end). */
function sky(top: number, mid: number, low: number): Mesh<SphereGeometry, MeshBasicMaterial> {
  const g = new SphereGeometry(320, 24, 12);
  const pos = g.getAttribute('position');
  const a = new Color(top);
  const b = new Color(mid);
  const c0 = new Color(low);
  const c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 320;
    const col =
      y > 0.15
        ? b.clone().lerp(a, (y - 0.15) / 0.85)
        : c0.clone().lerp(b, Math.max(0, y + 0.1) / 0.25);
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
  return new Mesh(
    g,
    new MeshBasicMaterial({
      vertexColors: true,
      side: BackSide,
      fog: false,
      transparent: true,
      depthWrite: false,
    }),
  );
}

/**
 * The twelve edges of a box as thin glowing bars (a line is one pixel wide on most screens).
 * Fade it with `material.opacity`.
 */
function frame(
  w: number,
  h: number,
  d: number,
  t: number,
): Mesh<BufferGeometry, MeshBasicMaterial> {
  const parts: BufferGeometry[] = [];
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const g = new BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    parts.push(g);
  };
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      add(w + t, t, t, 0, (a * h) / 2, (b * d) / 2);
      add(t, h + t, t, (a * w) / 2, 0, (b * d) / 2);
      add(t, t, d + t, (a * w) / 2, (b * h) / 2, 0);
    }
  const m = new MeshBasicMaterial({
    color: new Color(CYAN).multiplyScalar(1.5),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  return new Mesh(mergeGeometries(parts), m);
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/* ------------------------------------------------------------------ cracks */

interface Crack {
  mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  /** 0 hidden … 1 fully open. */
  open: (k: number) => void;
}

/**
 * A crack painted into the wall: a thin gap (1–3 cm) of varying width, darkest in the middle,
 * a faint dirty shadow either side and small light chips along one edge. `path` lists the main
 * line in 0..1 of the plane (x right, y up); `stairs` makes it step like a crack that follows
 * mortar joints. It grows from its start: the distance along the line is kept in a second
 * texture and the shader hides what lies past the open length.
 */
function crack(
  w: number,
  h: number,
  path: [number, number][],
  seed: number,
  width: number,
  stairs = false,
): Crack {
  const PX = 200; // pixels per metre: 1 cm = 2 px
  const W = Math.round(Math.max(64, w * PX));
  const H = Math.round(Math.max(64, h * PX));
  const [cm, gm] = canvas(W, H);
  const [ca, ga] = canvas(W, H);
  const r = rng(seed);
  if (gm && ga) {
    ga.fillStyle = '#000';
    ga.fillRect(0, 0, W, H);
    // the line: short irregular steps between the given points (or stair steps)
    const pts: [number, number, number][] = [];
    let total = 0;
    const push = (x: number, y: number) => {
      const last = pts[pts.length - 1];
      if (last) total += Math.hypot(x - last[0], y - last[1]);
      pts.push([x, y, total]);
    };
    for (let i = 0; i < path.length - 1; i++) {
      const [ax = 0, ay = 0] = path[i] ?? [];
      const [bx = 0, by = 0] = path[i + 1] ?? [];
      const x0 = ax * W;
      const y0 = (1 - ay) * H;
      const x1 = bx * W;
      const y1 = (1 - by) * H;
      if (!i) push(x0, y0);
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.round(len / (stairs ? 26 + r() * 20 : 6)));
      for (let k = 1; k <= n; k++) {
        const f = k / n;
        const tx = x0 + (x1 - x0) * f;
        const ty = y0 + (y1 - y0) * f;
        if (stairs) {
          // along a bed joint, then down a head joint
          const [lx, ly] = pts[pts.length - 1] ?? [tx, ty, 0];
          if (r() < 0.35) {
            // here it cut straight through a block
            push((lx + tx) / 2 + (r() - 0.5) * 4, (ly + ty) / 2 + (r() - 0.5) * 4);
            push(tx + (r() - 0.5) * 3, ty + (r() - 0.5) * 3);
          } else {
            const cx = lx + (tx - lx) * (0.6 + r() * 0.6) + (r() - 0.5) * 6;
            const cy = ly + (r() - 0.5) * 5;
            for (const f2 of [0.35, 0.7, 1])
              push(lx + (cx - lx) * f2 + (r() - 0.5) * 3, ly + (cy - ly) * f2 + (r() - 0.5) * 3);
            for (const f2 of [0.5, 1])
              push(cx + (tx - cx) * f2 + (r() - 0.5) * 3, cy + (ty - cy) * f2 + (r() - 0.5) * 3);
          }
        } else push(tx + (r() - 0.5) * 4.5, ty + (r() - 0.5) * 4.5);
      }
    }
    // width varies slowly along the crack: widest in the middle, hairline at the tips
    const phase = r() * 6;
    const widthAt = (d: number) => {
      const f = d / Math.max(1, total);
      const body = Math.sin(Math.PI * Math.min(1, f * 1.05 + 0.02));
      const wobble = 0.75 + 0.25 * Math.sin(f * 17 + phase) * Math.sin(f * 7.3 + phase * 2);
      return Math.max(0.8, width * body * wobble);
    };
    const reveal = (d: number) => {
      const v = Math.round(255 * (1 - 0.96 * (d / Math.max(1, total))));
      return `rgb(${v},${v},${v})`;
    };
    const along = (
      list: [number, number, number][],
      lw: (d: number) => number,
      style: (d: number) => string,
      g: CanvasRenderingContext2D,
      dx = 0,
      dy = 0,
    ) => {
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (let i = 0; i < list.length - 1; i++) {
        const p0 = list[i];
        const p1 = list[i + 1];
        if (!p0 || !p1) continue;
        g.strokeStyle = style(p0[2]);
        g.lineWidth = lw(p0[2]);
        g.beginPath();
        g.moveTo(p0[0] + dx, p0[1] + dy);
        g.lineTo(p1[0] + dx, p1[1] + dy);
        g.stroke();
      }
    };
    // a few short hairline branches, no spider shapes
    const branches: [number, number, number][][] = [];
    for (let i = 6; i < pts.length - 6; i += 8 + Math.floor(r() * 10)) {
      if (r() > 0.3) continue;
      const p = pts[i];
      if (!p) continue;
      const list: [number, number, number][] = [p];
      let [x, y] = p;
      let ang = (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.8) + Math.PI / 2;
      for (let k = 0; k < 3 + Math.floor(r() * 4); k++) {
        ang += (r() - 0.5) * 0.6;
        x += Math.cos(ang) * 5;
        y += Math.sin(ang) * 5;
        list.push([x, y, p[2] + (k + 1) * 5]);
      }
      branches.push(list);
    }
    // the dirt and shadow the crack gathers, very faint
    along(
      pts,
      (d) => widthAt(d) * 3 + 4,
      () => 'rgba(40,34,28,0.2)',
      gm,
    );
    // chipped render: small light flakes along the upper edge, here and there
    along(
      pts,
      (d) => widthAt(d) * 0.9,
      (d) => (Math.sin(d * 0.21 + phase) > 0.55 ? 'rgba(236,230,216,0.55)' : 'rgba(0,0,0,0)'),
      gm,
      -1.2,
      -1.6,
    );
    // the gap: dark brown at its edges, near black in the middle
    along(pts, widthAt, () => 'rgba(48,40,32,0.95)', gm);
    along(
      pts,
      (d) => widthAt(d) * 0.45,
      () => 'rgba(12,10,8,1)',
      gm,
    );
    for (const b of branches) {
      along(
        b,
        () => 1.1,
        () => 'rgba(52,44,36,0.8)',
        gm,
      );
      along(
        b,
        () => 4,
        (d) => reveal(d),
        ga,
      );
    }
    along(
      pts,
      (d) => widthAt(d) * 3 + 4,
      (d) => reveal(d),
      ga,
    );
  }
  const map = new CanvasTexture(cm);
  map.colorSpace = SRGBColorSpace;
  const shown = new CanvasTexture(ca);
  const open = { value: 0 };
  const m = new MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = open;
    sh.uniforms.uShown = { value: shown };
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform float uOpen;\nuniform sampler2D uShown;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nif (texture2D(uShown, vMapUv).g < 1.0 - uOpen) discard;',
      );
  };
  const mesh = new Mesh(new PlaneGeometry(w, h), m);
  mesh.visible = false;
  return {
    mesh,
    open(k) {
      mesh.visible = k > 0.01;
      open.value = Math.min(1, Math.max(0, k * 1.02));
    },
  };
}

/* ---------------------------------------------------------- fallen plaster */

/**
 * Where the render came off: an organic patch a few centimetres deep, its upper edge in
 * shadow, the hollow clay blocks and mortar joints behind it, a thin grey band of cut render
 * around it. The photographed wall adds grain once it is in.
 */
function spall(
  base: string,
  w: number,
  h: number,
  seed: number,
): Mesh<PlaneGeometry, MeshStandardMaterial> {
  const PX = 320;
  // the canvas is a little larger than the patch: room for the render rim
  const W = Math.round(w * PX);
  const H = Math.round(h * PX);
  const [c, g] = canvas(W, H);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const m = new MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.4,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const mesh = new Mesh(new PlaneGeometry(w, h), m);
  const r = rng(seed);
  // an organic outline: a few slow bulges plus small breaks, never a circle or a star
  const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
  const pts: [number, number][] = [];
  const n = 72;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k =
      0.7 +
      0.14 * Math.sin(2 * a + (ph[0] ?? 0)) +
      0.09 * Math.sin(3 * a + (ph[1] ?? 0)) +
      0.05 * Math.sin(5 * a + (ph[2] ?? 0)) +
      0.025 * Math.sin(11 * a + (ph[3] ?? 0)) +
      (r() - 0.5) * 0.03;
    pts.push([W / 2 + Math.cos(a) * (W / 2 - 6) * k, H / 2 + Math.sin(a) * (H / 2 - 6) * k]);
  }
  const outline = (grow = 0) => {
    if (!g) return;
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const dx = x - W / 2;
      const dy = y - H / 2;
      const l = Math.hypot(dx, dy) || 1;
      const px = x + (dx / l) * grow;
      const py = y + (dy / l) * grow;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.closePath();
  };
  // hollow clay blocks in running bond, 30 × 20 cm, 1 cm joints; some faces broken open
  const bricks: [number, number, number, number, string, boolean][] = [];
  const bw = 0.3 * PX;
  const bh = 0.2 * PX;
  const j = 0.022 * PX;
  const oy = r() * bh;
  const ox = r() * bw;
  for (let row = -1; row * bh < H + bh; row++) {
    const off = (row % 2 ? bw / 2 : 0) + ox;
    for (let x = -off; x < W; x += bw) {
      const k = 0.72 + r() * 0.4;
      const col = `rgb(${Math.round(170 * k)},${Math.round(86 * k)},${Math.round(58 * k)})`;
      bricks.push([x + j / 2, row * bh - oy + j / 2, bw - j, bh - j, col, r() < 0.45]);
    }
  }
  const draw = (img?: HTMLImageElement) => {
    if (!g) return;
    g.clearRect(0, 0, W, H);
    // the cut render around the hole: a narrow, uneven grey band
    outline(4 + r() * 2);
    g.fillStyle = 'rgb(168,164,156)';
    g.fill();
    g.save();
    outline();
    g.clip();
    g.fillStyle = '#4c453e'; // mortar
    g.fillRect(0, 0, W, H);
    for (const [x, y, w2, h2, col, broken] of bricks) {
      g.fillStyle = col;
      g.fillRect(x, y, w2, h2);
      if (!broken) continue;
      // the face broke off: the hollow cells behind it
      g.fillStyle = 'rgba(26,14,8,0.92)';
      for (let i = 0; i < 4; i++)
        for (let k = 0; k < 2; k++)
          g.fillRect(
            x + 5 + (i * (w2 - 10)) / 4,
            y + 5 + (k * (h2 - 10)) / 2,
            (w2 - 10) / 4 - 4,
            (h2 - 10) / 2 - 4,
          );
    }
    // bits of render still stuck to the blocks
    g.fillStyle = 'rgba(150,146,138,0.85)';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.ellipse(r() * W, r() * H, 4 + r() * 10, 3 + r() * 6, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    if (img) {
      g.globalAlpha = 0.3;
      g.globalCompositeOperation = 'multiply';
      const s = (img.width / 2) * w * 0.5;
      g.drawImage(img, r() * (img.width - s), r() * (img.height - s), s, s * (h / w), 0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    // set into the wall: the upper edge throws a shadow on the blocks, the lower edge catches
    // a little light
    g.save();
    g.translate(0, 5);
    outline();
    g.lineWidth = 24;
    g.strokeStyle = 'rgba(14,10,6,0.62)';
    g.stroke();
    g.restore();
    outline();
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(20,14,10,0.45)';
    g.stroke();
    g.restore();
    // the broken edge of the render: thin, slightly darker line where it meets the hole
    outline(1);
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(90,84,76,0.8)';
    g.stroke();
    tex.needsUpdate = true;
  };
  draw();
  const img = new Image();
  img.onload = () => {
    draw(img);
  };
  img.src = `${base}/tugla.webp`;
  mesh.visible = false;
  return mesh;
}

/**
 * Plaster dust: soft grey puffs that hang in the air and slowly settle. Unlike the additive
 * particles of the kit it hides what is behind it a little, as real dust does.
 */
class Dust {
  readonly points: Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly list: { p: Vector3; v: Vector3; life: number; max: number }[] = [];
  constructor(
    readonly max: number,
    size: number,
  ) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 4));
    const [c, x] = canvas(64, 64);
    if (x) {
      const r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,0.7)');
      r.addColorStop(0.4, 'rgba(255,255,255,0.35)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = r;
      x.fillRect(0, 0, 64, 64);
    }
    this.points = new Points(
      g,
      new PointsMaterial({
        size,
        map: new CanvasTexture(c),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
  }
  burst(at: Vector3, n: number, spread: number) {
    for (let i = 0; i < n && this.list.length < this.max; i++)
      this.list.push({
        p: new Vector3(
          at.x + (Math.random() - 0.5) * spread,
          at.y + (Math.random() - 0.5) * spread * 0.6,
          at.z + Math.random() * spread * 0.4,
        ),
        v: new Vector3(
          (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.6) * 0.25,
          0.1 + Math.random() * 0.3,
        ),
        life: 0,
        max: 5 + Math.random() * 5,
      });
  }
  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      if (!d) continue;
      d.life += dt;
      if (d.life > d.max) {
        this.list.splice(i, 1);
        continue;
      }
      // drag, then a slow settling: dust drifts off the wall and sinks
      d.v.multiplyScalar(1 - dt * 0.5);
      d.v.y -= dt * 0.04;
      d.p.addScaledVector(d.v, dt);
    }
    for (let i = 0; i < this.max; i++) {
      const d = this.list[i];
      if (!d) {
        this.pos[i * 3 + 1] = -999;
        continue;
      }
      this.pos.set([d.p.x, d.p.y, d.p.z], i * 3);
      const age = d.life / d.max;
      // grey-brown and thin: a haze, never a cloud of balls
      const a = (age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85) * 0.2;
      this.col.set([0.27, 0.24, 0.2, a], i * 4);
    }
    const g = this.points.geometry;
    (g.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }
}

/** A piece that drops at a station (real time once released), tumbles and comes to rest. */
interface Drop {
  at: number;
  from: Vector3;
  v: Vector3;
  spin: Vector3;
  rest: Quaternion;
  land: Vector3;
  tau: number;
  landed: boolean;
}

/** Ballistic fall onto the pavement; returns the landing time. */
function fallTime(y0: number, vy: number, ground: number): number {
  const a = 4.9;
  return (vy + Math.sqrt(vy * vy + 4 * a * (y0 - ground))) / (2 * a);
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-dask');
  return cinema(env, { bg: 0x080a10, fog: [60, 210], exposure: 1.05, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    nightEnvironment(world, 0.16);
    addBloom(world, small ? 0.55 : 0.75, 0.45, 0.85);
    const night = sky(0x05070d, 0x111a2e, 0x2e2826);
    const dawn = sky(0x2a4a78, 0x7d98bc, 0xf0b08a);
    night.renderOrder = -2;
    dawn.renderOrder = -1;
    dawn.material.opacity = 0;
    scene.add(night, dawn);

    const moon = new DirectionalLight(0x8aa2d8, 0.35);
    moon.position.set(-60, 90, 40);
    const hemi = new HemisphereLight(0x52648c, 0x0b0a0a, 0.55);
    // the low dawn sun at the end
    const sun = new DirectionalLight(0xffc9a0, 0);
    sun.position.set(80, 25, 40);
    scene.add(moon, hemi, sun);

    /* ------------------------------------------------------------ street */
    const road = new Mesh(new PlaneGeometry(260, 260), asphalt(BASE, 34, false));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    scene.add(road);
    const paint = new MeshStandardMaterial({ color: 0xc9c5b8, roughness: 0.55 });
    for (let x = -120; x < 120; x += 6) scene.add(box(3, 0.02, 0.14, paint, x, 0.028, 0));
    const pw = FRONT - KERB + 0.3;
    const pave = pavers(BASE, 240, pw);
    const kerbM = worn(BASE, 240, 0.6, 0xa4a4a2);
    for (const z of [1, -1]) {
      scene.add(box(240, G, pw, pave, 0, G / 2, z * (KERB + pw / 2 - 0.15)));
      scene.add(box(240, 0.18, 0.3, kerbM, 0, 0.09, z * KERB));
    }

    /* ------------------------------------------------------------ camera */
    const KEYS: Key[] = [
      { at: 0, pos: [-30, 19, 30], look: [0, 5, -12] },
      { at: 0.5, pos: [-22, 6.5, 12], look: [-6, 2, -3] },
      { at: 1, pos: [-17.5, 4.4, 4.6], look: [-4, 0, -0.6] },
      { at: 1.5, pos: [-3, 2.6, 4.2], look: [1, 5.5, -10] },
      { at: 2, pos: [7.4, 1.6, 3.6], look: [3.6, 3.9, -10] },
      { at: 2.5, pos: [5, 4, 5], look: [10, 8, -10] },
      { at: 3, pos: [2, 3.4, 9], look: [11.5, 12, -10] },
      { at: 3.5, pos: [-3.3, 5.4, -5.4], look: [-3.3, 4.4, -13] },
      // through the window: the flat fills the frame
      { at: 3.75, pos: [-3.35, 5.6, -10.2], look: [-3.3, 3.3, -13.1] },
      { at: 4, pos: [-3.85, 5.55, -10.25], look: [-3.4, 3.35, -13.2] },
      { at: 4.5, pos: [-9, 13, 14], look: [0, 6, -12] },
      { at: 5, pos: [-18, 22, 32], look: [2, 7, -14] },
    ];
    if (small) {
      // a tall phone frame: from low and far back, the fallen pieces and the cracked first
      // floor sit together above the card; at the end look down past the low house
      KEYS[4] = { at: 2, pos: [3.4, 0.7, 9.3], look: [3.0, 0.2, -10] };
      KEYS[11] = { at: 5, pos: [-12, 27, 24], look: [1, 5, -13] };
    }
    const path = new Journey(KEYS);
    const route = KEYS.flatMap((k, n) => {
      const nx = KEYS[n + 1];
      const mid = nx
        ? [[(k.pos[0] + nx.pos[0]) / 2, (k.pos[1] + nx.pos[1]) / 2, (k.pos[2] + nx.pos[2]) / 2]]
        : [];
      return [k.pos, ...mid] as [number, number, number][];
    });
    const inTheWay = (x: number, z: number, w: number, d: number, h: number) =>
      route.some(
        ([px, py, pz]) =>
          Math.abs(px - x) < w / 2 + 4 && Math.abs(pz - z) < d / 2 + 4 && py < h + 4,
      );

    /* ------------------------------------------------------------ blocks */
    // the block that shakes (hero), the one where the fire starts, and the neighbour on the left
    const HERO: BuildingSpec = {
      x: 0,
      z: -(FRONT + 6),
      nx: 5,
      nz: 4,
      floors: 5,
      style: 0,
      core: false,
    };
    const FIRE: BuildingSpec = { x: 13.5, z: -(FRONT + 6), nx: 4, nz: 4, floors: 6, style: 1 };
    const LEFT: BuildingSpec = { x: -13.5, z: -(FRONT + 6), nx: 4, nz: 4, floors: 4, style: 3 };
    const near: BuildingSpec[] = [HERO, FIRE, LEFT];
    const far: BuildingSpec[] = [];
    const r = rng(17);
    let style = 4;
    const reach = small ? 40 : 56;
    for (const side of [-1, 1] as const) {
      // the north row continues past the three blocks; the south row faces it
      const runs: [number, number][] =
        side < 0
          ? [
              [19.5, 1],
              [-19.5, -1],
            ]
          : [
              [-3, -1],
              [-3, 1],
            ];
      for (const [start, dir] of runs) {
        let at = start;
        while (Math.abs(at) < 110) {
          const nw = 3 + Math.floor(r() * 3);
          const nd = 4;
          const w = nw * 3;
          const d = nd * 3;
          const cx = at + (dir * w) / 2;
          const cz = side * (FRONT + d / 2);
          // across from the damaged block: a low old house, so the last view over it is open
          const floors = side > 0 && Math.abs(cx) < 12 ? 2 : 4 + Math.floor(r() * 4);
          at += dir * w;
          if (r() < 0.12) {
            at += dir * 6; // a side street
            continue;
          }
          if (inTheWay(cx, cz, w, d, floors * 3)) {
            at += dir * 3;
            continue;
          }
          const spec = { x: cx, z: cz, nx: nw, nz: nd, floors, style: style++ };
          (Math.abs(cx) < reach ? near : far).push(spec);
        }
      }
      // taller blocks behind, seen over the roofs
      for (let k = -4; k <= 4; k++) {
        const x = k * 24 + (r() - 0.5) * 6;
        const z = side * (42 + r() * 12);
        if (!inTheWay(x, z, 18, 15, 36))
          far.push({ x, z, nx: 6, nz: 5, floors: 6 + Math.floor(r() * 4), style: style++ });
      }
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);

    // the open flat on the hero's first floor: two windows, x −7.25 … −1.55
    const ROOM = {
      x0: -7.25,
      x1: -1.55,
      y0: G + 3,
      y1: G + 6,
      z0: -(FRONT + 4.4),
      z1: -(FRONT + 0.25),
    };
    const inRoom = (p: Vector3) =>
      p.x > ROOM.x0 - 0.3 &&
      p.x < ROOM.x1 + 0.3 &&
      p.y > ROOM.y0 - G &&
      p.y < ROOM.y1 - G &&
      p.z > -FRONT - 1;
    // the burning flat: third floor of the fire block, second window from the left
    const FIRE_WIN = new Vector3(12, G + 9 + 1.15, -FRONT);
    const atFire = (p: Vector3) =>
      Math.abs(p.x - FIRE_WIN.x) < 1 &&
      Math.abs(p.y + G - FIRE_WIN.y) < 1.4 &&
      Math.abs(p.z + FRONT) < 1;
    // the crown piece that breaks loose: hero roof, fourth panel (x 1.5 … 4.5)
    const CROWN_X = 4.5;
    const lit: MeshBasicMaterial[] = [];
    // the kit's render is one warm terracotta; here its texture keeps only its light and dark
    // (grain, stains) and each block gets its own paint. Runs before city() reads the kit (same
    // file promise), so the baked far blocks match.
    void loadModel(`${BASE}/bina.glb`).then((gltf) => {
      const seen = new Set<MeshStandardMaterial>();
      gltf.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = o.material as MeshStandardMaterial;
        if (!m.name.includes('plaster') || seen.has(m)) return;
        seen.add(m);
        m.color.setRGB(1, 1, 1);
        const map = m.map;
        const img = map?.image as CanvasImageSource | undefined;
        if (!map || !img) return;
        const w = (img as { width: number }).width;
        const h = (img as { height: number }).height;
        const [c, g] = canvas(w, h);
        if (!g) return;
        g.drawImage(img, 0, 0);
        const data = g.getImageData(0, 0, w, h);
        const px = data.data;
        let sum = 0;
        for (let i = 0; i < px.length; i += 4)
          sum += 0.299 * (px[i] ?? 0) + 0.587 * (px[i + 1] ?? 0) + 0.114 * (px[i + 2] ?? 0);
        // the mean goes to a light render; the grain stays
        const k = 222 / Math.max(1, sum / (px.length / 4));
        for (let i = 0; i < px.length; i += 4) {
          const l = 0.299 * (px[i] ?? 0) + 0.587 * (px[i + 1] ?? 0) + 0.114 * (px[i + 2] ?? 0);
          const v = Math.min(255, l * k);
          px[i] = px[i + 1] = px[i + 2] = v;
        }
        g.putImageData(data, 0, 0);
        const grey = map.clone();
        grey.image = c;
        grey.needsUpdate = true;
        m.map = grey;
      });
    });
    const tmp = new Vector3();
    const blocks = city(BASE, world.renderer, near, far, sees, {
      // cream, grey, white, terracotta, sand: the paints of an ordinary Turkish street
      tints: [
        [0.86, 0.79, 0.64],
        [0.6, 0.62, 0.64],
        [0.9, 0.9, 0.88],
        [0.74, 0.44, 0.32],
        [0.8, 0.68, 0.5],
      ],
      skip: (name, m) =>
        name === 'crown_standard_standard_01' &&
        Math.abs(tmp.setFromMatrixPosition(m).x - CROWN_X) < 0.1 &&
        Math.abs(tmp.z + FRONT) < 0.1 &&
        Math.abs(tmp.y - HERO.floors * 3) < 0.1,
      skipRoom: (m) => {
        tmp.setFromMatrixPosition(m);
        return inRoom(tmp) || atFire(tmp);
      },
      ready: (g) => {
        g.traverse((o) => {
          if (!(o instanceof InstancedMesh)) return;
          if (o.material instanceof MeshBasicMaterial) lit.push(o.material);
          else if ((o.material as MeshStandardMaterial).name.includes('plaster')) {
            (o.material as MeshStandardMaterial).emissive.set(0x2c2e33);
            (o.material as MeshStandardMaterial).emissiveIntensity = 0.12;
          }
        });
      },
    });
    blocks.position.y = G;
    scene.add(blocks);

    // the hero's dark body, built around the open flat
    const coreM = new MeshStandardMaterial({ color: 0x101114, roughness: 1 });
    const hx0 = -7.25;
    const hx1 = 7.25;
    const hz0 = -(FRONT + 11.75);
    const hz1 = -(FRONT + 0.25);
    const top = G + HERO.floors * 3;
    const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
      scene.add(box(x1 - x0, y1 - y0, z1 - z0, coreM, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    slab(hx0, hx1, G, ROOM.y0, hz0, hz1);
    slab(hx0, hx1, ROOM.y1, top - 0.02, hz0, hz1);
    slab(ROOM.x1, hx1, ROOM.y0, ROOM.y1, hz0, hz1);
    slab(hx0, ROOM.x1, ROOM.y0, ROOM.y1, hz0, ROOM.z0);
    scene.add(
      box(
        hx1 - hx0,
        0.04,
        hz1 - hz0,
        new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.95 }),
        0,
        top,
        (hz0 + hz1) / 2,
      ),
    );

    /* ------------------------------------------------------------ lamps */
    const lamps: Group[] = [];
    const lampGlows: SpriteMaterial[] = [];
    const lampLights: PointLight[] = [];
    for (const [x, z] of [
      [-22, KERB + 0.5],
      [-4, KERB + 0.5],
      [14, KERB + 0.5],
      [32, KERB + 0.5],
      [-28, -KERB - 0.5],
      [-11, -KERB - 0.5],
      [24, -KERB - 0.5],
      [-46, -KERB - 0.5],
      [44, -KERB - 0.5],
      [-40, KERB + 0.5],
      [50, KERB + 0.5],
    ] as const) {
      const l = streetLamp();
      l.position.set(x, G, z);
      l.rotation.y = z > 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(l);
      lamps.push(l);
      // white LED heads, as in most city streets now
      l.traverse((o) => {
        if (o instanceof Sprite) {
          o.material.color.set(0xfff3e6).multiplyScalar(1.3);
          lampGlows.push(o.material);
        } else if (o instanceof Mesh && (o.material as MeshStandardMaterial).emissiveIntensity > 1)
          (o.material as MeshStandardMaterial).emissive.set(0xfff6ee);
      });
      if (Math.abs(x) < 24) {
        const p = new PointLight(0xfff0e0, 55, 28, 1.6);
        p.position.set(1.5, 7.2, 0);
        l.add(p);
        lampLights.push(p);
      }
    }

    /* ------------------------------------------------------------ parked cars */
    const MODELS = {
      sedan: () => realCar(BASE, 'sedan'),
      hatchback: () => realCar(BASE, 'hatchback'),
      minivan: () => realCar(BASE, 'minivan'),
    };
    // everyday paint: white, graphite, navy, silver, dark red
    const PAINT = [0xdcdcd8, 0x2a2d33, 0x1c2c44, 0x8e9196, 0x5e1a18];
    // none stands under the damaged facade: debris never lands on a car
    const cars = (
      [
        ['sedan', -24, 3.6, 0],
        ['hatchback', -16.5, -3.6, Math.PI],
        ['minivan', 22, -3.6, Math.PI],
        ['sedan', 30, 3.6, 0],
        ['minivan', 40, 3.6, 0],
      ] as const
    ).map(([m, x, z, ry], i) => {
      const c = MODELS[m]();
      c.group.position.set(x, 0, z);
      c.group.rotation.y = ry;
      scene.add(c.group);
      return { c, x, z, ry, paint: PAINT[i % PAINT.length] ?? 0xffffff, done: false };
    });

    /* ------------------------------------------------------------ road crack */
    const roadCrack = crack(
      4,
      11,
      [
        [0.3, 0],
        [0.45, 0.22],
        [0.38, 0.45],
        [0.6, 0.7],
        [0.52, 1],
      ],
      7,
      26,
    );
    roadCrack.mesh.rotation.x = -Math.PI / 2;
    roadCrack.mesh.rotation.z = 1.3;
    // above the lane paint: the crack cuts through the dashes too
    roadCrack.mesh.position.set(-6.5, 0.045, 0.6);
    scene.add(roadCrack.mesh);

    /* ------------------------------------------------------------ facade damage */
    const fz = -FRONT + 0.015;
    // shear cracks: diagonals and Xs across the piers, cracks from window corners; p is the
    // crack line in 0..1 of the patch, `at` the station where it opens
    // a few long cracks: a shear X on the most loaded pier, single diagonals on the others, a
    // stepped crack through the band under the second-floor windows. [x, y, w, h] of the patch,
    // p the line in 0..1 of it, `at` the station where it opens, `st` stepped.
    const facadeCracks = [
      {
        x: 1.5,
        y: 6.0,
        w: 1.05,
        h: 5.6,
        seed: 11,
        at: 1.45,
        st: true,
        p: [0.06, 0.02, 0.3, 0.2, 0.5, 0.45, 0.62, 0.62, 0.8, 0.8, 0.94, 0.98],
      },
      {
        x: 1.5,
        y: 4.55,
        w: 1.05,
        h: 2.5,
        seed: 12,
        at: 1.52,
        st: false,
        p: [0.94, 0.04, 0.6, 0.4, 0.42, 0.62, 0.06, 0.96],
      },
      {
        x: 4.5,
        y: 4.55,
        w: 1.05,
        h: 2.5,
        seed: 13,
        at: 1.56,
        st: true,
        p: [0.1, 0.96, 0.4, 0.62, 0.6, 0.38, 0.9, 0.04],
      },
      {
        x: 3.85,
        y: 6.1,
        w: 3.1,
        h: 0.6,
        seed: 14,
        at: 1.62,
        st: true,
        p: [0, 0.25, 0.35, 0.5, 0.68, 0.42, 1, 0.8],
      },
      {
        x: -1.5,
        y: 7.55,
        w: 1.05,
        h: 2.5,
        seed: 15,
        at: 1.66,
        st: false,
        p: [0.88, 0.95, 0.55, 0.55, 0.38, 0.35, 0.12, 0.05],
      },
      {
        x: 4.5,
        y: 10.55,
        w: 1.0,
        h: 2.2,
        seed: 16,
        at: 1.72,
        st: false,
        p: [0.2, 0.95, 0.5, 0.5, 0.75, 0.08],
      },
      // the neighbours do not escape either
      {
        x: -10.5,
        y: 4.6,
        w: 1,
        h: 2.3,
        seed: 31,
        at: 1.7,
        st: false,
        p: [0.2, 0.95, 0.5, 0.5, 0.75, 0.1],
      },
      {
        x: 10.5,
        y: 4.6,
        w: 1,
        h: 2.2,
        seed: 32,
        at: 1.8,
        st: true,
        p: [0.3, 0.9, 0.55, 0.45, 0.7, 0.08],
      },
      {
        x: 16.5,
        y: 13.6,
        w: 1,
        h: 2.4,
        seed: 33,
        at: 1.75,
        st: false,
        p: [0.8, 0.9, 0.45, 0.5, 0.25, 0.1],
      },
    ].map(({ x, y, w, h, seed, at, st, p }) => {
      const line: [number, number][] = [];
      for (let i = 0; i + 1 < p.length; i += 2) line.push([p[i] ?? 0, p[i + 1] ?? 0]);
      const c = crack(w, h, line, seed, x === 1.5 || x === 4.5 ? 7 : 5.5, st);
      c.mesh.position.set(x, G + y, fz);
      scene.add(c.mesh);
      return { c, at };
    });

    // where the render comes off: where the X cracks cross, and at the corner; [x, y, w, h, seed, s]
    const patches = (
      [
        [1.5, 4.6, 0.8, 0.9, 41, 1.52],
        [4.5, 4.3, 0.6, 0.66, 42, 1.58],
        [3.55, 6.1, 0.7, 0.4, 43, 1.64],
      ] as const
    ).map(([x, y, w, h, seed, at]) => {
      const m = spall(BASE, w, h, seed);
      m.position.set(x, G + y, fz + 0.004);
      scene.add(m);
      return { m, x, y: G + y, w, h, at };
    });

    /* ------------------------------------------------------------ debris */
    const plasterCol = new Color(0xd8ccb2);
    const drops: Drop[] = [];
    const dr = rng(51);
    const restQ = () =>
      new Quaternion().setFromEuler(
        new Euler((dr() - 0.5) * 0.5, dr() * Math.PI * 2, (dr() - 0.5) * 0.5),
      );
    // the render pieces: as many as the gap they left (about 60 per m²)
    const chunkScale: Vector3[] = [];
    for (const p of patches) {
      const n = Math.round(p.w * p.h * 60);
      for (let i = 0; i < n; i++) {
        const from = new Vector3(
          p.x + (dr() - 0.5) * p.w * 0.8,
          p.y + (dr() - 0.5) * p.h * 0.8,
          fz + 0.05,
        );
        const v = new Vector3((dr() - 0.5) * 0.8, dr() * 0.6, 0.4 + dr() * 1.2);
        const tl = fallTime(from.y, v.y, G);
        drops.push({
          at: p.at + dr() * 0.06,
          from,
          v,
          spin: new Vector3(dr() - 0.5, dr() - 0.5, dr() - 0.5).multiplyScalar(14),
          rest: restQ(),
          land: new Vector3(
            from.x + v.x * tl * 0.9,
            G + 0.02,
            Math.min(-6.2, from.z + v.z * tl * 0.9),
          ),
          tau: 0,
          landed: false,
        });
        const s = 0.06 + dr() * 0.12;
        chunkScale.push(new Vector3(s * (0.8 + dr() * 0.6), 0.025 + dr() * 0.025, s));
      }
    }
    // the broken crown: two large halves and the bits that broke off on impact
    const crownAt = 1.62;
    const crownFrom = new Vector3(CROWN_X - 1.5, top, -FRONT);
    const nCrownBits = small ? 14 : 22;
    for (let i = 0; i < nCrownBits; i++) {
      const from = crownFrom.clone().add(new Vector3((dr() - 0.5) * 2.6, 0, 0));
      const v = new Vector3((dr() - 0.5) * 1.6, dr() * 0.5, 0.9 + dr() * 1.0);
      const tl = fallTime(from.y, v.y, G);
      drops.push({
        at: crownAt + 0.02 + dr() * 0.02,
        from,
        v,
        spin: new Vector3(dr() - 0.5, dr() - 0.5, dr() - 0.5).multiplyScalar(10),
        rest: restQ(),
        land: new Vector3(from.x + v.x * tl, G + 0.03, Math.min(-5.6, from.z + v.z * tl)),
        tau: 0,
        landed: false,
      });
      const s = 0.1 + dr() * 0.18;
      chunkScale.push(new Vector3(s, 0.05 + dr() * 0.08, s * (0.7 + dr() * 0.6)));
    }
    const chunkM = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const chunks = new InstancedMesh(new DodecahedronGeometry(0.5, 0), chunkM, drops.length);
    const shade = new Color();
    drops.forEach((_d, i) => {
      chunks.setColorAt(i, shade.copy(plasterCol).multiplyScalar(0.78 + dr() * 0.3));
    });
    chunks.frustumCulled = false;
    scene.add(chunks);

    // the crown halves are real kit pieces, cut in two and dropped
    const halves = [0, 1].map((i) => {
      const g = new Group();
      g.position.copy(crownFrom).add(new Vector3(i ? 0.75 : -0.75, 0, 0));
      g.visible = false;
      scene.add(g);
      return g;
    });
    const repaired = new Group();
    repaired.visible = false;
    scene.add(repaired);
    void loadModel(`${BASE}/bina.glb`).then((gltf) => {
      const node = gltf.scene.getObjectByName('crown_standard_standard_01');
      if (!node) return;
      const piece = (sx: number) => {
        const p = node.clone(true);
        p.traverse((o) => {
          if (o instanceof Mesh) {
            const m = (o.material as MeshStandardMaterial).clone();
            if (m.name.includes('plaster')) m.color.setRGB(1, 0.96, 0.86);
            o.material = m;
          }
        });
        // the kit piece spans x −3 … 0 from its own origin: centre it, then cut it to length
        p.position.x += 1.5;
        const holder = new Group();
        holder.add(p);
        holder.scale.x = sx;
        return holder;
      };
      for (const g of halves) g.add(piece(0.5));
      const whole = piece(1);
      whole.position.copy(crownFrom);
      repaired.add(whole);
    });
    const halfDrops: Drop[] = halves.map((g, i) => {
      const v = new Vector3(i ? 0.5 : -0.3, 0.2, 1.1);
      const tl = fallTime(crownFrom.y, v.y, G);
      return {
        at: crownAt + i * 0.015,
        from: g.position.clone(),
        v,
        spin: new Vector3(4.2, i ? 1.2 : -0.8, i ? -0.6 : 0.9),
        rest: new Quaternion().setFromEuler(
          new Euler(i ? 1.35 : -1.2, i ? 0.42 : -0.25, i ? 0.08 : -0.1),
        ),
        land: new Vector3(
          g.position.x + v.x * tl,
          G + 0.22,
          Math.min(-6.4, g.position.z + v.z * tl),
        ),
        tau: 0,
        landed: false,
      };
    });

    // fine plaster dust settled on the pavement under the damage
    const [dc, dg] = canvas(128, 64);
    if (dg) {
      const rr = rng(3);
      for (let i = 0; i < 900; i++) {
        const x = 64 + (rr() - 0.5) * 120 * rr();
        const y = 32 + (rr() - 0.5) * 60 * rr();
        dg.fillStyle = `rgba(230,220,200,${0.05 + rr() * 0.25})`;
        dg.fillRect(x, y, 1 + rr() * 3, 1 + rr() * 3);
      }
    }
    const dustFloor = new Mesh(
      new PlaneGeometry(9, 3.6),
      new MeshBasicMaterial({
        map: new CanvasTexture(dc),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    dustFloor.rotation.x = -Math.PI / 2;
    dustFloor.position.set(2, G + 0.012, -7.7);
    scene.add(dustFloor);

    // dust in the air: puffs where render breaks off and where pieces land
    const dust = new Dust(small ? 260 : 520, small ? 4.2 : 3.6);
    scene.add(dust.points);
    const puff = (at: Vector3, n: number, spread: number) => {
      dust.burst(at, n, spread);
    };

    /* ------------------------------------------------------------ the fire */
    // flames leave the top of the broken window and lick up the wall; drawn over the wall
    // (not added to it), so they stay orange on a light render
    const flameAt = new Vector3(FIRE_WIN.x, FIRE_WIN.y + 0.5, -FRONT + 0.35);
    const ramp = [
      new Color(0xffd890).multiplyScalar(1.7),
      new Color(0xff8a28).multiplyScalar(1.45),
      new Color(0xd03a10).multiplyScalar(1.05),
      new Color(0x2a1d16).multiplyScalar(0.7),
    ];
    const flames = new Swarm(
      small ? 260 : 460,
      small ? 1.05 : 0.95,
      (q) => {
        q.x = flameAt.x + (Math.random() - 0.5) * 1.2;
        q.y = flameAt.y + Math.random() * 0.25;
        q.z = flameAt.z + Math.random() * 0.5;
        q.vx = (Math.random() - 0.5) * 0.35;
        q.vy = 1.5 + Math.random() * 1.9;
        q.vz = -0.05 + Math.random() * 0.25;
        q.max = 0.7 + Math.random() * 0.9;
      },
      (age, out) => {
        const k = age * (ramp.length - 1);
        const i = Math.min(ramp.length - 2, Math.floor(k));
        const c0 = ramp[i] ?? ramp[0];
        const c1 = ramp[i + 1] ?? ramp[0];
        if (c0 && c1) out.copy(c0).lerp(c1, k - i);
        return out;
      },
      false,
    );
    (flames.points.material as PointsMaterial).opacity = 0.75;
    const inner = makeFire(
      new Vector3(FIRE_WIN.x, FIRE_WIN.y - 0.5, -FRONT - 0.15),
      0.9,
      0.2,
      small ? 50 : 90,
      0.6,
    );
    // a column of smoke over the roofs, bending a little in the night air
    const smokeAt = new Vector3(FIRE_WIN.x, FIRE_WIN.y + 1.8, -FRONT + 0.7);
    const smokeCol = new Color(0x6e665e);
    const sootCol = new Color(0x2a2420);
    const smoke = new Swarm(
      small ? 140 : 240,
      small ? 4.4 : 4,
      (q) => {
        q.x = smokeAt.x + (Math.random() - 0.5) * 1.1;
        q.y = smokeAt.y + Math.random() * 0.6;
        q.z = smokeAt.z + Math.random() * 0.6;
        q.vx = 0.15 + Math.random() * 0.35;
        q.vy = 1.6 + Math.random() * 0.9;
        q.vz = 0.1 + Math.random() * 0.3;
        q.max = 6 + Math.random() * 3;
      },
      // sooty near the window, lit grey as it climbs over the roofs
      (age, out) => out.copy(sootCol).lerp(smokeCol, Math.min(1, age * 2.2)),
      false,
    );
    const shards = makeSparks(() => FIRE_WIN, small ? 50 : 100, 0xbfe4ff);
    scene.add(flames.points, inner.points, smoke.points, shards.points);
    const fireRoom = new Mesh(
      new PlaneGeometry(1.1, 2.25),
      new MeshBasicMaterial({ color: new Color(0.85, 0.3, 0.06), transparent: true, opacity: 0 }),
    );
    fireRoom.position.set(FIRE_WIN.x, FIRE_WIN.y, -FRONT - 0.3);
    scene.add(fireRoom);
    const fireLight = new PointLight(0xff6a1a, 0, 18, 1.5);
    fireLight.position.set(FIRE_WIN.x, FIRE_WIN.y + 0.9, -FRONT + 0.9);
    // the orange light the fire throws on its own wall
    const [gc, gg] = canvas(128, 192);
    if (gg) {
      const grad = gg.createRadialGradient(64, 120, 6, 64, 110, 96);
      grad.addColorStop(0, 'rgba(255,150,60,0.9)');
      grad.addColorStop(0.35, 'rgba(255,110,30,0.4)');
      grad.addColorStop(1, 'rgba(255,90,20,0)');
      gg.fillStyle = grad;
      gg.fillRect(0, 0, 128, 192);
    }
    const wallGlow = new Mesh(
      new PlaneGeometry(6, 9),
      new MeshBasicMaterial({
        map: new CanvasTexture(gc),
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    wallGlow.position.set(FIRE_WIN.x, FIRE_WIN.y + 1.6, -FRONT + 0.05);
    scene.add(wallGlow);
    const fireGlow = glow(0xff7a2a, 1.8, 0.35);
    fireGlow.position.set(FIRE_WIN.x, FIRE_WIN.y + 0.2, -FRONT + 0.4);
    const flash = glow(0xffc070, 7, 1.6);
    flash.position.copy(FIRE_WIN).setZ(-FRONT + 0.8);
    scene.add(fireLight, fireGlow, flash);
    // soot climbing the wall above the window
    const [sc, sg] = canvas(64, 128);
    if (sg) {
      const grad = sg.createRadialGradient(32, 100, 4, 32, 70, 70);
      grad.addColorStop(0, 'rgba(10,8,6,0.95)');
      grad.addColorStop(0.5, 'rgba(15,12,10,0.6)');
      grad.addColorStop(1, 'rgba(20,18,16,0)');
      sg.fillStyle = grad;
      sg.fillRect(0, 0, 64, 128);
    }
    const soot = new Mesh(
      new PlaneGeometry(2.4, 4.2),
      new MeshBasicMaterial({
        map: new CanvasTexture(sc),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    soot.position.set(FIRE_WIN.x, FIRE_WIN.y + 2.6, -FRONT + 0.02);
    scene.add(soot);

    /* ------------------------------------------------------------ the open flat */
    const goods: MeshStandardMaterial[] = [];
    const room = new Group();
    scene.add(room);
    const floorM = new MeshStandardMaterial({
      map: loadTexture(`${BASE}/zemin.webp`, 1),
      roughness: 0.6,
      color: 0xb8a690,
    });
    floorM.map?.repeat.set(3, 2);
    const wallM = new MeshStandardMaterial({ color: 0xcfc4b0, roughness: 0.92 });
    const rw = ROOM.x1 - ROOM.x0;
    const rd = ROOM.z1 - ROOM.z0;
    const rh = ROOM.y1 - ROOM.y0;
    const rcx = (ROOM.x0 + ROOM.x1) / 2;
    const rcz = (ROOM.z0 + ROOM.z1) / 2;
    room.add(box(rw, 0.04, rd, floorM, rcx, ROOM.y0 + 0.02, rcz));
    room.add(
      box(
        rw,
        0.04,
        rd,
        new MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.95 }),
        rcx,
        ROOM.y1 - 0.02,
        rcz,
      ),
    );
    room.add(box(rw, rh, 0.05, wallM, rcx, ROOM.y0 + rh / 2, ROOM.z0));
    room.add(box(0.05, rh, rd, wallM, ROOM.x0, ROOM.y0 + rh / 2, rcz));
    room.add(box(0.05, rh, rd, wallM, ROOM.x1, ROOM.y0 + rh / 2, rcz));
    // the building inside the flat: a crack in the back wall and its fallen bits
    const innerCrack = crack(
      1.4,
      2.2,
      [
        [0.9, 0.98],
        [0.5, 0.55],
        [0.15, 0.02],
      ],
      41,
      4,
    );
    innerCrack.mesh.position.set(ROOM.x1 - 1.1, ROOM.y0 + 1.5, ROOM.z0 + 0.03);
    room.add(innerCrack.mesh);
    const roomLight = new PointLight(0xffd6a8, 11, 9, 1.5);
    roomLight.position.set(-3.7, ROOM.y1 - 0.5, -12.6);
    room.add(roomLight);
    // room edges: the part DASK covers, drawn in cyan at the fourth station
    const roomEdges = frame(rw - 0.08, rh - 0.08, rd - 0.08, 0.035);
    roomEdges.position.set(rcx, ROOM.y0 + rh / 2, rcz);
    room.add(roomEdges);

    const prop = (file: string): Group => {
      const g = new Group();
      void loadModel(`${BASE}/${file}.glb`).then((gltf) => {
        const o = gltf.scene.clone(true);
        o.traverse((m) => {
          if (m instanceof Mesh) {
            const own = (m.material as MeshStandardMaterial).clone();
            own.transparent = true;
            goods.push(own);
            m.material = own;
          }
        });
        g.add(o);
      });
      return g;
    };
    const ownMat = (color: number) => {
      const m = new MeshStandardMaterial({ color, roughness: 0.7, transparent: true });
      goods.push(m);
      return m;
    };
    /** Something that moves from a rest pose to a fallen pose once the quake is strong. */
    interface Topple {
      o: Object3D;
      p0: Vector3;
      p1: Vector3;
      q0: Quaternion;
      q1: Quaternion;
      at: number;
      dur: number;
      tau: number;
    }
    const topples: Topple[] = [];
    const BOOKS = [0x7a2e2a, 0x2e4a6a, 0xc9b48a, 0x3d5a3a, 0x8a6a3a, 0x2a2a2e, 0xb05a2a, 0xd8d0c0];
    const topple = (o: Object3D, p1: Vector3, e1: Euler, at: number, dur: number) => {
      topples.push({
        o,
        p0: o.position.clone(),
        p1,
        q0: o.quaternion.clone(),
        q1: new Quaternion().setFromEuler(e1),
        at,
        dur,
        tau: 0,
      });
    };
    const floorY = ROOM.y0 + 0.04;
    // a freestanding bookcase (open front and back, it splits the room) falls flat on its back
    // across the room: its front, books still in the shelves, ends up facing the ceiling
    const shelf = new Group();
    const SHELF_X = -2.3;
    const SHELF_Z = -12.9;
    shelf.position.set(SHELF_X, floorY, SHELF_Z);
    shelf.rotation.y = Math.PI / 2; // front towards +x
    room.add(shelf);
    topple(
      shelf,
      shelf.position.clone(),
      new Euler(-Math.PI / 2 + 0.03, Math.PI / 2 + 0.08, 0.02, 'YXZ'),
      1.7,
      1.0,
    );
    void loadModel(`${BASE}/kitaplik.glb`).then((gltf) => {
      const o = gltf.scene.clone(true);
      o.traverse((m) => {
        if (m instanceof Mesh) {
          const mat = (m.material as MeshStandardMaterial).clone();
          mat.transparent = true;
          goods.push(mat);
          m.material = mat;
        }
      });
      const bb = new Box3();
      const fit = () => {
        o.updateMatrixWorld(true);
        bb.setFromObject(o);
      };
      fit();
      // its width along x
      if (bb.max.x - bb.min.x < bb.max.z - bb.min.z) {
        o.rotation.y = Math.PI / 2;
        fit();
      }
      // the open side faces +z: a ray from the open side goes deeper before it meets wood
      const ray = new Raycaster();
      const probe = (z: number, dz: number) => {
        ray.set(
          new Vector3((bb.min.x + bb.max.x) / 2, bb.min.y + (bb.max.y - bb.min.y) * 0.55, z),
          new Vector3(0, 0, dz),
        );
        return ray.intersectObject(o, true)[0]?.distance ?? 0;
      };
      if (probe(bb.min.z - 1, 1) > probe(bb.max.z + 1, -1)) {
        o.rotation.y += Math.PI;
        fit();
      }
      // pivot on the back bottom edge
      o.position.x -= (bb.min.x + bb.max.x) / 2;
      o.position.y -= bb.min.y;
      o.position.z -= bb.min.z;
      fit();
      const lw = bb.max.x - bb.min.x;
      const ld = bb.max.z - bb.min.z;
      // the boards: a ray down through the middle meets each one
      ray.set(new Vector3(0, bb.max.y + 1, ld * 0.6), new Vector3(0, -1, 0));
      const levels: number[] = [];
      for (const h of ray.intersectObject(o, true).sort((p, q) => p.point.y - q.point.y))
        if (!levels.length || h.point.y - (levels[levels.length - 1] ?? 0) > 0.18)
          levels.push(h.point.y);
      shelf.add(o);
      // the few books that stayed in: lying flat or fallen against a side
      const br = rng(61);
      for (let i = 0; i + 1 < levels.length; i++) {
        const y0 = levels[i] ?? 0;
        const free = (levels[i + 1] ?? 0) - y0 - 0.04;
        if (free < 0.16 || br() < 0.2) continue;
        const n = 1 + Math.floor(br() * 2.4);
        for (let k = 0; k < n; k++) {
          const t = 0.025 + br() * 0.03;
          const h = Math.min(free * 0.9, 0.17 + br() * 0.1);
          const d = Math.min(ld * 0.8, 0.14 + br() * 0.07);
          const b = box(t, h, d, ownMat(BOOKS[Math.floor(br() * BOOKS.length)] ?? 0x7a2e2a));
          const x = (br() - 0.5) * (lw - 0.45);
          if (br() < 0.55) {
            // flat on the board
            b.rotation.set(0, (br() - 0.5) * 0.5, Math.PI / 2);
            b.position.set(x, y0 + t / 2 + 0.005 + k * 0.001, ld * 0.5);
          } else {
            // tipped over, leaning on its neighbour or the side
            const lean = (br() < 0.5 ? -1 : 1) * (0.45 + br() * 0.6);
            b.rotation.set(0, (br() - 0.5) * 0.3, lean);
            b.position.set(x, y0 + (h / 2) * Math.cos(lean) + 0.01, ld * 0.5);
          }
          shelf.add(b);
        }
      }
    });
    const table = prop('sehpa');
    table.position.set(-2.4, floorY, -11.35);
    room.add(table);
    topple(table, new Vector3(-2.25, floorY, -11.15), new Euler(0, 0.22, 0), 1.55, 0.6);
    // TV on a low unit; it falls on its face in front of it
    const unit = box(1.1, 0.42, 0.42, ownMat(0x3b2c22), -5.3, floorY + 0.21, ROOM.z0 + 0.28);
    room.add(unit);
    const tv = prop('tv');
    tv.position.set(-5.3, floorY + 0.42, ROOM.z0 + 0.28);
    room.add(tv);
    topple(
      tv,
      new Vector3(-5.15, floorY + 0.12, ROOM.z0 + 1.05),
      new Euler(1.45, 0.35, 0.05),
      1.5,
      0.55,
    );
    const sofa = prop('koltuk');
    sofa.position.set(ROOM.x0 + 0.5, floorY, -12.3);
    sofa.rotation.y = Math.PI / 2;
    room.add(sofa);
    topple(
      sofa,
      new Vector3(ROOM.x0 + 0.68, floorY, -12.1),
      new Euler(0, Math.PI / 2 - 0.14, 0),
      1.45,
      0.8,
    );
    // most books came out: thrown off by the shaking, then the rest as the bookcase went over.
    // They lie around it at any angle, some fallen open on their pages.
    const br2 = rng(62);
    const free = (x: number, z: number) =>
      !(x > SHELF_X - 2.15 && x < SHELF_X + 0.1 && Math.abs(z - SHELF_Z) < 0.78) && // bookcase
      !(x > -5.95 && x < -4.65 && z < -13.6) && // TV unit
      !(Math.abs(x + 5.15) < 0.6 && Math.abs(z + 13.15) < 0.5) && // fallen TV
      Math.hypot(x + 2.25, z + 11.15) > 0.55 && // coffee table
      x < ROOM.x1 - 0.12 &&
      z > ROOM.z0 + 0.12;
    const book = (w: number, t: number, d: number, color: number, open: boolean): Object3D => {
      if (!open) return box(w, d, t, ownMat(color), 0, 0, 0);
      // open: two halves hinged at the spine, pages up, lying in a shallow V
      const g = new Group();
      const cover = ownMat(color);
      const pages = ownMat(0xe8e0cc);
      const a = 0.08 + br2() * 0.22;
      for (const side of [-1, 1]) {
        const half = new Group();
        half.add(box(w, 0.006, d, cover, (side * w) / 2, 0.003, 0));
        half.add(box(w * 0.96, t * 0.4, d * 0.94, pages, (side * w) / 2, 0.006 + t * 0.2, 0));
        half.rotation.z = side * a;
        g.add(half);
      }
      return g;
    };
    for (let i = 0; i < 40; i++) {
      const w = 0.13 + br2() * 0.06;
      const t = 0.025 + br2() * 0.035;
      const d = 0.19 + br2() * 0.07;
      const open = i % 4 === 1;
      const b = book(w, t, d, BOOKS[i % BOOKS.length] ?? 0x7a2e2a, open);
      // where it started: on a shelf of the standing bookcase
      b.position.set(
        SHELF_X + 0.28,
        floorY + 0.35 + (i % 5) * 0.34,
        SHELF_Z - 0.55 + (Math.floor(i / 5) % 6) * 0.2,
      );
      room.add(b);
      let x = 0;
      let z = 0;
      for (let k = 0; k < 40; k++) {
        x = -5.2 + br2() * 3.55;
        z = -14.05 + br2() * 2.6;
        if (free(x, z)) break;
      }
      const lie = open || br2() < 0.8;
      topple(
        b,
        new Vector3(x, floorY + (open ? 0.004 : lie ? t / 2 : d / 2), z),
        new Euler(
          open ? 0 : lie ? -Math.PI / 2 : (br2() - 0.5) * 0.5,
          br2() * Math.PI * 2,
          open ? (br2() - 0.5) * 0.1 : lie ? (br2() - 0.5) * 0.2 : (br2() - 0.5) * 0.9,
          'YXZ',
        ),
        1.46 + br2() * 0.3,
        0.4 + br2() * 0.3,
      );
    }
    // the ceiling lamp swings
    const lampPivot = new Group();
    lampPivot.position.set(-3.7, ROOM.y1 - 0.02, -13.1);
    const lamp = prop('avize');
    lamp.position.y = -1.17;
    lampPivot.add(lamp);
    const bulb = glow(0xffe0b0, 0.9, 1.6);
    bulb.position.y = -0.85;
    lampPivot.add(bulb);
    room.add(lampPivot);

    /* ------------------------------------------------------------ outlines */
    const outline = (b: BuildingSpec) => {
      const w = b.nx * 3 + 0.3;
      const d = b.nz * 3 + 0.3;
      const h = b.floors * 3 + 0.6;
      const l = frame(w, h, d, 0.1);
      l.position.set(b.x, G + h / 2, b.z);
      scene.add(l);
      return l;
    };
    const outlines = [outline(HERO), outline(FIRE), outline(LEFT)];

    const m4 = new Matrix4();
    const pos = new Vector3();
    const sc3 = new Vector3();
    /** Advances a drop and writes its pose; returns whether it is in the air or down. */
    const step = (d: Drop, s: number, dt: number, out: { p: Vector3; q: Quaternion }) => {
      if (s < d.at) {
        d.tau = 0;
        d.landed = false;
      } else d.tau = s > d.at + 0.3 ? Math.max(d.tau, 9) : d.tau + dt;
      const tl = fallTime(d.from.y, d.v.y, d.land.y);
      if (d.tau <= 0) {
        out.p.copy(d.from);
        out.q.identity();
        return 0;
      }
      if (d.tau < tl) {
        const k = d.tau / tl;
        out.p.set(
          lerp(d.from.x, d.land.x, k),
          d.from.y + d.v.y * d.tau - 4.9 * d.tau * d.tau,
          lerp(d.from.z, d.land.z, k),
        );
        out.q.setFromEuler(new Euler(d.spin.x * d.tau, d.spin.y * d.tau, d.spin.z * d.tau));
        return 1;
      }
      const after = Math.min(1, (d.tau - tl) / 0.12);
      out.p.copy(d.land);
      out.q
        .setFromEuler(new Euler(d.spin.x * tl, d.spin.y * tl, d.spin.z * tl))
        .slerp(d.rest, after);
      return 2;
    };
    const pose = { p: new Vector3(), q: new Quaternion() };
    let last = 0;
    let haze = 0;

    return ({ s, t, dt }) => {
      path.apply(camera, s);

      /* the quake: moderate at the first station, strong at the second, gone by the third */
      const quake =
        bump(s, 0.72, 1.0, 2.2, 2.65) *
        (0.45 + 0.55 * seg(s, 1.1, 1.45)) *
        (0.8 + 0.2 * Math.sin(t * 1.7));
      if (quake > 0.001) {
        camera.position.x += (Math.sin(t * 41) * 0.06 + Math.sin(t * 17) * 0.05) * quake;
        camera.position.y += (Math.sin(t * 53) * 0.035 + Math.sin(t * 23) * 0.03) * quake;
        camera.position.z += Math.cos(t * 37) * 0.05 * quake;
        camera.rotateZ(Math.sin(t * 29) * 0.006 * quake);
        camera.rotateX(Math.sin(t * 31) * 0.004 * quake);
      }
      lamps.forEach((l, i) => {
        l.rotation.x = Math.sin(t * (5.5 + (i % 3)) + i) * 0.035 * quake;
        l.rotation.z = Math.cos(t * (4.7 + (i % 2)) + i) * 0.03 * quake;
      });
      for (const car of cars) {
        if (car.done || car.c.group.children.length < 2) continue;
        car.c.group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const m = o.material as MeshStandardMaterial;
          if (/body/i.test(o.name) || m.name.includes('Body')) {
            m.color.set(car.paint);
            car.done = true;
          }
        });
      }
      cars.forEach(({ c }, i) => {
        c.group.position.y = Math.abs(Math.sin(t * (9 + i) + i)) * 0.035 * quake;
        c.group.rotation.x = Math.sin(t * (7 + i)) * 0.02 * quake;
        c.blink(s > 1.05 && s < 3.6 && Math.sin(t * 7 + i) > 0);
      });
      // the power dips while the ground shakes
      const dip =
        quake > 0.05 ? 0.55 + 0.45 * Math.max(0, Math.sin(t * 13) * Math.sin(t * 7.3)) : 1;
      const dawnK = seg(s, 4.35, 5);
      for (const m of lit) m.color.setScalar(1.6 * dip * (1 - 0.55 * dawnK));
      for (const m of lampGlows) m.opacity = dip * (1 - 0.85 * dawnK);
      for (const p of lampLights) p.intensity = 55 * dip * (1 - 0.8 * dawnK);
      roomLight.intensity = 11 * dip;

      roadCrack.open(seg(s, 0.75, 0.98) * (1 - seg(s, 4.45, 4.8)));
      const mend = 1 - seg(s, 4.4, 4.85);
      for (const { c, at } of facadeCracks) c.open(seg(s, at - 0.1, at + 0.15) * mend);
      innerCrack.open(seg(s, 1.6, 1.9));
      patches.forEach((p) => {
        p.m.visible = s > p.at;
        p.m.material.opacity = mend;
      });

      /* debris */
      let k = 0;
      for (const d of drops) {
        const was = d.landed;
        const state = step(d, s, dt, pose);
        d.landed = state === 2;
        if (d.landed && !was && d.tau < 2) puff(pose.p, Math.random() < 0.4 ? 1 : 0, 0.5);
        const sc = chunkScale[k] ?? sc3.set(0.1, 0.03, 0.1);
        const vis = state > 0 ? mend : 0;
        m4.compose(pose.p, pose.q, pos.copy(sc).multiplyScalar(Math.max(0.0001, vis)));
        chunks.setMatrixAt(k, m4);
        k++;
      }
      chunks.instanceMatrix.needsUpdate = true;
      halfDrops.forEach((d, i) => {
        const g = halves[i];
        if (!g) return;
        const was = d.landed;
        const state = step(d, s, dt, pose);
        d.landed = state === 2;
        if (d.landed && !was && d.tau < 2) puff(pose.p, small ? 18 : 30, 2.6);
        g.visible = state > 0 && mend > 0.5;
        g.position.copy(pose.p);
        g.quaternion.copy(pose.q);
      });
      repaired.visible = s > 4.85;
      // puffs where the render breaks off, a haze along the facade while it shakes
      patches.forEach((p) => {
        if (s >= p.at && last < p.at) puff(pos.set(p.x, p.y, fz + 0.3), small ? 8 : 14, 1.4);
      });
      // while it shakes, a fine haze keeps sifting out of the cracks
      if (quake > 0.3 && s > 1.45) haze += quake * (small ? 14 : 24) * Math.min(dt, 0.1);
      while (haze >= 1) {
        haze -= 1;
        puff(pos.set(-1 + Math.random() * 8, G + 3 + Math.random() * 6, -FRONT + 0.3), 1, 1.2);
      }
      dustFloor.material.opacity = seg(s, 1.55, 1.9) * 0.85 * mend;

      /* the flat inside */
      for (const tp of topples) {
        if (s < tp.at) tp.tau = 0;
        else tp.tau = s > tp.at + 0.5 ? Math.max(tp.tau, 9) : tp.tau + dt;
        const f = Math.min(1, (tp.tau / tp.dur) ** 2);
        tp.o.position.lerpVectors(tp.p0, tp.p1, f);
        tp.o.quaternion.slerpQuaternions(tp.q0, tp.q1, f);
      }
      const swing = Math.max(quake, 0.25 * bump(s, 2.2, 2.4, 2.8, 3.4));
      lampPivot.rotation.x = Math.sin(t * 3.1) * 0.22 * swing;
      lampPivot.rotation.z = Math.cos(t * 2.7) * 0.16 * swing;
      // the belongings fade: DASK covers the walls, floors and ceilings, not what is inside
      const fade = seg(s, 3.8, 4.02);
      goods.forEach((m) => {
        m.opacity = 1 - 0.7 * fade;
        m.emissive.setHex(CYAN).multiplyScalar(0.18 * fade);
        m.depthWrite = fade < 0.5;
      });
      roomEdges.material.opacity =
        fade * (0.75 + 0.25 * Math.sin(t * 2.4)) * (1 - seg(s, 4.3, 4.6));

      /* the fire: a gas flat flares up after the quake, then burns out */
      const burn = bump(s, 2.42, 2.65, 3.25, 3.7);
      flames.rate = burn * (small ? 220 : 380);
      wallGlow.material.opacity = burn * (0.26 + 0.05 * Math.sin(t * 11) + 0.04 * Math.sin(t * 29));
      inner.rate = burn * (small ? 50 : 90);
      smoke.rate = bump(s, 2.45, 2.7, 3.6, 4.1) * (small ? 26 : 40);
      flicker(fireLight, t, burn * 55, 0.45);
      fireGlow.visible = burn > 0.02;
      fireGlow.scale.setScalar(1.6 + Math.sin(t * 13) * 0.2);
      fireRoom.material.opacity = burn * (0.75 + 0.25 * Math.sin(t * 17));
      const fl = bump(s, 2.4, 2.43, 2.46, 2.56);
      flash.visible = fl > 0.01;
      flash.material.opacity = fl;
      if (s >= 2.42 && last < 2.42) shards.burst(small ? 30 : 60);
      soot.material.opacity = seg(s, 2.5, 3.2) * 0.9 * mend;

      /* covered: the blocks get their outline */
      const ol = seg(s, 4.55, 4.9);
      outlines.forEach((l, i) => {
        l.material.opacity = ol * (0.75 + 0.15 * Math.sin(t * 2.4 + i));
      });

      /* dawn */
      dawn.material.opacity = dawnK;
      sun.intensity = dawnK * 2.2;
      hemi.intensity = 0.55 + dawnK * 1.3;
      night.position.copy(camera.position);
      dawn.position.copy(camera.position);

      dust.update(dt);
      flames.update(dt);
      inner.update(dt);
      smoke.update(dt);
      shards.update(dt);
      last = s;
    };
  });
};

export default init;
