/**
 * Konut, realistic night take ("Gerçek Sokak"): the Çıkmaz Sokak story in a dead-end street of
 * real apartment blocks (Poly Haven facade kit), lit flats, street lamps and glow. The camera
 * flies down the street and turns on the spot at its end, block by block: a fire breaks out of
 * a third-floor flat → rain floods the street → an earthquake cracks a facade → a burglar breaks
 * into a ground-floor flat. At dawn the camera rises and every block gets its shield.
 * Stations: 0 opening, 1 fire, 2 flood, 3 earthquake, 4 burglary, 5 closing.
 */
import {
  AdditiveBlending,
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { SceneInit } from '../core';
import {
  box,
  bump,
  flicker,
  Journey,
  lerp,
  makeRain,
  makeShield,
  makeSparks,
  PointLight,
  rng,
  seg,
  Swarm,
  Vector3,
} from '../sinema/kit';
import {
  addBloom,
  addWetMirror,
  asphalt,
  glow,
  loadModel,
  modelBase,
  nightEnvironment,
  realCar,
  realPerson,
  streetLamp,
} from '../sinema/real';
import {
  type BuildingSpec,
  city,
  kitPiece,
  PANEL,
  panelAt,
  pavers,
  STOREY,
  windowOf,
  worn,
} from '../sinema/kent';
import { cinema } from '../sinema/run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  subj: P3;
  /** +1 puts the subject right of the middle (caption on the left), -1 left of it. */
  side?: number;
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away and higher up, above the caption.
 */
function framed(shots: Shot[], amount = 0.26) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, lift: number) =>
    new Journey(
      shots.map((sh) => {
        const q = new Vector3(...sh.subj);
        const p = new Vector3(...sh.pos).sub(q).multiplyScalar(pull).add(q);
        const d = q.clone().sub(p);
        const right = d.clone().normalize().cross(up).normalize();
        const look = q
          .clone()
          .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
          .addScaledVector(up, -d.length() * lift);
        return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
      }),
    );
  const wide = make(amount, 1, 0);
  const tall = make(0, 1.12, 0.08);
  return {
    apply(camera: PerspectiveCamera, s: number) {
      (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
    },
    /** Camera positions along both paths (keys and halfway points), for culling. */
    route(): P3[] {
      const cam = new PerspectiveCamera();
      const out: P3[] = [];
      for (const path of [wide, tall])
        for (let s = 0; s <= 5; s += 0.125) {
          path.apply(cam, s);
          out.push([cam.position.x, cam.position.y, cam.position.z]);
        }
      return out;
    },
  };
}

/** A sky dome coloured from the zenith down to the horizon glow. */
function sky(
  top: number,
  mid: number,
  low: number,
  r = 320,
): Mesh<SphereGeometry, MeshBasicMaterial> {
  const g = new SphereGeometry(r, 24, 12);
  const pos = g.getAttribute('position');
  const a = new Color(top);
  const b = new Color(mid);
  const c = new Color(low);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / r;
    const k =
      y > 0.12
        ? b.clone().lerp(a, (y - 0.12) / 0.88)
        : c.clone().lerp(b, Math.max(0, y + 0.1) / 0.22);
    col.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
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

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/** One particle of a `Puffs` system. */
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  seed: number;
}

const PUFF_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aSpin;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
varying float vSpin;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
  vAlpha = aAlpha;
  vColor = aColor;
  vSpin = aSpin;
}`;
const PUFF_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying float vAlpha;
varying vec3 vColor;
varying float vSpin;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vSpin);
  float s = sin(vSpin);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  vec4 t = texture2D(uMap, p + 0.5);
  gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Billowing particles whose size, colour and opacity follow their age: flames (additive, a hot
 * core that cools to red tips), rolling smoke and settling dust (normal blending, growing).
 * A point sprite has one depth, so a puff in front of a wall is never cut by it.
 */
class Puffs {
  readonly points: Points;
  private readonly list: Puff[] = [];
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly color: Float32Array;
  private readonly spin: Float32Array;
  private readonly tmp = new Color();
  rate = 0;
  private debt = 0;
  /** Extra force per second on every particle (buoyancy, wind). */
  readonly pull = new Vector3();
  /** Velocity damping per second (0 = none). */
  drag = 0;

  constructor(
    readonly max: number,
    map: Texture,
    additive: boolean,
    readonly spawn: (p: Puff) => void,
    readonly look: (age: number, p: Puff, col: Color) => number,
    readonly bend?: (p: Puff, dt: number) => void,
  ) {
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.spin = new Float32Array(max);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
    g.setAttribute('aColor', new BufferAttribute(this.color, 3));
    g.setAttribute('aSpin', new BufferAttribute(this.spin, 1));
    const mat = new ShaderMaterial({
      uniforms: { uMap: { value: map }, uScale: { value: 600 } },
      vertexShader: PUFF_VERT,
      fragmentShader: PUFF_FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.points = new Points(g, mat);
    this.points.frustumCulled = false;
  }

  /** Point size is in metres: scale it by the viewport height and the camera's field of view. */
  fit(height: number, fov: number) {
    const m = this.points.material as ShaderMaterial;
    const u = m.uniforms.uScale;
    if (u) u.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  update(dt: number) {
    this.debt += this.rate * dt;
    while (this.debt >= 1 && this.list.length < this.max) {
      const p: Puff = {
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        max: 1,
        size: 1,
        grow: 0,
        seed: Math.random(),
      };
      this.spawn(p);
      this.list.push(p);
      this.debt -= 1;
    }
    if (this.list.length >= this.max) this.debt = 0;
    const k = Math.max(0, 1 - this.drag * dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.max) {
        this.list.splice(i, 1);
        continue;
      }
      p.vx = p.vx * k + this.pull.x * dt;
      p.vy = p.vy * k + this.pull.y * dt;
      p.vz = p.vz * k + this.pull.z * dt;
      this.bend?.(p, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    const n = this.list.length;
    for (let i = 0; i < this.max; i++) {
      const p = i < n ? this.list[i] : undefined;
      const j = i * 3;
      if (!p) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        this.pos[j + 1] = -999;
        continue;
      }
      const age = p.life / p.max;
      this.alpha[i] = this.look(age, p, this.tmp);
      this.size[i] = p.size * (1 + p.grow * age);
      this.color[j] = this.tmp.r;
      this.color[j + 1] = this.tmp.g;
      this.color[j + 2] = this.tmp.b;
      this.pos[j] = p.x;
      this.pos[j + 1] = p.y;
      this.pos[j + 2] = p.z;
      this.spin[i] = p.seed * 6.28 + p.life * (p.seed - 0.5) * 1.2;
    }
    const g = this.points.geometry;
    for (const a of ['position', 'aSize', 'aAlpha', 'aColor', 'aSpin'])
      (g.getAttribute(a) as BufferAttribute).needsUpdate = true;
  }
}

/** A tongue of flame: a soft teardrop, hottest low in the middle. */
function flameTexture(): CanvasTexture {
  const S = 64;
  const [c, g] = canvas(S, S);
  if (g) {
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) / S - 0.5;
        const v = (y + 0.5) / S - 0.5;
        // narrower towards the top of the sprite
        const w = 0.5 - 0.3 * (0.5 - v);
        // ragged: the edge wobbles with height like a flickering tongue
        const wob = 1 + 0.25 * Math.sin(v * 19 + u * 7) * Math.sin(v * 7.3 + 1.3);
        const d = Math.sqrt((u / (w * wob)) ** 2 * 1.4 + (v * 1.05) ** 2) * 2;
        const a = Math.max(0, 1 - d) ** 1.4;
        const i = (y * S + x) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 255;
        img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(a * 255);
      }
    g.putImageData(img, 0, 0);
  }
  return new CanvasTexture(c);
}

/** A soft, lumpy cloud for smoke and dust: no hard rim, so many of them blend into a haze. */
function cloudTexture(seed: number): CanvasTexture {
  const S = 128;
  const [c, g] = canvas(S, S);
  if (g) {
    const r = rng(seed);
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * 22;
      const x = 64 + Math.cos(a) * d;
      const y = 64 + Math.sin(a) * d;
      const rad = 22 + r() * 22;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const shade = Math.round(200 + r() * 55);
      gr.addColorStop(0, `rgba(${shade},${shade},${shade},0.32)`);
      gr.addColorStop(0.6, `rgba(${shade},${shade},${shade},0.12)`);
      gr.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, S, S);
    }
  }
  return new CanvasTexture(c);
}

/** Soot above a burnt window: black at the opening, fading up the wall in a plume. */
function sootTexture(): CanvasTexture {
  const [c, g] = canvas(128, 256);
  if (g) {
    const r = rng(9);
    for (let i = 0; i < 70; i++) {
      const y = 250 - r() * 230;
      const k = (250 - y) / 230;
      const x = 64 + (r() - 0.5) * (40 + k * 70);
      const rad = 18 + k * 30 + r() * 10;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(8,7,6,${0.5 * (1 - k * 0.75)})`);
      gr.addColorStop(1, 'rgba(8,7,6,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 256);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** An opening in the wall, in a decal's metres (x right, y up from its bottom-left corner). */
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Shear cracks in the render of a facade, drawn into one decal that lies flat on the wall:
 * hairlines 1–3 cm wide that step diagonally from window corner to window corner (an X between
 * the openings, as walls crack in an earthquake), never across the openings themselves.
 * `paths` are pairs of points in metres; `ppm` is canvas pixels per metre.
 */
function crackDecal(
  wm: number,
  hm: number,
  ppm: number,
  holes: Rect[],
  paths: [number, number, number, number, number][],
  seed: number,
): CanvasTexture {
  const W = Math.round(wm * ppm);
  const H = Math.round(hm * ppm);
  const [c, g] = canvas(W, H);
  if (g) {
    const r = rng(seed);
    const X = (x: number) => x * ppm;
    const Y = (y: number) => H - y * ppm;
    // keep the openings clear
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    for (const h of holes) g.rect(X(h.x0), Y(h.y1), (h.x1 - h.x0) * ppm, (h.y1 - h.y0) * ppm);
    g.clip('evenodd');
    const stroke = (pts: [number, number][], w0: number, w1: number) => {
      // a lit lower lip and the dark gap above it read as a crack in plaster, not a line on it
      for (const [style, dy, k] of [
        ['rgba(235,225,212,0.35)', 1.5, 1.3],
        ['rgba(22,17,14,0.95)', 0, 1],
      ] as const) {
        g.strokeStyle = style;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          if (!a || !b) continue;
          g.lineWidth = Math.max(0.6, (w0 + (w1 - w0) * (i / pts.length)) * k);
          g.beginPath();
          g.moveTo(a[0], a[1] + dy);
          g.lineTo(b[0], b[1] + dy);
          g.stroke();
        }
      }
    };
    const crack = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(3, Math.round(len / 0.2));
      const sx = (x1 - x0) / n;
      const sy = (y1 - y0) / n;
      const pts: [number, number][] = [[X(x0), Y(y0)]];
      let x = x0;
      let y = y0;
      for (let i = 0; i < n; i++) {
        // stair-step: along a course, then up or down a joint, each a little irregular
        const hx = sx * (0.6 + r() * 0.8);
        x += hx;
        pts.push([X(x) + (r() - 0.5) * 2, Y(y) + (r() - 0.5) * 2]);
        y += sy * (0.6 + r() * 0.8);
        pts.push([X(x) + (r() - 0.5) * 2, Y(y) + (r() - 0.5) * 2]);
        if (r() < 0.12) {
          // a short hairline branching off
          const bx = x + (r() - 0.5) * 0.4;
          const by = y + (r() - 0.5) * 0.4;
          stroke(
            [
              [X(x), Y(y)],
              [X((x + bx) / 2) + (r() - 0.5) * 3, Y((y + by) / 2)],
              [X(bx), Y(by)],
            ],
            w * 0.5,
            0.5,
          );
        }
      }
      pts.push([X(x1), Y(y1)]);
      stroke(pts, w * 1.3, w * 0.5);
    };
    for (const [x0, y0, x1, y1, w] of paths) crack(x0, y0, x1, y1, w);
    g.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Where a piece of render has fallen off: an irregular hole with a pale broken edge and a shadow
 * under its top lip, showing the hollow clay blocks and mortar of the wall behind.
 */
function spallTexture(seed: number): CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  if (g) {
    const r = rng(seed);
    const outline: [number, number][] = [];
    // ragged and stretched along the crack that loosened it
    for (let a = 0; a < Math.PI * 2; a += 0.12 + r() * 0.18) {
      const k = 0.55 + r() * 0.45;
      const x = Math.cos(a) * 120 * k;
      const y = Math.sin(a) * 70 * k;
      outline.push([128 + x * 0.8 + y * 0.6, 128 - x * 0.6 + y * 0.8]);
    }
    const path = () => {
      g.beginPath();
      outline.forEach(([x, y], i) => {
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
    };
    g.save();
    path();
    g.clip();
    // clay blocks (about 29 × 19 cm, joints offset row by row) in mortar
    g.fillStyle = '#a49a8c';
    g.fillRect(0, 0, S, S);
    const bw = 64;
    const bh = 42;
    for (let row = 0; row * bh < S + bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col * bw < S + bw; col++) {
        const x = col * bw + off + 3;
        const y = row * bh + 3;
        const shade = 0.85 + r() * 0.3;
        g.fillStyle = `rgb(${Math.round(150 * shade)},${Math.round(80 * shade)},${Math.round(52 * shade)})`;
        g.fillRect(x, y, bw - 6, bh - 6);
        // a few blocks broken open: their hollow cells show
        if (r() < 0.3) {
          g.fillStyle = 'rgba(30,18,14,0.85)';
          for (let h = 0; h < 3; h++) g.fillRect(x + 6 + h * 18, y + 10, 12, bh - 26);
        }
      }
    }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '40,24,18' : '200,170,150'},${0.15 + r() * 0.2})`;
      g.fillRect(r() * S, r() * S, 2, 2);
    }
    // the shadow of the render's thickness under the top edge
    const sh = g.createLinearGradient(0, 0, 0, S);
    sh.addColorStop(0, 'rgba(10,8,6,0.75)');
    sh.addColorStop(0.3, 'rgba(10,8,6,0.15)');
    sh.addColorStop(1, 'rgba(10,8,6,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, S, S);
    g.restore();
    // the broken edge of the render: pale, ragged
    path();
    g.strokeStyle = 'rgba(205,195,182,0.8)';
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = 'rgba(30,24,20,0.85)';
    g.lineWidth = 2.5;
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * A smashed pane: a jagged, spiky hole where it was struck, radial cracks running to the frame
 * and broken rings of cracks around the hole. `tint` is the opacity of the glass that is left.
 */
function brokenGlass(seed = 12, tint = 0.42): CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  if (g) {
    const r = rng(seed);
    const cx = 128 + (r() - 0.5) * 30;
    const cy = 150 + (r() - 0.5) * 30;
    // glass with a faint sheen from the top
    const sheen = g.createLinearGradient(0, 0, S, S);
    sheen.addColorStop(0, `rgba(205,222,235,${tint + 0.15})`);
    sheen.addColorStop(0.5, `rgba(160,180,195,${tint})`);
    sheen.addColorStop(1, `rgba(190,210,225,${tint + 0.1})`);
    g.fillStyle = sheen;
    g.fillRect(0, 0, S, S);
    // the hole: long spikes of glass left between deep notches
    const rays: [number, number][] = [];
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.22 + r() * 0.2) {
      const spike = r() < 0.35;
      const rad = (spike ? 30 : 62) + r() * 34;
      rays.push([a, rad]);
      g.lineTo(cx + Math.cos(a) * rad * 0.85, cy + Math.sin(a) * rad);
    }
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'source-over';
    // bright edges where the light catches the broken glass
    g.strokeStyle = 'rgba(245,250,255,0.85)';
    g.lineWidth = 1.6;
    g.stroke();
    const crack = (x0: number, y0: number, x1: number, y1: number) => {
      g.beginPath();
      g.moveTo(x0, y0);
      const n = 6;
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        g.lineTo(x0 + (x1 - x0) * k + (r() - 0.5) * 6, y0 + (y1 - y0) * k + (r() - 0.5) * 6);
      }
      g.stroke();
    };
    g.strokeStyle = 'rgba(240,248,255,0.75)';
    g.lineWidth = 1.1;
    for (const [a, rad] of rays) {
      if (r() < 0.3) continue;
      const x0 = cx + Math.cos(a) * rad * 0.85;
      const y0 = cy + Math.sin(a) * rad;
      crack(x0, y0, cx + Math.cos(a) * 260, cy + Math.sin(a) * 260);
    }
    // rings of short cracks between the radial ones
    g.lineWidth = 0.9;
    for (let ring = 0; ring < 2; ring++) {
      const rr = 105 + ring * 45 + r() * 15;
      for (let a = 0; a < Math.PI * 2; a += 0.5 + r() * 0.4) {
        if (r() < 0.35) continue;
        const b = a + 0.25 + r() * 0.2;
        crack(
          cx + Math.cos(a) * rr * 0.85,
          cy + Math.sin(a) * rr,
          cx + Math.cos(b) * rr * 0.85,
          cy + Math.sin(b) * rr,
        );
      }
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Flood water: smooth, glossy, rippling; with the mirror under it on large screens. */
class Flood {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly base: Float32Array;
  constructor(w: number, d: number, see: boolean) {
    const g = new PlaneGeometry(w, d, 40, 80);
    g.rotateX(-Math.PI / 2);
    this.base = Float32Array.from(g.getAttribute('position').array);
    this.mesh = new Mesh(
      g,
      new MeshStandardMaterial({
        color: 0x3a3a2e,
        roughness: 0.06,
        metalness: 0.25,
        transparent: true,
        opacity: see ? 0.55 : 0.88,
        depthWrite: false,
      }),
    );
  }
  update(t: number, level: number) {
    const a = this.mesh.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const x = this.base[i * 3] ?? 0;
      const z = this.base[i * 3 + 2] ?? 0;
      a.setY(i, Math.sin(x * 1.1 + z * 0.4 + t * 1.7) * 0.03 + Math.cos(z * 1.6 - t * 1.3) * 0.025);
    }
    a.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.position.y = level;
    this.mesh.visible = level > 0.02;
  }
}

/* --------------------------------------------------------------- the street */
// The street runs along z: facades at x = ±8.5, kerbs at ±5, the dead end at z = -21.5.
const SMOKE0 = new Color(0.1, 0.07, 0.055);
const SMOKE1 = new Color(0.035, 0.032, 0.035);
const CHAR = new Color(0.05, 0.04, 0.035);
const FRONT = 8.5;
const KERB = 5;
const END = -21.5;
const WALK = 0.16;

const L = (z0: number, n: number, floors: number, style: number): BuildingSpec => ({
  x: -(FRONT + 6),
  z: z0 + (n * PANEL) / 2,
  nx: 4,
  nz: n,
  floors,
  style,
  homes: true,
});
const R = (z0: number, n: number, floors: number, style: number): BuildingSpec => ({
  ...L(z0, n, floors, style),
  x: FRONT + 6,
});

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-konut');
  return cinema(env, { bg: 0x0b0a12, fog: [60, 210], exposure: 1.1, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    nightEnvironment(world, 0.16);
    addBloom(world, small ? 0.55 : 0.65, 0.45, 0.86);
    const mirror = small ? null : addWetMirror(world, 260);

    const night = sky(0x05060c, 0x14142a, 0x3a2a30);
    const dawn = sky(0x3d4f7c, 0x9a8db0, 0xf2a985, 319);
    dawn.material.opacity = 0;
    scene.add(night, dawn);
    const moonLight = new DirectionalLight(0x8a9ad8, 0.3);
    moonLight.position.set(-60, 90, 40);
    const hemi = new HemisphereLight(0x4d5682, 0x0d0a0a, 0.5);
    scene.add(moonLight, hemi);

    // everything that shakes in the earthquake
    const town = new Group();
    scene.add(town);

    /* ------------------------------------------------------- road and pavements */
    const road = new Mesh(new PlaneGeometry(260, 260), asphalt(BASE, 34, Boolean(mirror)));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.01, 30);
    town.add(road);
    const walkL = 110;
    const walkZ = END + walkL / 2;
    for (const sx of [-1, 1]) {
      town.add(
        box(
          FRONT - KERB,
          WALK,
          walkL,
          pavers(BASE, FRONT - KERB, walkL),
          sx * (KERB + FRONT) * 0.5,
          WALK / 2,
          walkZ,
        ),
      );
      town.add(
        box(
          0.3,
          WALK + 0.02,
          walkL,
          worn(BASE, 0.3, walkL, 0xa4a4a2),
          sx * (KERB + 0.15),
          WALK / 2,
          walkZ,
        ),
      );
    }
    // the pavement along the dead end
    town.add(box(2 * FRONT, WALK, 3.5, pavers(BASE, 2 * FRONT, 3.5), 0, WALK / 2, END + 1.75));
    town.add(
      box(2 * KERB, WALK + 0.02, 0.3, worn(BASE, 2 * KERB, 0.3, 0xa4a4a2), 0, WALK / 2, END + 3.65),
    );
    // dark lines between parking bays
    const bay = new MeshStandardMaterial({ color: 0xbdb8aa, roughness: 0.6 });
    for (let z = END + 6; z < 70; z += 5.4)
      for (const sx of [-1, 1]) town.add(box(1.9, 0.02, 0.1, bay, sx * (KERB - 0.95), 0.025, z));

    /* ------------------------------------------------------- the blocks */
    const fireB = L(END, 5, 5, 5);
    const thiefB = L(5.5, 5, 4, 7);
    const quakeB = R(END, 4, 5, 3);
    const endB: BuildingSpec = {
      x: 0,
      z: END - 6,
      nx: 14,
      nz: 4,
      floors: 6,
      style: 1,
      homes: true,
    };
    const FIRE_AT: [number, number, number] = [1, 1, 2];
    const THIEF_AT: [number, number, number] = [1, 3, 0];
    fireB.holes = [FIRE_AT];
    thiefB.holes = [THIEF_AT];
    const near: BuildingSpec[] = [
      // attached blocks of flats of different heights, as in most city streets
      fireB,
      L(-6.5, 4, 6, 2),
      thiefB,
      L(20.5, 4, 5, 4),
      L(32.5, 5, 6, 6),
      L(47.5, 4, 5, 8),
      L(59.5, 5, 6, 14),
      quakeB,
      R(-9.5, 5, 6, 9),
      R(5.5, 4, 5, 10),
      R(17.5, 5, 4, 11),
      R(32.5, 4, 6, 12),
      R(44.5, 5, 5, 13),
      R(59.5, 4, 4, 15),
      endB,
    ];
    const far: BuildingSpec[] = [];
    const fr = rng(41);
    for (let z = -40; z < (small ? 60 : 100); z += 18 + fr() * 6)
      for (const sx of [-1, 1])
        far.push({
          x: sx * (38 + fr() * 8),
          z,
          nx: 5,
          nz: 5,
          floors: 7 + Math.floor(fr() * 6),
          style: 20 + far.length,
        });
    for (let x = -36; x <= 36; x += 18)
      far.push({
        x,
        z: -52 - fr() * 6,
        nx: 5,
        nz: 4,
        floors: 8 + Math.floor(fr() * 5),
        style: 40 + far.length,
      });

    const path = framed([
      { at: 0, pos: [12, 30, 86], subj: [0, 3, -8] },
      { at: 0.5, pos: [3, 10, 30], subj: [-2, 4, -12], side: 0.5 },
      { at: 1, pos: [1.6, 2.6, -1.5], subj: [-8.5, 7.4, -11], side: 1 },
      { at: 1.5, pos: [2.8, 3, 3.5], subj: [-4, 3, -16] },
      { at: 2, pos: [1.6, 2.6, 4], subj: [-1.5, 0.9, -15], side: -1 },
      { at: 2.5, pos: [0, 3.6, 0], subj: [5, 3.5, -14] },
      { at: 3, pos: [-2.6, 2.4, -3], subj: [8.5, 4.4, -15.5], side: 1 },
      { at: 3.5, pos: [-1, 3, -1.5], subj: [-5, 2, 8] },
      { at: 4, pos: [-0.4, 2.2, 2.2], subj: [-8.2, 1.3, 10.5], side: -1 },
      { at: 4.5, pos: [6, 14, 26], subj: [0, 3, 2] },
      { at: 5, pos: [28, 44, 56], subj: [0, 0, -2] },
    ]);
    const route = path.route();
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      route.some(([px, , pz]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    const blocks = city(BASE, world.renderer, near, far, sees);
    // the kit's render is a strong peach: mute it so the tints read as cream, grey and white
    void loadModel(`${BASE}/bina.glb`).then((g) => {
      g.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const m = o.material as MeshStandardMaterial;
        if (!m.name.includes('plaster') || m.userData.muted) return;
        m.userData.muted = true;
        m.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.3) * 1.08;',
          );
        };
        m.needsUpdate = true;
      });
    });
    town.add(blocks);

    // a lamp over every entrance
    for (const b of near) {
      if (b === endB) continue;
      const face = b.x < 0 ? 1 : 3;
      const n = b.nz;
      const m = panelAt(b, face, Math.floor(n / 2), 0);
      const p = new Vector3(-1.5, 2.75, 0.35).applyMatrix4(m);
      const l = glow(0xffd9a6, 0.9, 1.6);
      l.position.copy(p);
      town.add(l);
    }

    /* ------------------------------------------------------- lamps and cars */
    const lamps: [number, number][] = [
      [-1, -12],
      [1, -2],
      [-1, 15],
      [1, 22],
      [-1, 36],
      [1, 50],
      [-1, 64],
    ];
    lamps.forEach(([sx, z], i) => {
      const l = streetLamp();
      l.position.set(sx * (KERB + 0.6), WALK, z);
      l.rotation.y = sx < 0 ? 0 : Math.PI;
      town.add(l);
      if (i < 4) {
        const p = new PointLight(0xffd29a, 40, 24, 1.6);
        p.position.set(sx * (KERB - 0.9), 7.2, z);
        town.add(p);
      }
    });
    const carW = realCar(BASE, 'sedan');
    carW.group.position.set(-(KERB - 1.05), 0, -13.5);
    carW.group.rotation.y = Math.PI / 2;
    const carQ = realCar(BASE, 'wagon');
    carQ.group.position.set(KERB - 1.05, 0, -6);
    carQ.group.rotation.y = -Math.PI / 2;
    const carP = realCar(BASE, 'wagon');
    carP.group.position.set(-(KERB - 1.05), 0, 26);
    carP.group.rotation.y = Math.PI / 2;
    const carS = realCar(BASE, 'sedan');
    carS.group.position.set(KERB - 1.05, 0, 30);
    carS.group.rotation.y = -Math.PI / 2;
    const carT = realCar(BASE, 'hatchback');
    carT.group.position.set(-(KERB - 1.05), 0, 41);
    carT.group.rotation.y = Math.PI / 2;
    town.add(carW.group, carQ.group, carP.group, carS.group, carT.group);
    // everyday paint for the cars of the street (the pack's sedan is taxi yellow)
    const paints: [Group, number][] = [
      [carW.group, 0x2c3e50],
      [carS.group, 0x8c8f93],
      [carT.group, 0x5b1f24],
    ];
    const repaint = () => {
      for (let i = paints.length - 1; i >= 0; i--) {
        const [g, c] = paints[i] ?? [];
        if (!g || c === undefined) continue;
        let done = false as boolean;
        g.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const m = o.material as MeshStandardMaterial;
          if (m.name.startsWith('Body')) {
            m.color.setHex(c);
            done = true;
          }
        });
        if (done) paints.splice(i, 1);
      }
    };

    /* ------------------------------------------------------- hand-placed windows */
    interface Win {
      group: Group;
      glass: Mesh[];
      /** Window opening in world space (centre) and its size. */
      at: Vector3;
      w: number;
      h: number;
      room: Mesh<PlaneGeometry, MeshBasicMaterial>;
      /** The frame's own (cloned) materials and their first colours, to char them. */
      frame: MeshStandardMaterial[];
      frameColor: Color[];
    }
    const roomMat = (c: number) => new MeshBasicMaterial({ color: c });
    const makeWin = (b: BuildingSpec, [f, i, k]: [number, number, number], room: number): Win => {
      const m = panelAt(b, f, i, k);
      const group = new Group();
      group.matrixAutoUpdate = false;
      group.matrix.copy(m);
      const quad = new Mesh(new PlaneGeometry(1, 1), roomMat(room));
      const win: Win = {
        group,
        glass: [],
        at: new Vector3(-1.5, 1.6, 0).applyMatrix4(m),
        w: 1.4,
        h: 1.8,
        room: quad,
        frame: [],
        frameColor: [],
      };
      group.add(quad);
      quad.position.set(-1.5, 1.6, -0.25);
      quad.scale.set(1.3, 1.7, 1);
      town.add(group);
      void kitPiece(BASE, `window_${windowOf(b)}`).then((piece: Object3D | null) => {
        if (!piece) return;
        piece.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const mesh = o as Mesh;
          if ((mesh.material as Material).name.includes('glass')) win.glass.push(mesh);
          else if (mesh.material instanceof MeshStandardMaterial) {
            const own = mesh.material.clone();
            mesh.material = own;
            win.frame.push(own);
            win.frameColor.push(own.color.clone());
          }
        });
        // measured before it joins the group: the box is in the panel's own space
        const bb = new Box3().setFromObject(piece);
        group.add(piece);
        const size = bb.getSize(new Vector3());
        const c = bb.getCenter(new Vector3());
        quad.position.set(c.x, c.y, -0.22);
        quad.scale.set(size.x * 0.9, size.y * 0.9, 1);
        win.w = size.x;
        win.h = size.y;
        win.at.copy(new Vector3(c.x, c.y, 0).applyMatrix4(m));
      });
      return win;
    };
    const outward = (b: BuildingSpec) => new Vector3(b.x < 0 ? 1 : -1, 0, 0);

    /* ------------------------------------------------------- 1. fire */
    const fireWin = makeWin(fireB, FIRE_AT, 0x3a2414);
    const out1 = outward(fireB);
    const fireAt = () => fireWin.at.clone().addScaledVector(out1, 0.25);
    // the opening: its centre on the wall, the wall's direction and where its top edge is
    const along1 = new Vector3(0, 0, 1);
    const flameMap = flameTexture();
    const lintel = () => fireWin.at.y + fireWin.h * 0.5;
    // tongues of flame: born in the opening, pushed out and up, they bend back onto the wall
    // above the lintel and lick up the facade; young puffs are hot (white-yellow), old ones red
    const FL0 = new Color(1.0, 0.72, 0.32);
    const FL1 = new Color(0.95, 0.32, 0.04);
    const FL2 = new Color(0.5, 0.07, 0.01);
    const flames = new Puffs(
      300,
      flameMap,
      true,
      (p) => {
        const o = fireWin.at;
        const u = Math.random() - 0.5;
        p.x = o.x + out1.x * (0.12 + Math.random() * 0.2);
        p.y = o.y - fireWin.h * 0.35 + Math.random() * fireWin.h * 0.75;
        p.z = o.z + along1.z * u * fireWin.w * 0.85;
        p.vx = out1.x * (0.15 + Math.random() * 0.4);
        p.vy = 1.2 + Math.random() * 1.2;
        p.vz = along1.z * u * 0.8;
        p.max = 0.8 + Math.random() * 0.8;
        p.size = 0.3 + Math.random() * 0.3;
        p.grow = 1.2;
      },
      (age, p, c) => {
        if (age < 0.25) c.copy(FL0).lerp(FL1, age / 0.25);
        else c.copy(FL1).lerp(FL2, Math.min(1, (age - 0.25) / 0.6));
        return (0.42 + p.seed * 0.2) * Math.min(1, age * 8) * (1 - age) ** 1.2;
      },
      (p, dt) => {
        // above the opening the wall turns the flame upwards and holds it close
        if (p.y > lintel() - 0.15) {
          const off = (p.x - fireWin.at.x) * out1.x;
          p.vx -= out1.x * Math.max(0, off - 0.15) * 10 * dt;
          p.vy += 4 * dt;
        } else p.vy += 1.2 * dt;
      },
    );
    flames.points.renderOrder = 3;
    // the hot heart in the opening: smaller, brighter, short-lived
    const core = new Puffs(
      small ? 60 : 110,
      flameMap,
      true,
      (p) => {
        const o = fireWin.at;
        p.x = o.x + out1.x * (0.08 + Math.random() * 0.1);
        p.y = o.y - fireWin.h * 0.3 + Math.random() * fireWin.h * 0.55;
        p.z = o.z + along1.z * (Math.random() - 0.5) * fireWin.w * 0.6;
        p.vx = out1.x * (0.2 + Math.random() * 0.4);
        p.vy = 0.9 + Math.random() * 0.8;
        p.vz = 0;
        p.max = 0.35 + Math.random() * 0.3;
        p.size = 0.28 + Math.random() * 0.22;
        p.grow = 0.3;
      },
      (age, p, c) => {
        c.copy(FL0).lerp(FL1, age);
        return (0.35 + p.seed * 0.15) * Math.min(1, age * 10) * (1 - age);
      },
    );
    core.points.renderOrder = 4;
    // thick smoke rolls out of the top of the opening, hugs the wall, then billows up and away
    const cloud = cloudTexture(21);
    const smoke = new Puffs(
      small ? 110 : 200,
      cloud,
      false,
      (p) => {
        const o = fireWin.at;
        p.x = o.x + out1.x * (0.2 + Math.random() * 0.3);
        p.y = lintel() - 0.2 + Math.random() * 0.4;
        p.z = o.z + along1.z * (Math.random() - 0.5) * fireWin.w * 0.8;
        p.vx = out1.x * (0.35 + Math.random() * 0.4);
        p.vy = 1.0 + Math.random() * 0.7;
        p.vz = 0.15 + (Math.random() - 0.5) * 0.4;
        p.max = 3.5 + Math.random() * 2.5;
        p.size = 1.1 + Math.random() * 0.6;
        p.grow = 3.2;
      },
      (age, p, c) => {
        // lit orange from below while it is close to the flames, then dark grey
        c.copy(SMOKE0).lerp(SMOKE1, Math.min(1, age * 4));
        return (0.85 + p.seed * 0.15) * Math.min(1, age * 6) * (1 - age) ** 0.8;
      },
    );
    smoke.drag = 0.15;
    smoke.pull.set(out1.x * 0.08, 0.25, 0.08);
    smoke.points.renderOrder = 2;
    const embers = new Swarm(
      small ? 40 : 80,
      0.09,
      (p) => {
        const o = fireAt();
        p.x = o.x + out1.x * 0.3;
        p.y = o.y + 0.6;
        p.z = o.z + (Math.random() - 0.5) * 1.2;
        p.vx = out1.x * Math.random() * 1.2;
        p.vy = 1.5 + Math.random() * 2.5;
        p.vz = (Math.random() - 0.5) * 1.2;
        p.max = 1.2 + Math.random() * 1.2;
      },
      (age, o) => o.setRGB(1, 0.62, 0.25).multiplyScalar(2.2 * (1 - age)),
    );
    town.add(smoke.points, flames.points, core.points, embers.points);
    const fireLight = new PointLight(0xff6a1a, 0, 20, 1.6);
    const fireGlow = glow(0xff6a1a, 2.2, 0.25);
    town.add(fireLight, fireGlow);
    const soot = new Mesh(
      new PlaneGeometry(2.4, 4.4),
      new MeshBasicMaterial({
        map: sootTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    town.add(soot);
    const roomBurn = new Color();
    const burnt = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshStandardMaterial({
        map: brokenGlass(7, 0.5),
        transparent: true,
        depthWrite: false,
        color: 0x2a2420,
        roughness: 0.4,
      }),
    );
    burnt.rotation.y = out1.x > 0 ? Math.PI / 2 : -Math.PI / 2;
    burnt.visible = false;
    town.add(burnt);

    /* ------------------------------------------------------- 2. flood */
    const water = new Flood(60, 150, Boolean(mirror));
    water.mesh.position.set(0, -1, 25);
    scene.add(water.mesh);
    const rainAt = new Vector3(0, 0, -6);
    const rain = makeRain(() => rainAt, small ? 520 : 1100);
    scene.add(rain.points);

    /* ------------------------------------------------------- 3. earthquake */
    // shear cracks between the windows of the block on the right, plaster on the pavement below.
    // One decal over panels 0–3 and storeys 1–4 of its street face, flat on the wall.
    const qFace = 3;
    const qFrame = panelAt(quakeB, qFace, 0, 1);
    const qW = 4 * PANEL;
    const qH = 4 * STOREY;
    const onWall = (x: number, y: number, out = 0.012) =>
      new Vector3(x - PANEL, y, out).applyMatrix4(qFrame);
    const decalMat = (map?: CanvasTexture) =>
      new MeshStandardMaterial({
        map: map ?? null,
        transparent: true,
        depthWrite: false,
        roughness: 1,
        opacity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
    const crackMesh = new Mesh(new PlaneGeometry(qW, qH), decalMat());
    crackMesh.matrixAutoUpdate = false;
    crackMesh.matrix
      .copy(qFrame)
      .multiply(new Matrix4().makeTranslation(qW / 2 - PANEL, qH / 2, 0.01));
    town.add(crackMesh);
    // the fallen patch sits on the pier between the two middle windows of the first floor
    const patchAt = { x: 2 * PANEL, y: 1.45, w: 1.3, h: 1.3 };
    const patchMesh = new Mesh(new PlaneGeometry(patchAt.w, patchAt.h), decalMat(spallTexture(41)));
    patchMesh.matrixAutoUpdate = false;
    patchMesh.matrix
      .copy(qFrame)
      .multiply(new Matrix4().makeTranslation(patchAt.x - PANEL, patchAt.y, 0.014));
    town.add(patchMesh);
    void kitPiece(BASE, `window_${windowOf(quakeB)}`).then((piece: Object3D | null) => {
      if (!piece) return;
      const bb = new Box3().setFromObject(piece);
      // openings of every window in the decal (panel j starts at x = 3j, storey k at y = 3k)
      const holes: Rect[] = [];
      const win = (j: number, k: number): Rect => ({
        x0: j * PANEL + PANEL + bb.min.x,
        x1: j * PANEL + PANEL + bb.max.x,
        y0: k * STOREY + bb.min.y,
        y1: k * STOREY + bb.max.y,
      });
      for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) holes.push(win(j, k));
      const cn = (j: number, k: number, corner: 'tl' | 'tr' | 'bl' | 'br'): [number, number] => {
        const w = win(j, k);
        return [corner[1] === 'l' ? w.x0 : w.x1, corner.startsWith('t') ? w.y1 : w.y0];
      };
      const P = (a: [number, number], b: [number, number], w: number) =>
        [a[0], a[1], b[0], b[1], w] as [number, number, number, number, number];
      const toward = (a: [number, number], dx: number, dy: number, w: number) =>
        P(a, [a[0] + dx, a[1] + dy], w);
      const ppm = small ? 64 : 90;
      crackMesh.material.map = crackDecal(
        qW,
        qH,
        ppm,
        holes,
        [
          // the big X between the two middle windows of the first and second floors
          P(cn(1, 0, 'tr'), cn(2, 1, 'bl'), 2.6),
          P(cn(2, 0, 'tl'), cn(1, 1, 'br'), 2.4),
          // and above it, fainter, between the second and third floors
          P(cn(1, 1, 'tr'), cn(2, 2, 'bl'), 1.8),
          P(cn(2, 1, 'tl'), cn(1, 2, 'br'), 1.6),
          // short ones dying out from other corners
          toward(cn(2, 0, 'br'), 0.9, -0.9, 1.8),
          toward(cn(0, 0, 'tr'), 0.7, 0.8, 1.4),
          toward(cn(3, 1, 'bl'), -0.6, -0.9, 1.4),
          toward(cn(1, 2, 'tr'), 0.5, 0.7, 1.2),
          toward(cn(2, 2, 'tl'), -0.4, 0.8, 1.1),
        ],
        31,
      );
      crackMesh.material.needsUpdate = true;
    });
    const spall = onWall(patchAt.x, patchAt.y, 0.05);
    const plaster = new MeshStandardMaterial({
      color: 0xc9c0b0,
      roughness: 0.95,
      flatShading: true,
    });
    const clay = new MeshStandardMaterial({ color: 0x8e4f35, roughness: 1, flatShading: true });
    const dr = rng(77);
    // about a square metre of render, 2–3 cm thick: flakes and crumbs, two bits of clay block
    const chunks = Array.from({ length: small ? 14 : 22 }, (_, i) => {
      const s = 0.03 + dr() * (i < 6 ? 0.1 : 0.05);
      const c = new Mesh(new DodecahedronGeometry(1, 0), i % 9 === 4 ? clay : plaster);
      c.scale.set(s * (1 + dr()), s * (0.25 + dr() * 0.3), s * (1 + dr()));
      const land = new Vector3(
        FRONT - 0.15 - dr() * dr() * 2.2,
        WALK + s * 0.2,
        spall.z + (dr() - 0.5) * 1.8,
      );
      const spin = new Vector3(dr() * 6, dr() * 6, dr() * 6);
      const from = spall
        .clone()
        .add(new Vector3(0, (dr() - 0.5) * patchAt.h, (dr() - 0.5) * patchAt.w));
      c.visible = false;
      town.add(c);
      return { c, from, land, spin, t0: 2.74 + dr() * 0.18 };
    });
    // dust: a soft grey-brown haze that falls from the wall and spreads low over the pavement
    const DUST = new Color(0.5, 0.45, 0.39);
    const dust = new Puffs(
      small ? 60 : 110,
      cloudTexture(57),
      false,
      (p) => {
        const top = Math.random() < 0.4;
        p.x = top ? spall.x - 0.3 : FRONT - 0.4 - Math.random() * 1.5;
        p.y = top ? spall.y + (Math.random() - 0.5) * 0.6 : WALK + 0.2 + Math.random() * 0.4;
        p.z = spall.z + (Math.random() - 0.5) * 2.4;
        p.vx = -0.15 - Math.random() * 0.3;
        p.vy = top ? -0.5 : 0.08 + Math.random() * 0.12;
        p.vz = (Math.random() - 0.5) * 0.4;
        p.max = 3 + Math.random() * 2;
        p.size = top ? 0.8 : 1.2;
        p.grow = 2.2;
      },
      (age, p, c) => {
        c.copy(DUST);
        return (p.y > 1.5 ? 0.07 : 0.16 + p.seed * 0.08) * Math.min(1, age * 5) * (1 - age);
      },
    );
    dust.drag = 0.5;
    town.add(dust.points);

    /* ------------------------------------------------------- 4. burglary */
    const thiefWin = makeWin(thiefB, THIEF_AT, 0x07080c);
    const out4 = outward(thiefB);
    const thief = realPerson(BASE, 'insan', 0.16);
    town.add(thief.group);
    const bag = box(
      0.42,
      0.34,
      0.26,
      new MeshStandardMaterial({ color: 0x141416, roughness: 0.7 }),
      0.05,
      0.62,
      -0.32,
    );
    bag.visible = false;
    thief.group.add(bag);
    const torch = glow(0xfff2cf, 0.7, 1.4);
    town.add(torch);
    // glass on the pavement: bright where the floodlight catches it
    const glassM = new MeshStandardMaterial({
      color: 0xe8f2fa,
      emissive: 0x2a3640,
      roughness: 0.12,
      metalness: 0.3,
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
    });
    const gr = rng(5);
    const pieces = Array.from({ length: small ? 16 : 26 }, () => {
      // triangular, irregular shards
      const g = new Mesh(new CircleGeometry(0.05 + gr() * 0.09, 3, gr() * 6), glassM);
      g.scale.set(1, 0.4 + gr() * 0.9, 1);
      g.rotation.set(-Math.PI / 2 + (gr() - 0.5) * 0.25, (gr() - 0.5) * 0.25, gr() * Math.PI * 2);
      g.visible = false;
      town.add(g);
      return { g, dx: 0.1 + gr() * gr() * 1.3, dz: (gr() - 0.5) * 1.5 };
    });
    // what is left of the pane: jagged glass round a hole
    const pane = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshStandardMaterial({
        map: brokenGlass(),
        emissiveMap: brokenGlass(),
        emissive: 0x55606a,
        transparent: true,
        depthWrite: false,
        color: 0xc4d0d8,
        roughness: 0.1,
        metalness: 0.2,
      }),
    );
    pane.rotation.y = out4.x > 0 ? Math.PI / 2 : -Math.PI / 2;
    pane.visible = false;
    town.add(pane);
    const shards = makeSparks(() => thiefWin.at, small ? 50 : 90, 0xcfe6ff);
    town.add(shards.points);
    // the motion-sensor lamp above the window lights the pavement once the glass breaks
    const sensorAt = thiefWin.at
      .clone()
      .add(new Vector3(0, 2.2, 0))
      .addScaledVector(out4, 0.2);
    const sensor = new SpotLight(0xf4f6ff, 0, 18, 0.75, 0.5, 1.3);
    sensor.position.copy(sensorAt);
    sensor.target.position.copy(sensorAt.clone().addScaledVector(out4, 4).setY(0));
    const sensorHead = box(
      0.3,
      0.16,
      0.2,
      new MeshStandardMaterial({ color: 0x24262a, roughness: 0.5 }),
    );
    sensorHead.position.copy(sensorAt);
    const sensorGlow = glow(0xf4f6ff, 0.7, 1.6);
    sensorGlow.position
      .copy(sensorAt)
      .addScaledVector(out4, 0.12)
      .add(new Vector3(0, -0.1, 0));
    town.add(sensor, sensor.target, sensorHead, sensorGlow);

    /* ------------------------------------------------------- 5. shields */
    const guarded = near.filter((b) => b.z < 46);
    const shields = guarded.map((b) => {
      const d = makeShield(1, 0xff8a5c);
      d.position.set(b.x, 0, b.z);
      d.scale.setScalar(0.001);
      scene.add(d);
      const rx = (b.nx * PANEL) / 2 + 0.6;
      const rz = (b.nz * PANEL) / 2 + 0.6;
      const delay = Math.min(1, Math.hypot(b.x, b.z - END) / 70);
      return { d, size: new Vector3(rx, b.floors * STOREY + 2.5, rz), delay };
    });

    const bg = new Color();
    const nightC = new Color(0x0b0a12);
    const dawnC = new Color(0x8b7c90);
    const town0 = town.position.clone();
    let last = 0;
    let broke = false;
    return ({ s, t, dt }) => {
      path.apply(camera, s);
      if (paints.length) repaint();
      night.position.copy(camera.position);
      dawn.position.copy(camera.position);

      /* dawn for the closing shot */
      const sunrise = seg(s, 4.35, 5);
      dawn.material.opacity = sunrise;
      bg.copy(nightC).lerp(dawnC, sunrise);
      if (scene.fog) scene.fog.color.copy(bg);
      hemi.intensity = lerp(0.5, 1.5, sunrise);
      moonLight.intensity = lerp(0.3, 1.4, sunrise);
      moonLight.color.setHex(sunrise > 0.5 ? 0xffc9a0 : 0x8a9ad8);

      /* 1: a fire in a third-floor flat breaks the glass and climbs the facade */
      const burn = bump(s, 0.5, 0.9, 1.55, 1.95);
      const at = fireAt();
      flames.rate = burn * 220;
      core.rate = burn * (small ? 90 : 160);
      smoke.rate = bump(s, 0.55, 0.95, 2.0, 2.6) * (small ? 22 : 38);
      embers.rate = burn * (small ? 14 : 26);
      flicker(fireLight, t, burn * 50, 0.5);
      fireLight.position
        .copy(at)
        .addScaledVector(out1, 1.4)
        .add(new Vector3(0, 0.6, 0));
      fireGlow.position.copy(at).addScaledVector(out1, 0.4);
      fireGlow.visible = burn > 0.02;
      fireGlow.scale.setScalar(2.2 + Math.sin(t * 13) * 0.25);
      const glow1 = 0.65 + 0.35 * Math.sin(t * 19) * Math.sin(t * 7.3);
      if (burn > 0.02)
        roomBurn.setRGB(1.2 * glow1, 0.36 * glow1, 0.05 * glow1).multiplyScalar(burn);
      else roomBurn.setHex(s > 1.5 && sunrise < 0.6 ? 0x050404 : 0x3a2414);
      fireWin.room.material.color.copy(roomBurn);
      fireWin.glass.forEach((g) => (g.visible = s < 0.78 || sunrise > 0.6));
      // the frame chars black while it burns; jagged, sooty glass is left in it
      const charred = seg(s, 0.75, 1.0) * (1 - sunrise);
      fireWin.frame.forEach((m, i) =>
        m.color.copy(fireWin.frameColor[i] ?? m.color).lerp(CHAR, charred),
      );
      burnt.visible = s > 0.78 && sunrise < 0.6;
      burnt.position.copy(fireWin.at).addScaledVector(out1, -0.02);
      burnt.scale.set(fireWin.w * 0.62, fireWin.h * 0.8, 1);
      const sooty = seg(s, 0.75, 1.7) * (1 - sunrise);
      soot.material.opacity = sooty * 0.95;
      soot.position
        .copy(fireWin.at)
        .addScaledVector(out1, 0.04)
        .add(new Vector3(0, 1.75, 0));
      soot.rotation.y = out1.x > 0 ? Math.PI / 2 : -Math.PI / 2;

      /* 2: rain sets in and the street floods; one level everywhere, then it drains away */
      rainAt.copy(camera.position).setY(0);
      rain.rate = bump(s, 1.4, 1.75, 2.45, 2.75) * (small ? 460 : 1000);
      const level = lerp(-0.3, 0.58, seg(s, 1.55, 2.05)) - 0.9 * seg(s, 2.55, 2.95);
      water.update(t, level);
      if (mirror) mirror.position.y = level > 0.02 ? level - 0.01 : -0.005;
      carW.blink(s > 1.85 && s < 2.7 && Math.sin(t * 7) > 0);

      /* 3: the ground shakes, the facade cracks and render falls onto the pavement */
      const quake = bump(s, 2.55, 2.7, 3.05, 3.3);
      const healed = sunrise;
      town.position.copy(town0);
      if (quake > 0.01) {
        town.position.x += (Math.sin(t * 41) * 0.05 + Math.sin(t * 17) * 0.03) * quake;
        town.position.z += Math.cos(t * 37) * 0.04 * quake;
        camera.position.x += Math.sin(t * 53) * 0.07 * quake;
        camera.position.y += Math.sin(t * 47) * 0.05 * quake;
      }
      crackMesh.material.opacity = seg(s, 2.66, 2.82) * (1 - healed);
      patchMesh.material.opacity = seg(s, 2.73, 2.76) * (1 - healed);
      chunks.forEach(({ c, from, land, spin, t0 }) => {
        const k = seg(s, t0, t0 + 0.12);
        c.visible = s > t0 && healed < 0.5;
        const lin = Math.min(1, Math.max(0, (s - t0) / 0.12));
        c.position.set(
          lerp(from.x, land.x, k),
          lerp(from.y, land.y, lin * lin),
          lerp(from.z, land.z, k),
        );
        c.rotation.set(spin.x * k, spin.y * k, spin.z * k);
      });
      dust.rate = bump(s, 2.72, 2.85, 3.1, 3.4) * (small ? 16 : 28);
      const alarm = s > 2.72 && s < 3.6 && Math.sin(t * 9) > 0;
      carQ.blink(alarm);

      /* 4: the burglar walks up, breaks the window, climbs in and runs off with a bag */
      const come = seg(s, 3.3, 3.82);
      const run = seg(s, 4.16, 4.5);
      const inRoom = s > 4.05 && s < 4.15;
      thief.group.visible = s > 3.25 && s < 4.55 && !inRoom;
      bag.visible = s > 4.12;
      const wx = thiefWin.at.x + out4.x * 0.75;
      const wz = thiefWin.at.z;
      if (run > 0) {
        thief.group.position.set(wx + out4.x * 0.6 * run, WALK, lerp(wz, wz + 16, run));
        thief.group.rotation.y = -Math.PI / 2;
      } else {
        thief.group.position.set(wx, WALK, lerp(wz + 17, wz, come));
        thief.group.rotation.y = come < 1 ? Math.PI / 2 : out4.x > 0 ? Math.PI : 0;
      }
      const moving = (come > 0 && come < 1) || (run > 0 && run < 1);
      thief.walk(dt, moving ? (run > 0 ? 1.9 : 1) : 0);
      if (s >= 3.88 && last < 3.88 && !broke) {
        shards.burst(small ? 50 : 90);
        broke = true;
      }
      if (s < 3.8) broke = false;
      const broken = s > 3.88 && healed < 0.5;
      thiefWin.glass.forEach((g) => (g.visible = !broken));
      pane.visible = broken;
      pane.position.copy(thiefWin.at).addScaledVector(out4, -0.03);
      pane.scale.set(thiefWin.w * 0.8, thiefWin.h * 0.86, 1);
      pieces.forEach(({ g, dx, dz }) => {
        g.visible = broken;
        g.position.set(thiefWin.at.x + out4.x * dx, WALK + 0.012, thiefWin.at.z + dz);
      });
      const lit = s > 3.88 && s < 4.7 ? 1 : 0;
      sensor.intensity = lit * 120;
      sensorGlow.visible = lit > 0;
      // a torch moves inside the dark room while he is in there
      torch.visible = inRoom;
      torch.position
        .copy(thiefWin.at)
        .addScaledVector(out4, -0.6)
        .add(new Vector3(0, Math.sin(t * 5) * 0.2 - 0.2, Math.sin(t * 3) * 0.4));

      /* 5: dawn, and a shield over every block in the street */
      shields.forEach(({ d, size, delay }) => {
        const k = Math.max(0.001, seg(s, 4.45 + delay * 0.3, 4.75 + delay * 0.3));
        d.scale.set(size.x * k, size.y * k, size.z * k);
        d.rotation.y = t * 0.12;
      });

      const hpx = world.renderer.domElement.height;
      for (const f of [flames, core, smoke, dust]) {
        f.fit(hpx, camera.fov);
        f.update(dt);
      }
      embers.update(dt);
      rain.update(dt);
      shards.update(dt);
      last = s;
    };
  });
};

export default init;
