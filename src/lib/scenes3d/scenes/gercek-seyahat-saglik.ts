/**
 * Seyahat sağlık, realistic take ("Gerçek Yolculuk"): the Küçük Gezegen story in a real world at
 * sunset. A passport on a desk by the terminal window gets its visa stamp → a real airliner takes
 * off and flies above a sea of clouds → it lands beside a foreign old town, where an ambulance
 * waits at a clinic on the square → an air ambulance flies the traveller home calmly and lands at
 * the home airport. Stations: 0 opening, 1 visa, 2 the trip, 3 care abroad, 4 the way home,
 * 5 closing.
 */
import {
  BackSide,
  BufferAttribute,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  SpotLight,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import type { SceneInit } from '../core';
import { box, clamp, lerp, PointLight, rng, seg } from '../sinema/kit';
import { addBloom, glow, loadTexture, modelBase, realCar, realPersonCopy } from '../sinema/real';
import { type BuildingSpec, city, PANEL, STOREY } from '../sinema/kent';
import { prop, surface } from '../sinema/esya';
import { cloudSea, floodMast, runway, skyPanorama } from '../sinema/gok';
import { cinema } from '../sinema/run';

/* -------------------------------------------------------------- the world map (metres) */

/** The desk by the terminal glass at home. */
const DESK = new Vector3(0, 0, -114.8);
/** The old town's square abroad and the runway beside the town. */
const SQ = new Vector3(6000, 0, 450);
const TOWN_RUNWAY = new Vector3(6000, 0, 0);
/** Low sun in the west-south-west: ahead on the way out, behind on the way home. */
const SUN = new Vector3(0.67, 0.06, 0.74).normalize();
/** The panorama as photographed already has its sun in the direction of SUN. */
const SKY_TURN = 0;
const DECK_Y = 470;
/** Gate stands on the home apron (x of each lead-in line); the second is ours. */
const STANDS = [-55, 3.5, 62, 120];
/** Desk-local spots of the rubber stamp: resting, above the visa page, on the page. */
const STAMP_REST = new Vector3(-0.21, 0.76, -0.06);
const STAMP_ON = new Vector3(-0.051, 0.7672, 0.002);
const STAMP_UP = STAMP_ON.clone().setY(0.84);
const STAMP_AT = new Vector3();

const smooth = (t: number) => t * t * (3 - 2 * t);

/* -------------------------------------------------------------- flight paths */

interface Flight {
  at: (s: number) => Vector3;
  heading: (s: number) => Vector3;
}

/**
 * Roll along the runway (accelerating), fly the curve, then roll out after touchdown. `times`
 * maps station positions to the share of the airborne curve already flown.
 */
function flight(
  start: number,
  lift: number,
  air: Vector3[],
  times: [number, number][],
  rollOut: number,
): Flight {
  const curve = new CatmullRomCurve3(air, false, 'centripetal');
  const first = air[0] ?? new Vector3();
  const last = air[air.length - 1] ?? new Vector3();
  const [s0 = 0] = times[0] ?? [];
  const [s1 = 0] = times[times.length - 1] ?? [];
  const dir = Math.sign(first.x - start) || 1;
  const u = (s: number) => {
    for (let i = 0; i < times.length - 1; i++) {
      const [a, ua] = times[i] ?? [0, 0];
      const [b, ub] = times[i + 1] ?? [1, 1];
      if (s <= b) return lerp(ua, ub, clamp((s - a) / (b - a)));
    }
    return 1;
  };
  const at = (s: number) => {
    if (s <= s0) {
      const k = seg(s, lift, s0);
      return new Vector3(lerp(start, first.x, k * k), 0, first.z);
    }
    if (s >= s1) {
      const k = seg(s, s1, s1 + 0.2);
      return new Vector3(last.x + dir * rollOut * (1 - (1 - k) * (1 - k)), 0, last.z);
    }
    return curve.getPointAt(u(s));
  };
  const heading = (s: number) => {
    if (s <= s0 || s >= s1) return new Vector3(dir, 0, 0);
    return curve.getTangentAt(u(s));
  };
  return { at, heading };
}

/** Puts an aircraft on its path, nose along the heading. */
function fly(o: Object3D, f: Flight, s: number) {
  const p = f.at(s);
  const h = f.heading(s);
  o.position.copy(p);
  o.up.set(0, 1, 0);
  // airliners climb nose-up but descend almost level: damp the pitch on the way down
  const d = h.clone();
  if (d.y < 0) d.y *= 0.3;
  o.lookAt(p.clone().add(d));
}

/* -------------------------------------------------------------- the passport */

/** A page's print: a faint security pattern, ruled fields, earlier stamps on the left page. */
function pageTexture(right: boolean): CanvasTexture {
  const W = 352;
  const H = 500;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#efe9dc';
    g.fillRect(0, 0, W, H);
    // fine wavy lines, the usual background print of travel documents (no emblem, no country)
    g.lineWidth = 1;
    for (let k = 0; k < 60; k++) {
      g.strokeStyle = k % 2 ? 'rgba(120,150,170,0.16)' : 'rgba(190,140,150,0.14)';
      g.beginPath();
      for (let x = 0; x <= W; x += 6) {
        const y = k * 9 + Math.sin(x * 0.045 + k * 0.7) * 5 + Math.sin(x * 0.013 + k) * 4;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    if (right) {
      // visa page: a frame, ruled fields and a photo window
      g.strokeStyle = 'rgba(80,90,110,0.55)';
      g.lineWidth = 2;
      g.strokeRect(18, 24, W - 36, H - 150);
      g.fillStyle = 'rgba(160,165,175,0.45)';
      g.fillRect(30, 44, 84, 108);
      g.fillStyle = 'rgba(110,115,125,0.35)';
      g.beginPath();
      g.arc(72, 86, 20, 0, Math.PI * 2);
      g.fill();
      g.fillRect(44, 112, 56, 40);
      g.fillStyle = 'rgba(60,70,90,0.5)';
      for (let k = 0; k < 7; k++) {
        g.fillRect(130, 52 + k * 16, 150 - (k % 3) * 30, 3);
      }
      for (let k = 0; k < 5; k++) g.fillRect(30, 180 + k * 22, W - 70 - (k % 2) * 60, 3);
      // two machine-readable lines at the foot
      g.font = '15px monospace';
      g.fillStyle = 'rgba(40,45,60,0.75)';
      g.fillText('V<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<', 16, H - 92);
      g.fillText('<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<', 16, H - 70);
    } else {
      // earlier trips: two faded entry stamps at odd angles
      const r = rng(4);
      for (const [x, y, col, a] of [
        [110, 140, 'rgba(40,90,70,0.55)', -0.3],
        [230, 330, 'rgba(120,40,60,0.5)', 0.4],
      ] as const) {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.strokeStyle = col;
        g.fillStyle = col;
        g.lineWidth = 3;
        if (r() < 0.5) {
          g.beginPath();
          g.arc(0, 0, 52, 0, Math.PI * 2);
          g.stroke();
          g.beginPath();
          g.arc(0, 0, 40, 0, Math.PI * 2);
          g.stroke();
        } else {
          g.strokeRect(-62, -36, 124, 72);
        }
        g.font = 'bold 15px sans-serif';
        g.textAlign = 'center';
        g.fillText('12.06.2025', 0, 6);
        g.restore();
      }
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The new entry stamp: a double ring, a small aircraft, the date; ink with uneven pressure. */
function stampTexture(): CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (g) {
    g.translate(S / 2, S / 2);
    g.strokeStyle = g.fillStyle = 'rgb(48,58,150)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, 112, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 92, 0, Math.PI * 2);
    g.stroke();
    // a small aircraft seen from above
    g.beginPath();
    g.ellipse(0, -36, 7, 30, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(-40, -34);
    g.lineTo(40, -34);
    g.lineTo(4, -46);
    g.lineTo(-4, -46);
    g.closePath();
    g.fill();
    g.fillRect(-14, -12, 28, 5);
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    g.fillText('GİRİŞ', 0, 26);
    g.font = 'bold 22px sans-serif';
    g.fillText('17.12.2026', 0, 58);
    // uneven ink: rub some of it away
    g.globalCompositeOperation = 'destination-out';
    const r = rng(9);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.6})`;
      g.fillRect(-S / 2 + r() * S, -S / 2 + r() * S, 1 + r() * 3, 1 + r() * 2);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A page surface that rises from the spine and lies flat beyond: an open booklet's curve. */
function pageGeometry(w: number, d: number, side: 1 | -1): PlaneGeometry {
  const geo = new PlaneGeometry(w, d, 24, 1);
  geo.rotateX(-Math.PI / 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + w / 2; // 0 at the spine side … w at the outer edge
    const from = side > 0 ? x : w - x;
    p.setY(i, 0.0042 * (1 - Math.exp(-from / 0.011)));
  }
  geo.computeVertexNormals();
  return geo;
}

interface Passport {
  group: Group;
  ink: MeshBasicMaterial;
}

/** An open, generic passport-like booklet: leather cover, page block, printed pages. */
function passport(base: string): Passport {
  const g = new Group();
  const W = 0.088;
  const D = 0.125;
  const cover = surface(base, {
    map: 'deri',
    normal: 'deri-n',
    repeat: [0.4, 0.5],
    roughness: 0.6,
  });
  cover.color.set(0x2a3858);
  const edge = new MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.95 });
  for (const side of [-1, 1] as const) {
    g.add(box(W + 0.003, 0.0012, D + 0.004, cover, side * (W / 2 + 0.0005), 0.0006, 0));
    // the stack of pages under the open spread
    g.add(box(W - 0.008, 0.0024, D - 0.002, edge, side * (W / 2 + 0.002), 0.0024, 0));
    const page = new Mesh(
      pageGeometry(W - 0.002, D - 0.003, side),
      new MeshStandardMaterial({ map: pageTexture(side > 0), color: 0xc9c2b4, roughness: 0.9 }),
    );
    page.position.set(side * (W / 2), 0.0024, 0);
    g.add(page);
  }
  const ink = new MeshBasicMaterial({
    map: stampTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const mark = new Mesh(new PlaneGeometry(0.046, 0.046), ink);
  mark.rotation.set(-Math.PI / 2, 0, 0.18);
  mark.position.set(W * 0.55, 0.0068, 0.024);
  g.add(mark);
  return { group: g, ink };
}

/** A rubber stamp with a turned wooden handle, metal collar and black rubber foot. */
function rubberStamp(base: string): Group {
  const g = new Group();
  const wood = surface(base, { map: 'masa', repeat: [1, 2], roughness: 0.45 });
  wood.color.set(0x8a5a36);
  const pts = [
    [0.0, 0.016],
    [0.008, 0.017],
    [0.007, 0.03],
    [0.0065, 0.05],
    [0.011, 0.066],
    [0.015, 0.08],
    [0.014, 0.092],
    [0.008, 0.1],
    [0.0, 0.102],
  ].map(([r = 0, y = 0]) => new Vector2(r, y));
  g.add(new Mesh(new LatheGeometry(pts, 28), wood));
  const metal = new MeshStandardMaterial({ color: 0x9a9690, roughness: 0.35, metalness: 0.9 });
  const collar = new Mesh(new CylinderGeometry(0.017, 0.017, 0.008, 28), metal);
  collar.position.y = 0.012;
  const foot = new Mesh(
    new CylinderGeometry(0.024, 0.024, 0.008, 32),
    new MeshStandardMaterial({ color: 0x2b2522, roughness: 0.7 }),
  );
  foot.position.y = 0.004;
  const pad = new Mesh(
    new CylinderGeometry(0.0235, 0.0235, 0.002, 32),
    new MeshStandardMaterial({ color: 0x1d2350, roughness: 0.9 }),
  );
  pad.position.y = 0.001;
  g.add(collar, foot, pad);
  return g;
}

/* -------------------------------------------------------------- town pieces */

/** A hipped roof of clay tiles over a w × d footprint, eaves at y = 0. */
function hipRoof(w: number, d: number, h: number, mat: MeshStandardMaterial): Mesh {
  const W = w / 2 + 0.35;
  const D = d / 2 + 0.35;
  const ridge = Math.max(0, (Math.max(W, D) - Math.min(W, D)) * 0.9);
  const along = W >= D;
  const rx = along ? ridge / 2 : 0;
  const rz = along ? 0 : ridge / 2;
  const v = [
    [-W, 0, -D],
    [W, 0, -D],
    [W, 0, D],
    [-W, 0, D],
    [-rx, h, -rz],
    [rx, h, rz],
  ];
  // faces (counter-clockwise from outside)
  const f = along
    ? [
        [3, 2, 5, 3, 5, 4], // +z side
        [1, 0, 4, 1, 4, 5], // -z side
        [2, 1, 5],
        [0, 3, 4],
      ]
    : [
        [2, 1, 5, 2, 5, 4],
        [0, 3, 4, 0, 4, 5],
        [3, 2, 4],
        [1, 0, 5],
      ];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const face of f)
    for (const i of face) {
      const p = v[i] ?? [0, 0, 0];
      pos.push(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
      // tiles run down the slope: world-scaled, 2.2 m per texture repeat
      uv.push(((p[0] ?? 0) + (p[2] ?? 0)) / 2.2, (p[1] ?? 0) / 1.6 + Math.abs(p[2] ?? 0) / 2.2);
    }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return new Mesh(geo, mat);
}

/** A glowing green cross on a light box: the generic sign of a clinic or pharmacy. */
function crossSign(): Group {
  const g = new Group();
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = '#0c1a12';
    x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#3dff8a';
    x.fillRect(22, 6, 20, 52);
    x.fillRect(6, 22, 52, 20);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const face = new MeshBasicMaterial({ map: t, color: new Color(1.6, 1.6, 1.6) });
  const frame = new MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.4, metalness: 0.6 });
  g.add(box(0.9, 0.9, 0.16, frame, 0, 0, 0));
  for (const z of [-0.085, 0.085]) {
    const p = new Mesh(new PlaneGeometry(0.8, 0.8), face);
    p.position.z = z;
    if (z < 0) p.rotation.y = Math.PI;
    g.add(p);
  }
  g.add(box(0.06, 0.06, 0.7, frame, 0, 0, -0.42));
  const halo = glow(0x3dff8a, 2.2, 0.9);
  g.add(halo);
  return g;
}

/** A wall lantern: small dark box with a warm glow below a bracket. */
function lantern(): Group {
  const g = new Group();
  const iron = new MeshStandardMaterial({ color: 0x1e1f22, roughness: 0.5, metalness: 0.6 });
  g.add(box(0.05, 0.05, 0.5, iron, 0, 0.2, 0.25));
  g.add(box(0.26, 0.4, 0.26, iron, 0, 0, 0.5));
  const lamp = glow(0xffc77a, 1.4, 2.4);
  lamp.position.set(0, -0.02, 0.5);
  g.add(lamp);
  return g;
}

/* -------------------------------------------------------------- city lights far away */

function townLights(centre: Vector3, n: number, r0: number, r1: number, seed: number): Points {
  const r = rng(seed);
  const p: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = r0 + Math.pow(r(), 0.6) * (r1 - r0);
    p.push(centre.x + Math.cos(a) * d, 1.5, centre.z + Math.sin(a) * d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  return new Points(
    g,
    new PointsMaterial({ color: 0xffc98a, size: 2.2, sizeAttenuation: false, fog: true }),
  );
}

/* -------------------------------------------------------------- airport pieces */

/** Light apron concrete: 5 m slabs with dark joints, a little wear and a few oil stains. */
function slabTexture(): CanvasTexture {
  const n = 512;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  const r = rng(31);
  if (x) {
    const cell = n / 4;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const v = 176 + Math.floor(r() * 18);
        x.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        x.fillRect(i * cell, j * cell, cell, cell);
      }
    for (let k = 0; k < 2600; k++) {
      const v = 140 + Math.floor(r() * 90);
      x.fillStyle = `rgba(${v},${v},${v - 4},0.18)`;
      x.fillRect(r() * n, r() * n, 1 + r() * 2, 1 + r() * 2);
    }
    for (let k = 0; k < 5; k++) {
      const g = x.createRadialGradient(r() * n, r() * n, 0, r() * n, r() * n, 18 + r() * 30);
      g.addColorStop(0, 'rgba(60,56,50,0.22)');
      g.addColorStop(1, 'rgba(60,56,50,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, n, n);
    }
    x.fillStyle = 'rgba(70,68,64,0.85)';
    for (let i = 0; i <= 4; i++) {
      x.fillRect(i * cell - 1, 0, 2, n);
      x.fillRect(0, i * cell - 1, n, 2);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A passenger boarding bridge from the terminal glass to the front door of a parked jet. */
function jetBridge(from: Vector3, to: Vector3): Group {
  const g = new Group();
  const skin = new MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.45, metalness: 0.5 });
  const dark = new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6, metalness: 0.4 });
  const pane = new MeshStandardMaterial({
    color: 0x26323e,
    roughness: 0.1,
    metalness: 0.3,
    emissive: 0xffd9a8,
    emissiveIntensity: 0.25,
  });
  const d = to.clone().sub(from);
  const len = Math.hypot(d.x, d.z);
  const tube = new Group();
  tube.add(box(2.8, 2.9, len, skin, 0, 0, 0));
  // a band of windows along both sides
  for (const s of [-1, 1]) tube.add(box(0.05, 0.7, len - 1.2, pane, s * 1.42, 0.45, 0));
  tube.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  tube.rotation.y = Math.atan2(d.x, d.z);
  tube.rotation.x = -Math.atan2(d.y, len);
  g.add(tube);
  // the cab at the aircraft end and the rotunda at the terminal end
  const cab = box(3.6, 3.2, 3.2, skin, 0, 0, 0);
  cab.position.copy(to);
  g.add(cab);
  const rot = new Mesh(new CylinderGeometry(2.4, 2.4, 3.4, 20), skin);
  rot.position.copy(from);
  g.add(rot);
  g.add(box(0.7, from.y - 1.7, 0.7, dark, from.x, (from.y - 1.7) / 2, from.z));
  // the drive leg near the cab: post, bogie, two wheels
  const leg = to.clone().lerp(from, 0.22);
  g.add(box(0.5, leg.y - 1.5, 0.5, dark, leg.x, (leg.y - 1.5) / 2 + 0.6, leg.z));
  g.add(box(3.4, 0.5, 1.0, dark, leg.x, 0.75, leg.z));
  for (const s of [-1, 1]) {
    const w = new Mesh(new CylinderGeometry(0.5, 0.5, 0.4, 16), dark);
    w.rotation.z = Math.PI / 2;
    w.position.set(leg.x + s * 1.3, 0.5, leg.z);
    g.add(w);
  }
  return g;
}

/** Plain ground vehicles in white and grey: a push-back tug, a stairs truck, baggage carts. */
function groundVehicles(): { tug: Group; stairs: Group; carts: Group } {
  const white = new MeshStandardMaterial({ color: 0xd8d8d4, roughness: 0.5, metalness: 0.2 });
  const grey = new MeshStandardMaterial({ color: 0x5a5e64, roughness: 0.6, metalness: 0.4 });
  const tyre = new MeshStandardMaterial({ color: 0x18191b, roughness: 0.9 });
  const glass = new MeshStandardMaterial({ color: 0x1d2630, roughness: 0.1, metalness: 0.5 });
  const wheels = (g: Group, xs: number[], half: number, r: number) => {
    for (const x of xs)
      for (const s of [-1, 1]) {
        const w = new Mesh(new CylinderGeometry(r, r, 0.35, 14), tyre);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, r, s * half);
        g.add(w);
      }
  };
  const tug = new Group();
  tug.add(box(5.2, 1.0, 2.5, white, 0, 0.85, 0));
  tug.add(box(1.4, 0.9, 2.0, glass, -1.6, 1.8, 0));
  wheels(tug, [-1.7, 1.7], 1.2, 0.5);
  const stairs = new Group();
  stairs.add(box(6, 1.2, 2.3, white, 0, 1.0, 0));
  stairs.add(box(1.8, 1.3, 2.2, white, -2.2, 2.2, 0));
  stairs.add(box(1.4, 0.7, 2.1, glass, -2.2, 2.4, 0));
  const flight = box(5.2, 0.25, 1.6, grey, 0, 0, 0);
  flight.position.set(1.2, 2.9, 0);
  flight.rotation.z = 0.42;
  stairs.add(flight);
  for (const s of [-1, 1]) {
    const rail = box(5.2, 0.06, 0.06, grey, 0, 0, 0);
    rail.position.set(1.2, 3.85, s * 0.8);
    rail.rotation.z = 0.42;
    stairs.add(rail);
  }
  stairs.add(box(1.4, 0.2, 1.7, grey, 3.6, 3.9, 0));
  wheels(stairs, [-2.2, 2.0], 1.1, 0.45);
  const carts = new Group();
  for (let i = 0; i < 3; i++) {
    const c = new Group();
    c.add(box(2.6, 0.12, 1.5, grey, 0, 0.55, 0));
    c.add(box(2.6, 1.3, 0.06, grey, 0, 1.2, -0.72));
    c.add(box(0.8, 0.5, 0.5, white, -0.5, 0.9, 0.1), box(0.7, 0.45, 0.55, white, 0.5, 0.85, -0.1));
    c.add(box(2.6, 0.06, 1.5, grey, 0, 1.85, 0));
    wheels(c, [-0.9, 0.9], 0.6, 0.22);
    c.position.x = i * 3.3;
    carts.add(c);
  }
  return { tug, stairs, carts };
}

/** A hangar with a curved roof, its big doors facing +z. */
function hangar(w: number, h: number, d: number): Group {
  const g = new Group();
  const wall = new MeshStandardMaterial({ color: 0xaeb1b4, roughness: 0.6, metalness: 0.3 });
  const door = new MeshStandardMaterial({ color: 0x7d838a, roughness: 0.5, metalness: 0.5 });
  g.add(box(w, h, d, wall, 0, h / 2, 0));
  // half a cylinder, axis along the depth, the round side up, flattened to a low arch
  const arch = new CylinderGeometry(w / 2, w / 2, d, 32, 1, false, 0, Math.PI);
  arch.rotateX(Math.PI / 2);
  arch.rotateZ(Math.PI / 2);
  const roof = new Mesh(arch, wall);
  roof.scale.set(1, 0.22, 1);
  roof.position.y = h;
  g.add(roof);
  g.add(box(w * 0.86, h * 0.86, 0.3, door, 0, h * 0.43, d / 2 + 0.1));
  for (let i = 1; i < 6; i++)
    g.add(box(0.15, h * 0.86, 0.4, wall, -w * 0.43 + (i * w * 0.86) / 6, h * 0.43, d / 2 + 0.2));
  return g;
}

/** A control tower: concrete shaft, a lit glass cab and a flat roof. */
function tower(h: number): Group {
  const g = new Group();
  const conc = new MeshStandardMaterial({ color: 0xc4c0b8, roughness: 0.8 });
  const glass = new MeshStandardMaterial({
    color: 0x203040,
    roughness: 0.05,
    metalness: 0.5,
    emissive: 0x9fc8ff,
    emissiveIntensity: 0.35,
  });
  const shaft = new Mesh(new CylinderGeometry(2.6, 3.2, h, 16), conc);
  shaft.position.y = h / 2;
  const cab = new Mesh(new CylinderGeometry(5.2, 4.2, 4, 10), glass);
  cab.position.y = h + 2.2;
  const lid = new Mesh(new CylinderGeometry(5.8, 5.8, 0.8, 10), conc);
  lid.position.y = h + 4.6;
  const base = new Mesh(new CylinderGeometry(4.8, 4.8, 1.2, 10), conc);
  base.position.y = h;
  g.add(shaft, base, cab, lid);
  const beacon = glow(0xff3020, 2, 2.2);
  beacon.position.y = h + 6;
  g.add(beacon);
  return g;
}

/* -------------------------------------------------------------- desk pieces */

/** A generic boarding pass: no airline, no logo, only gate, seat and boarding time. */
function boardingPass(): Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 400;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = '#ece6da';
    x.fillRect(0, 0, 1024, 400);
    x.fillStyle = '#3a3478';
    x.fillRect(0, 0, 1024, 70);
    x.fillStyle = '#f4efe6';
    x.font = 'bold 40px sans-serif';
    x.fillText('BİNİŞ KARTI', 40, 50);
    x.strokeStyle = 'rgba(60,50,40,0.5)';
    x.setLineDash([10, 8]);
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(740, 80);
    x.lineTo(740, 400);
    x.stroke();
    x.setLineDash([]);
    x.fillStyle = '#6b6258';
    x.font = '24px sans-serif';
    const lab = (t: string, px: number, py: number) => {
      x.fillText(t, px, py);
    };
    lab('KAPI', 40, 130);
    lab('KOLTUK', 250, 130);
    lab('BİNİŞ', 460, 130);
    lab('KOLTUK', 780, 130);
    x.fillStyle = '#231f20';
    x.font = 'bold 64px sans-serif';
    x.fillText('B12', 40, 200);
    x.fillText('14A', 250, 200);
    x.fillText('19:40', 460, 200);
    x.fillText('14A', 780, 200);
    const r = rng(7);
    for (let px = 40; px < 700; px += 4 + Math.floor(r() * 4)) {
      x.fillRect(px, 260, 2 + Math.floor(r() * 4), 100);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  const m = new Mesh(
    new PlaneGeometry(0.2, 0.078),
    new MeshStandardMaterial({ map: t, color: 0xd9d3c6, roughness: 0.75 }),
  );
  // up of the print toward the window (+z), so it reads from the chair
  m.rotation.set(-Math.PI / 2, 0, Math.PI);
  return m;
}

/** A white cup of coffee on its saucer. */
function coffeeCup(): Group {
  const g = new Group();
  const china = new MeshStandardMaterial({ color: 0xe9e5dd, roughness: 0.3 });
  const cup = [
    [0, 0.012],
    [0.024, 0.012],
    [0.03, 0.016],
    [0.038, 0.04],
    [0.042, 0.07],
    [0.043, 0.085],
    [0.04, 0.085],
    [0.039, 0.07],
    [0.035, 0.04],
    [0.028, 0.02],
    [0, 0.02],
  ].map(([r = 0, y = 0]) => new Vector2(r, y));
  g.add(new Mesh(new LatheGeometry(cup, 32), china));
  const saucer = [
    [0, 0],
    [0.05, 0.002],
    [0.07, 0.008],
    [0.075, 0.012],
    [0.07, 0.012],
    [0.05, 0.007],
    [0, 0.006],
  ].map(([r = 0, y = 0]) => new Vector2(r, y));
  g.add(new Mesh(new LatheGeometry(saucer, 32), china));
  const coffee = new Mesh(
    new CylinderGeometry(0.039, 0.039, 0.002, 32),
    new MeshStandardMaterial({ color: 0x2a160b, roughness: 0.15 }),
  );
  coffee.position.y = 0.075;
  g.add(coffee);
  const handle = new Mesh(new TorusGeometry(0.016, 0.004, 8, 16, Math.PI), china);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.044, 0.05, 0);
  g.add(handle);
  return g;
}

/* -------------------------------------------------------------- land around the town */

/** Farm fields as one instanced patchwork, kept off the airports and the town. */
function fields(
  base: string,
  keepOut: (x: number, z: number) => boolean,
  n: number,
): InstancedMesh {
  const tex = loadTexture(`${base}/toprak.webp`, 1);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 3);
  const geo = new PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new MeshStandardMaterial({ map: tex, roughness: 0.95 });
  const im = new InstancedMesh(geo, mat, n);
  const r = rng(77);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const c = new Color();
  const tones = [
    [0.55, 0.7, 0.38],
    [0.62, 0.74, 0.4],
    [0.82, 0.74, 0.45],
    [0.48, 0.6, 0.34],
    [0.7, 0.66, 0.42],
    [0.58, 0.66, 0.46],
  ];
  let i = 0;
  let tries = 0;
  while (i < n && tries < n * 6) {
    tries++;
    const x = -3200 + r() * 12400;
    const z = -2600 + r() * 5200;
    if (keepOut(x, z)) continue;
    const w = 70 + r() * 190;
    const d = 60 + r() * 160;
    q.setFromAxisAngle(up, (r() - 0.5) * 0.5);
    m.compose(new Vector3(x, 0.03 + r() * 0.02, z), q, new Vector3(w, 1, d));
    im.setMatrixAt(i, m);
    const t = tones[Math.floor(r() * tones.length)] ?? [0.6, 0.7, 0.4];
    const k = 0.85 + r() * 0.3;
    im.setColorAt(i, c.setRGB((t[0] ?? 0.6) * k, (t[1] ?? 0.7) * k, (t[2] ?? 0.4) * k));
    i++;
  }
  im.count = i;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

/** Round-crowned trees as one instanced mesh: [x, z, height] each. */
function trees(spots: [number, number, number][]): Group {
  const g = new Group();
  const crownGeo = new IcosahedronGeometry(1, 1);
  const crown = new InstancedMesh(
    crownGeo,
    new MeshStandardMaterial({ color: 0x4a5e34, roughness: 0.9, flatShading: true }),
    spots.length,
  );
  const trunk = new InstancedMesh(
    new CylinderGeometry(0.12, 0.18, 1, 6),
    new MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 }),
    spots.length,
  );
  const m = new Matrix4();
  const q = new Quaternion();
  const c = new Color();
  const r = rng(91);
  spots.forEach(([x, z, h], i) => {
    const w = h * (0.3 + r() * 0.12);
    m.compose(new Vector3(x, h * 0.62, z), q, new Vector3(w, h * 0.42, w));
    crown.setMatrixAt(i, m);
    const k = 0.8 + r() * 0.4;
    crown.setColorAt(i, c.setRGB(k, k * (0.95 + r() * 0.1), k * 0.9));
    m.compose(new Vector3(x, h * 0.2, z), q, new Vector3(h * 0.1, h * 0.4, h * 0.1));
    trunk.setMatrixAt(i, m);
  });
  for (const im of [crown, trunk]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}

/* -------------------------------------------------------------- blue hour */

/**
 * A sky dome for the way home: deep blue overhead, a warm band low on the horizon toward the
 * set sun. Faded in over the photographed sunset; follows the camera.
 */
function blueHourSky(sun: Vector3): { mesh: Mesh; set: (k: number) => void } {
  const mat = new ShaderMaterial({
    uniforms: { uK: { value: 0 }, uSun: { value: new Vector3(sun.x, 0, sun.z).normalize() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      uniform vec3 uSun;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 top = vec3(0.07, 0.12, 0.30);
        vec3 mid = vec3(0.20, 0.30, 0.55);
        vec3 band = vec3(1.0, 0.55, 0.28);
        vec3 c = mix(mid, top, smoothstep(0.05, 0.6, h));
        float toward = 0.5 + 0.5 * dot(normalize(vec3(vDir.x, 0.0, vDir.z)), uSun);
        float glowBand = exp(-pow(max(h, 0.0) / 0.07, 2.0)) * (0.25 + 0.75 * toward * toward);
        c = mix(c, band, glowBand * 0.85);
        c = mix(c, vec3(0.10, 0.12, 0.2), smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(c, uK);
        #include <colorspace_fragment>
      }`,
    side: BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new Mesh(new SphereGeometry(6000, 48, 24), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    set(k) {
      if (mat.uniforms.uK) mat.uniforms.uK.value = k;
      mesh.visible = k > 0.001;
    },
  };
}

/* -------------------------------------------------------------- the scene */

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-seyahat-saglik');
  return cinema(env, { bg: 0x6b6585, exposure: 1.0, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    camera.far = 16000;
    camera.near = 0.03;
    camera.updateProjectionMatrix();
    skyPanorama(world, `${BASE}/gok.webp`, SKY_TURN, 0.75, 1.35);
    scene.fog = new Fog(new Color(0x8f86a6), 2600, 12000);
    const bloom = addBloom(world, small ? 0.35 : 0.45, 0.45, 0.88);
    const bloom0 = bloom.strength;

    const sun = new DirectionalLight(0xffc690, 2.6);
    sun.position.copy(SUN).multiplyScalar(1000);
    const hemi = new HemisphereLight(0x9d97c4, 0x2f2a33, 0.8);
    scene.add(sun, sun.target, hemi);
    const dusk = blueHourSky(SUN);
    scene.add(dusk.mesh);
    const fogDay = new Color(0x8f86a6);
    const fogDusk = new Color(0x2c3656);
    const hemiDay = new Color(0x9d97c4);
    const hemiDusk = new Color(0x4d5f96);

    /* ------------------------------------------------------ ground, runways */
    const groundTex = loadTexture(`${BASE}/toprak.webp`, 1);
    groundTex.repeat.set(16000 / 24, 12000 / 24);
    const groundGeo = new PlaneGeometry(16000, 12000, 64, 48);
    groundGeo.rotateX(-Math.PI / 2);
    {
      // large patches of lighter and darker fields break up the repeat
      const p = groundGeo.getAttribute('position');
      const col = new Float32Array(p.count * 3);
      const r = rng(12);
      const ph = [r() * 6, r() * 6, r() * 6];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / 900;
        const z = p.getZ(i) / 900;
        const k =
          0.72 +
          0.16 * Math.sin(x * 1.7 + (ph[0] ?? 0)) * Math.sin(z * 1.3 + (ph[1] ?? 0)) +
          0.1 * Math.sin(x * 4.1 + z * 3.3 + (ph[2] ?? 0));
        // green-grey grass: the photo's browns pulled toward meadow
        col.set([k * 0.62, k * 0.74, k * 0.5], i * 3);
      }
      groundGeo.setAttribute('color', new BufferAttribute(col, 3));
    }
    const ground = new Mesh(
      groundGeo,
      new MeshStandardMaterial({ map: groundTex, vertexColors: true, roughness: 0.95 }),
    );
    ground.position.set(3000, 0, 0);
    scene.add(ground);

    const homeRunway = runway({ length: 3000, width: 45, base: BASE, lights: true, small });
    scene.add(homeRunway);
    const farRunway = runway({ length: 2600, width: 45, base: BASE, lights: true, small });
    farRunway.position.copy(TOWN_RUNWAY);
    scene.add(farRunway);
    const farApron = surface(BASE, { map: 'apron', repeat: [14, 4], roughness: 0.85 });
    farApron.color.set(0x9c9995);
    scene.add(box(300, 0.1, 70, farApron, TOWN_RUNWAY.x + 150, 0.05, -85));

    /* ------------------------------------------------------ home airport */
    const slabs = slabTexture();
    slabs.repeat.set(520 / 20, 84 / 20);
    const apronMat = new MeshStandardMaterial({ map: slabs, roughness: 0.88 });
    scene.add(box(520, 0.1, 84, apronMat, 0, 0.05, -70));
    // taxiway linking apron and runway
    const taxiMat = surface(BASE, { map: 'apron', repeat: [2, 8], roughness: 0.85 });
    taxiMat.color.set(0x8e8b88);
    scene.add(
      box(24, 0.09, 40, taxiMat, 150, 0.045, -22),
      box(24, 0.09, 40, taxiMat, -150, 0.045, -22),
    );
    const yellow = new MeshStandardMaterial({ color: 0xd8a53a, roughness: 0.6 });
    const white = new MeshStandardMaterial({ color: 0xd9d9d4, roughness: 0.6 });
    const red = new MeshStandardMaterial({ color: 0xa8382c, roughness: 0.6 });
    // the taxi lane along the stands, and its link to both taxiways
    scene.add(box(500, 0.02, 0.35, yellow, 0, 0.11, -36));
    // stands: lead-in line, stop bar, clearance box and a red no-go strip at the terminal
    for (const x of STANDS) {
      scene.add(box(0.3, 0.02, 64, yellow, x, 0.11, -68));
      scene.add(box(5, 0.02, 0.4, yellow, x, 0.11, -84));
      for (const s of [-1, 1]) scene.add(box(0.25, 0.02, 60, white, x + s * 19, 0.11, -70));
      scene.add(box(38, 0.02, 0.25, white, x, 0.11, -100));
      scene.add(box(38, 0.02, 0.8, red, x, 0.11, -104));
    }
    // blue taxiway edge lights
    const edgeL = (x: number, z: number) => {
      const l = glow(0x3a6cff, small ? 1 : 0.8, 2.4);
      l.position.set(x, 0.4, z);
      scene.add(l);
    };
    for (const tx of [-150, 150])
      for (let z = -26; z >= -42; z -= 8) for (const s of [-1, 1]) edgeL(tx + s * 13, z);
    for (let x = -250; x <= 250; x += 25) edgeL(x, -27.5);
    for (const x of [-150, -60, 30, 110, 170]) {
      const m = floodMast(24);
      m.position.set(x, 0, -108);
      scene.add(m);
    }
    const apronLight = new PointLight(0xffe2b8, 900, 160, 1.4);
    apronLight.position.set(40, 22, -95);
    scene.add(apronLight);

    // terminal: a long glass front, roof slab, lit hall inside
    const term = new Group();
    const glassM = new MeshStandardMaterial({
      color: 0x2c3a48,
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    });
    const frameM = new MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.4, metalness: 0.7 });
    const glassWall = new Mesh(new PlaneGeometry(240, 14), glassM);
    glassWall.position.set(0, 7, -112.5);
    term.add(glassWall);
    // mullions on x = 3k + 1: none straight ahead of the desk
    for (let x = -119; x <= 120; x += 3) term.add(box(0.12, 14, 0.2, frameM, x, 7, -112.5));
    for (const y of [0.05, 3.2, 7.4, 11]) term.add(box(240, 0.14, 0.24, frameM, 0, y, -112.5));
    const roofM = new MeshStandardMaterial({ color: 0x8d9097, roughness: 0.5, metalness: 0.4 });
    term.add(box(250, 1.6, 50, roofM, 0, 14.6, -134));
    const floor = surface(BASE, { map: 'zemin', repeat: [80, 14], roughness: 0.35 });
    term.add(box(240, 0.1, 46, floor, 0, 0.05, -136));
    const ceiling = new MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.8 });
    const ceil = new Mesh(new PlaneGeometry(240, 46), ceiling);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 13.6, -136);
    term.add(ceil);
    // the hall's far wall, warm and lit, seen through the glass from outside
    const hallM = new MeshStandardMaterial({
      color: 0x8a7a68,
      emissive: 0xffd9a8,
      emissiveIntensity: 0.35,
      roughness: 0.9,
    });
    term.add(box(240, 13.6, 0.4, hallM, 0, 6.8, -158));
    for (let x = -110; x <= 110; x += 10)
      for (const z of [-118, -132, -146]) {
        const d = glow(0xfff0d8, 1.4, 1.8);
        d.position.set(x, 13.3, z);
        term.add(d);
      }
    const hallLight = new PointLight(0xffe2c0, 60, 30, 1.6);
    hallLight.position.set(0, 9, -120);
    term.add(hallLight);
    scene.add(term);

    // a parked airliner at a gate, nose to the terminal
    for (const x of STANDS) {
      if (x === 120) continue;
      const pl = prop(BASE, 'ucak', { w: 37.6 });
      pl.position.set(x, 0.1, -64);
      pl.rotation.y = Math.PI;
      scene.add(pl);
    }
    const gate = STANDS[1] ?? 3.5;
    // the bridge reaches the front door on the jet's left (−x as it faces the terminal)
    scene.add(jetBridge(new Vector3(gate - 16, 4.4, -108), new Vector3(gate - 3.6, 4.4, -78)));
    const gv = groundVehicles();
    gv.tug.position.set(gate, 0.1, -86.5);
    gv.tug.rotation.y = Math.PI / 2;
    gv.stairs.position.set(gate + 6.2, 0.1, -50);
    gv.stairs.rotation.y = Math.PI;
    gv.carts.position.set(gate + 9, 0.1, -66);
    gv.carts.rotation.y = -Math.PI / 2;
    scene.add(gv.tug, gv.stairs, gv.carts);
    for (const [x, w] of [
      [300, 80],
      [400, 70],
    ] as const) {
      const hg = hangar(w, 18, 60);
      hg.position.set(x, 0, -120);
      scene.add(hg);
    }
    const twr = tower(38);
    twr.position.set(-190, 0, -150);
    scene.add(twr);
    const cargo = new MeshStandardMaterial({ color: 0x9a9da2, roughness: 0.7, metalness: 0.3 });
    scene.add(box(90, 12, 40, cargo, -330, 6, -120));

    /* ------------------------------------------------------ the desk and the passport */
    const desk = new Group();
    desk.position.copy(DESK);
    const deskTop = surface(BASE, { map: 'masa', repeat: [2, 1], roughness: 0.5 });
    deskTop.color.set(0xc09070);
    desk.add(box(1.6, 0.04, 0.8, deskTop, 0, 0.74, 0));
    desk.add(
      box(0.05, 0.72, 0.7, frameM, -0.75, 0.36, 0),
      box(0.05, 0.72, 0.7, frameM, 0.75, 0.36, 0),
    );
    const pp = passport(BASE);
    // built for a reader on +z; our camera looks from -z, so the booklet turns round
    pp.group.position.set(0, 0.76, 0.02);
    pp.group.rotation.y = Math.PI + 0.12;
    desk.add(pp.group);
    const stamp = rubberStamp(BASE);
    desk.add(stamp);
    const card = boardingPass();
    card.position.set(0.19, 0.7612, 0.1);
    card.rotation.z = Math.PI - 0.22;
    desk.add(card);
    const cup = coffeeCup();
    cup.position.set(0.33, 0.76, 0.3);
    cup.rotation.y = 2.4;
    desk.add(cup);
    const deskLamp = new SpotLight(0xffe0b8, 0.9, 4, 0.6, 0.7, 1.5);
    deskLamp.position.set(-0.3, 2.4, -0.6);
    deskLamp.target.position.set(0, 0.76, 0);
    desk.add(deskLamp, deskLamp.target);
    scene.add(desk);
    const D = (x: number, y: number, z: number): [number, number, number] => [
      DESK.x + x,
      DESK.y + y,
      DESK.z + z,
    ];

    /* ------------------------------------------------------ clouds */
    const deck = cloudSea({
      y: DECK_Y,
      // ends well short of the old town, so the approach is in clear air
      area: [900, 4100, -3200, 3200],
      fade: 700,
      sun: SUN,
      lit: 0xffd6b4,
      shade: 0x7a7698,
      haze: 0x9a8fb0,
      hazeNear: 1800,
      hazeFar: 9000,
      layers: small ? 3 : 4,
    });
    scene.add(deck);
    scene.add(townLights(new Vector3(-600, 0, -1600), small ? 500 : 1100, 600, 3200, 3));
    // the home city on the horizon at blue hour
    const homeLights = townLights(new Vector3(-1500, 0, 2600), small ? 900 : 1800, 300, 2600, 4);
    scene.add(homeLights);
    scene.add(townLights(new Vector3(6200, 0, 1400), small ? 400 : 900, 800, 3400, 8));

    /* ------------------------------------------------------ the old town abroad */
    const tints = [
      [1.04, 0.9, 0.7],
      [1.0, 0.8, 0.62],
      [1.06, 1.0, 0.86],
      [0.96, 0.74, 0.6],
      [1.02, 0.94, 0.78],
    ] as const;
    const near: BuildingSpec[] = [];
    const far: BuildingSpec[] = [];
    let style = 0;
    const add = (list: BuildingSpec[], b: Omit<BuildingSpec, 'style'>) => {
      list.push({ ...b, style: style++ });
    };
    // around the square (40 m × 40 m): north side holds the clinic in the middle
    const half = 20;
    add(near, { x: SQ.x, z: SQ.z - half - 6, nx: 6, nz: 4, floors: 4, homes: true });
    add(near, { x: SQ.x - 15, z: SQ.z - half - 6, nx: 4, nz: 4, floors: 5 });
    add(near, { x: SQ.x + 15, z: SQ.z - half - 6, nx: 4, nz: 4, floors: 4 });
    add(near, { x: SQ.x - 27, z: SQ.z - half - 6, nx: 4, nz: 4, floors: 4 });
    add(near, { x: SQ.x + 27, z: SQ.z - half - 6, nx: 4, nz: 4, floors: 5 });
    for (const sx of [-1, 1]) {
      add(near, { x: SQ.x + sx * (half + 6), z: SQ.z - 6, nx: 4, nz: 4, floors: 4 });
      add(near, { x: SQ.x + sx * (half + 6), z: SQ.z + 9, nx: 4, nz: 5, floors: sx > 0 ? 5 : 3 });
    }
    for (const x of [-27, -13.5, 0, 13.5, 27])
      add(near, { x: SQ.x + x, z: SQ.z + half + 7.5, nx: 4, nz: 5, floors: 3 + (Math.abs(x) % 2) });
    // the rest of the town: quarters on rings round the square, each turned along its ring so
    // the lanes between them curve; houses of mixed size and height, gardens with trees
    const tr = rng(5);
    const quarters: { x: number; z: number; ry: number; list: BuildingSpec[] }[] = [];
    const treeSpots: [number, number, number][] = [];
    for (const [r0, size] of [
      [78, 2],
      [128, 2],
      [172, 3],
      [222, 2],
      [266, 3],
      [318, 2],
      [365, 2],
    ] as const) {
      const count = Math.floor((2 * Math.PI * r0) / (size * 24 + 14));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + r0 * 0.013 + (tr() - 0.5) * 0.08;
        // past the first ring the quarters wander in and out, so no rings show from the air
        const rr = r0 + (r0 > 80 ? (tr() - 0.5) * 34 : (tr() - 0.5) * 8);
        const qx = SQ.x + Math.cos(a) * rr;
        const qz = SQ.z + Math.sin(a) * rr;
        if (qz < 230 || tr() < (r0 > 80 ? 0.24 : 0.05)) continue;
        const list: BuildingSpec[] = [];
        // houses in two rows along the ring, with a lane between them
        let u = -(size * 24) / 2;
        while (u < (size * 24) / 2 - 6) {
          const nx = 3 + Math.floor(tr() * 3);
          for (const side of [-1, 1]) {
            const nz = 3 + Math.floor(tr() * 2);
            if (tr() < 0.16) {
              for (let k = 0; k < 3; k++)
                treeSpots.push([
                  u + (nx * PANEL) / 2 + (tr() - 0.5) * 8,
                  side * 8 + (tr() - 0.5) * 6,
                  0,
                ]);
              continue;
            }
            const outer = r0 > 300 ? 1 : 0;
            list.push({
              x: u + (nx * PANEL) / 2,
              z: side * (3.5 + (nz * PANEL) / 2),
              nx,
              nz,
              floors: 2 + Math.floor(tr() * (4 - outer)),
              style: style++,
            });
          }
          u += nx * PANEL + 0.6 + tr() * 2.5;
        }
        const ry = -a + Math.PI / 2 + (tr() - 0.5) * (r0 > 80 ? 0.9 : 0.25);
        // trees picked in quarter space go to the world now
        const cs = Math.cos(ry);
        const sn = Math.sin(ry);
        for (const t of treeSpots.filter((t) => t[2] === 0)) {
          const [lx, lz] = t;
          t[0] = qx + lx * cs + lz * sn;
          t[1] = qz - lx * sn + lz * cs;
          t[2] = 7 + tr() * 5;
        }
        quarters.push({ x: qx, z: qz, ry, list });
      }
    }
    const sees = (fx: number, fz: number, nx: number, nz: number) =>
      [
        [5800, 650],
        [SQ.x - 14, SQ.z + 22],
        [SQ.x + 30, SQ.z + 60],
        [SQ.x - 120, SQ.z + 260],
      ].some(([px = 0, pz = 0]) => (px - fx) * nx + (pz - fz) * nz > 0.5);
    // clay roofs on every block
    const roofTex = surface(BASE, {
      map: 'cati',
      normal: 'cati-n',
      repeat: [1, 1],
      roughness: 0.8,
    });
    roofTex.color.set(0xd8b0a0);
    // the square and the streets round it: cobbles; each quarter gets its own lane below
    const cob = surface(BASE, {
      map: 'kaldirim',
      normal: 'kaldirim-n',
      repeat: [26, 24],
      roughness: 0.8,
    });
    cob.color.set(0xb8aca0);
    scene.add(box(120, 0.08, 110, cob, SQ.x, 0.04, SQ.z + 2));
    const lane = new MeshStandardMaterial({ color: 0x8d8379, roughness: 0.9 });
    const town = city(BASE, world.renderer, near, far, sees, { tints });
    scene.add(town);
    for (const q of quarters) {
      const g = city(BASE, world.renderer, [], q.list, () => false, { tints });
      g.position.set(q.x, 0, q.z);
      g.rotation.y = q.ry;
      const xs = q.list.map((b) => b.x);
      const span = xs.length ? Math.max(...xs) - Math.min(...xs) + 20 : 40;
      g.add(box(span, 0.06, 7, lane, 0, 0.04, 0));
      scene.add(g);
      q.list.forEach((b) => {
        const w = b.nx * PANEL;
        const d = b.nz * PANEL;
        const r = hipRoof(w, d, Math.min(w, d) * (0.24 + ((b.style * 7) % 10) * 0.025), roofTex);
        r.position.set(b.x, b.floors * STOREY + 0.55, b.z);
        g.add(r);
      });
    }
    // a bell tower over the roofs
    {
      const stone = new MeshStandardMaterial({ color: 0xc9ad8a, roughness: 0.85 });
      const bt = new Group();
      bt.add(box(7, 26, 7, stone, 0, 13, 0));
      bt.add(box(7.6, 0.6, 7.6, stone, 0, 20, 0));
      const cap = hipRoof(7, 7, 6, roofTex);
      cap.position.y = 26;
      bt.add(cap);
      bt.position.set(SQ.x - 58, 0, SQ.z - 52);
      scene.add(bt);
    }
    // gardens, a tree line along the edge of town and copses out among the fields
    const tl = rng(17);
    for (let i = 0; i < 260; i++) {
      const a = tl() * Math.PI * 2;
      const d = 400 + tl() * 60;
      const x = SQ.x + Math.cos(a) * d;
      const z = SQ.z + Math.sin(a) * d;
      if (z > 120) treeSpots.push([x, z, 8 + tl() * 6]);
    }
    for (let c = 0; c < 40; c++) {
      const cx = SQ.x - 1400 + tl() * 2800;
      const cz = SQ.z - 300 + tl() * 1500;
      if (Math.hypot(cx - SQ.x, cz - SQ.z) < 470 || Math.abs(cz) < 140) continue;
      for (let i = 0; i < 18; i++)
        treeSpots.push([cx + (tl() - 0.5) * 60, cz + (tl() - 0.5) * 60, 8 + tl() * 7]);
    }
    scene.add(trees(treeSpots.filter((t) => t[2] > 0)));
    scene.add(
      fields(
        BASE,
        (x, z) => {
          // keep off the airports, their runways and the town
          if (Math.abs(z) < 150 && x > -1700 && x < 1700) return true;
          if (z < 60 && z > -320 && x > -400 && x < 500) return true;
          if (Math.abs(z) < 120 && x > 4500 && x < 7500) return true;
          return Math.hypot(x - SQ.x, z - SQ.z) < 470;
        },
        small ? 500 : 900,
      ),
    );
    // clay roofs on every block
    for (const b of [...near, ...far]) {
      const w = b.nx * PANEL;
      const d = b.nz * PANEL;
      const r = hipRoof(w, d, Math.min(w, d) * 0.32, roofTex);
      r.position.set(b.x, b.floors * STOREY + 0.55, b.z);
      scene.add(r);
    }
    // the clinic: sign, lit door, ambulance at the kerb
    const clinicFront = SQ.z - half;
    const sign = crossSign();
    sign.position.set(SQ.x + 3.6, 3.9, clinicFront + 0.55);
    sign.rotation.y = Math.PI / 2;
    scene.add(sign);
    const doorGlow = glow(0xffe6c8, 1.6, 0.8);
    doorGlow.position.set(SQ.x + 1.5, 2.6, clinicFront + 0.4);
    scene.add(doorGlow);
    for (const [x, z, ry] of [
      [SQ.x - 9, clinicFront, 0],
      [SQ.x + 9, clinicFront, 0],
      [SQ.x - half, SQ.z + 2, Math.PI / 2],
      [SQ.x + half, SQ.z - 4, -Math.PI / 2],
      [SQ.x - 7, SQ.z + half, Math.PI],
      [SQ.x + 12, SQ.z + half, Math.PI],
    ] as const) {
      const l = lantern();
      l.position.set(x, 3.4, z);
      l.rotation.y = ry;
      scene.add(l);
    }
    const squareLight = new PointLight(0xffc88a, 45, 40, 1.5);
    squareLight.position.set(SQ.x - 12, 7, SQ.z + 6);
    scene.add(squareLight);
    const amb = realCar(BASE, 'ambulans');
    amb.group.position.set(SQ.x + 7, 0.08, clinicFront + 5.5);
    amb.group.rotation.y = Math.PI;
    scene.add(amb.group);
    // the white body faces the low sun: tone it down so it does not bloom into a blob
    let ambToned = false;
    const toneAmb = () => {
      if (ambToned || (amb.group.children[0]?.children.length ?? 0) === 0) return;
      amb.group.traverse((o) => {
        if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return;
        const m = o.material.clone();
        m.color.multiplyScalar(0.62);
        m.roughness = Math.max(m.roughness, 0.55);
        o.material = m;
      });
      ambToned = true;
    };
    const beacons = [-1, 1].map((k) => {
      const b = glow(0x4f8cff, 0.5, 1.4);
      b.position.set(0, 2.85, k * 0.7);
      amb.group.add(b);
      return b;
    });
    const traveller = realPersonCopy(BASE, 'insan', 1);
    const helper = realPersonCopy(BASE, 'insan', 0.55);
    scene.add(traveller.group, helper.group);
    const strollers = [0, 1].map((i) => {
      const p = realPersonCopy(BASE, 'insan', 0.7 + i * 0.2);
      scene.add(p.group);
      return p;
    });

    /* ------------------------------------------------------ the aircraft */
    const liner = prop(BASE, 'ucak', { w: 37.6 });
    const linerRig = new Group();
    // the model's nose points +z; lookAt() aims an object's +z, so no turn is needed
    linerRig.add(liner);
    scene.add(linerRig);
    const out = flight(
      -60,
      1.08,
      [
        new Vector3(700, 0, 0),
        new Vector3(1000, 35, 0),
        new Vector3(1450, 170, 0),
        new Vector3(2000, 390, 0),
        new Vector3(2700, 560, 0),
        new Vector3(3400, 590, 0),
        new Vector3(3900, 540, 0),
        new Vector3(4300, 450, 0),
        new Vector3(4700, 330, 0),
        new Vector3(5050, 200, 0),
        new Vector3(5300, 100, 0),
        new Vector3(5450, 40, 0),
        new Vector3(5560, 0, 0),
      ],
      [
        [1.45, 0],
        [2.0, 0.38],
        [2.5, 0.85],
        [2.85, 1],
      ],
      680,
    );
    const navLights = (o: Object3D, span: number) => {
      const red = glow(0xff3020, 1.1, 2.4);
      const green = glow(0x3cff6a, 1.1, 2.4);
      // the craft faces +z, so its right wing is on −x: green there, red on the left
      green.position.set(-span / 2, 0, 0);
      red.position.set(span / 2, 0, 0);
      const strobe = glow(0xffffff, 3, 2.6);
      o.add(red, green, strobe);
      return strobe;
    };
    const linerNav = new Group();
    linerNav.position.set(0, 4.4, -3.6);
    linerRig.add(linerNav);
    const linerStrobe = navLights(linerNav, 34.6);
    const landing = glow(0xfff4dc, 6, 2.2);
    landing.position.set(0, 2.2, 17);
    linerRig.add(landing);

    const medjet = prop(BASE, 'jet', { w: 20.9 });
    const medRig = new Group();
    const medTurn = new Group();
    // the bizjet's nose points -x in its file: turn it onto +z for lookAt()
    medTurn.rotation.y = Math.PI / 2;
    medTurn.add(medjet);
    medRig.add(medTurn);
    scene.add(medRig);
    const medNav = new Group();
    // wingtips sit aft of the middle, at the foot of the winglets
    medNav.position.set(0, 2.2, -5.5);
    medRig.add(medNav);
    const medStrobe = navLights(medNav, 17.8);
    const home = flight(
      6500,
      3.3,
      [
        new Vector3(5650, 0, 0),
        new Vector3(5350, 35, 0),
        new Vector3(4850, 180, 0),
        new Vector3(4200, 420, 0),
        new Vector3(3400, 580, 0),
        new Vector3(2500, 580, 0),
        new Vector3(1750, 450, 0),
        new Vector3(1150, 240, 0),
        new Vector3(760, 90, 0),
        new Vector3(520, 12, 0),
        new Vector3(400, 0, 0),
      ],
      [
        [3.6, 0],
        [4.0, 0.42],
        [4.5, 0.84],
        [4.78, 1],
      ],
      260,
    );
    // the ground ambulance that meets the air ambulance at home
    const ambHome = realCar(BASE, 'ambulans');
    ambHome.group.position.set(110, 0.1, -34);
    ambHome.group.rotation.y = Math.PI / 2;
    scene.add(ambHome.group);

    /* ------------------------------------------------------ the camera */
    type P = (s: number) => Vector3;
    const fixed =
      (x: number, y: number, z: number): P =>
      () =>
        new Vector3(x, y, z);
    const follow =
      (f: Flight, dx: number, dy: number, dz: number): P =>
      (s) =>
        f.at(s).add(new Vector3(dx, dy, dz));
    // phones see a narrower picture: the chase camera stands further off
    const reach = small ? 1.45 : 1;
    const keys: { at: number; pos: P; look: P }[] = [
      { at: 0, pos: fixed(...D(0.04, 0.99, -0.5)), look: fixed(...D(0.06, 0.66, 1.5)) },
      { at: 0.5, pos: fixed(...D(-0.12, 1.02, -0.34)), look: fixed(...D(0.01, 0.765, 0.02)) },
      {
        at: 1,
        pos: fixed(...D(0.02, small ? 1.16 : 1.04, small ? -0.36 : -0.29)),
        look: fixed(...D(small ? 0.0 : 0.06, 0.765, 0.03)),
      },
      { at: 1.22, pos: fixed(0, 6, -104), look: fixed(-200, 10, 20) },
      { at: 1.5, pos: follow(out, -170, 6, 140), look: follow(out, 0, 6, 0) },
      { at: 2, pos: follow(out, -38 * reach, 9, 62 * reach), look: follow(out, 14, -3, 0) },
      // on the approach: the jet crosses in front, the old town waits beyond it
      {
        at: 2.5,
        pos: follow(out, -160, 40, -240),
        look: follow(out, 180, -30, 140),
      },
      small
        ? { at: 3, pos: fixed(SQ.x - 3, 3.2, SQ.z + 17), look: fixed(SQ.x + 5, 0, SQ.z - 16) }
        : { at: 3, pos: fixed(SQ.x - 13, 1.75, SQ.z + 19), look: fixed(SQ.x + 1, 3.2, SQ.z - 16) },
      { at: 3.5, pos: fixed(SQ.x + 30, 46, SQ.z + 60), look: follow(home, 0, 0, 0) },
      { at: 4, pos: follow(home, 12 * reach, 5, 36 * reach), look: follow(home, -8, -1, 0) },
      {
        at: 4.5,
        pos: small ? follow(home, -30, -4, 38) : follow(home, -70, -12, 80),
        look: follow(home, -10, 0, 0),
      },
      { at: 5, pos: fixed(-30, 38, 150), look: fixed(110, 0, -20) },
    ];
    const tmpP = new Vector3();
    const tmpL = new Vector3();
    const place = (s: number) => {
      let i = 0;
      while (i < keys.length - 2 && s > (keys[i + 1]?.at ?? 0)) i++;
      const a = keys[i];
      const b = keys[i + 1];
      if (!a || !b) return;
      const k = smooth(clamp((s - a.at) / (b.at - a.at)));
      tmpP.copy(a.pos(s)).lerp(b.pos(s), k);
      tmpL.copy(a.look(s)).lerp(b.look(s), k);
      camera.position.copy(tmpP);
      camera.lookAt(tmpL);
    };

    let near0 = camera.near;
    const hero = env.stage.closest<HTMLElement>('[data-xp]');
    let lastEnd = '';
    return ({ s, t, dt }) => {
      // close-ups on the desk need a short near plane; the flights need depth
      const nearWanted = s < 1.15 ? 0.03 : 1;
      if (nearWanted !== near0) {
        near0 = nearWanted;
        camera.near = nearWanted;
        camera.updateProjectionMatrix();
      }
      place(s);
      // inside the terminal the low sun would wash out the window: dim it until we step outside
      const indoors = 1 - seg(s, 1.0, 1.22);
      // the way home turns to blue hour
      const blue = smooth(seg(s, 3.55, 4.3));
      dusk.set(blue);
      scene.backgroundIntensity = (1.35 - indoors * 0.6) * (1 - blue * 0.6);
      // and the bright plaster and white van in the square must not glare
      const square = seg(s, 2.2, 2.4) * (1 - seg(s, 3.2, 3.5));
      bloom.strength = bloom0 * (1 - indoors * 0.6) * (1 - square * 0.6);
      // flying into the low sun on the approach: hold the sky back a little
      scene.backgroundIntensity *= 1 - seg(s, 2.2, 2.45) * (1 - seg(s, 2.8, 3)) * 0.35;
      sun.intensity = 2.6 - blue * 2.1;
      hemi.color.copy(hemiDay).lerp(hemiDusk, blue);
      hemi.intensity = 0.8 - blue * 0.2;
      if (scene.fog instanceof Fog) scene.fog.color.copy(fogDay).lerp(fogDusk, blue);
      dusk.mesh.position.copy(camera.position);
      homeLights.visible = blue > 0.05;
      toneAmb();
      // the closing line only shows at the very end (see the css)
      const endK = seg(s, 4.82, 5).toFixed(2);
      if (endK !== lastEnd) {
        lastEnd = endK;
        hero?.style.setProperty('--gys-end', endK);
      }

      /* 1: the stamp is lifted from the desk, pressed on the visa page and set back down */
      const lift = smooth(seg(s, 0.25, 0.55));
      const lower = smooth(seg(s, 0.55, 0.63));
      const press = seg(s, 0.63, 0.67) * (1 - seg(s, 0.7, 0.74));
      const back = smooth(seg(s, 0.74, 0.95));
      if (back > 0) {
        STAMP_AT.lerpVectors(STAMP_UP, STAMP_REST, back);
        STAMP_AT.y += Math.sin(back * Math.PI) * 0.08;
      } else {
        STAMP_AT.lerpVectors(STAMP_REST, STAMP_UP, lift);
        STAMP_AT.y += Math.sin(lift * Math.PI) * 0.08 - lower * (STAMP_UP.y - STAMP_ON.y);
        STAMP_AT.y -= press * 0.0015;
      }
      stamp.position.copy(STAMP_AT);
      stamp.rotation.set(0, 0.4, 0);
      pp.ink.opacity = seg(s, 0.66, 0.69) * 0.88;

      /* the airliner: waits on the runway, takes off, crosses, lands beside the old town */
      fly(linerRig, out, s);
      // after the roll-out it turns off the runway onto the stand, out of the way
      const off = smooth(seg(s, 3.08, 3.3));
      if (off > 0) {
        linerRig.position.z = -75 * off;
        linerRig.rotation.y = Math.PI / 2 + Math.sin(off * Math.PI) * 0.9 + (off * Math.PI) / 2;
      }
      linerStrobe.visible = Math.sin(t * 6) > 0.85;
      landing.visible = s < 1.6 || (s > 2.55 && s < 3);

      /* 3: the ambulance waits at the clinic; the traveller walks in with a helper */
      const blink = Math.sin(t * 3.2) > 0;
      beacons.forEach((b, i) => {
        b.visible = blink === (i === 0);
      });
      const walk = seg(s, 2.55, 3.4);
      const wx = lerp(SQ.x + 5, SQ.x + 1.5, walk);
      const wz = lerp(clinicFront + 8.5, clinicFront + 1.2, walk);
      traveller.group.position.set(wx, 0.08, wz);
      helper.group.position.set(wx + 0.7, 0.08, wz - 0.3);
      // walkers face +x in their file: turn them along the way to the door
      traveller.group.rotation.y = helper.group.rotation.y = Math.atan2(7.3, -3.5);
      const moving = walk > 0 && walk < 1;
      traveller.walk(dt, moving ? 0.8 : 0);
      helper.walk(dt, moving ? 0.8 : 0);
      traveller.group.visible = helper.group.visible = s > 2.4 && s < 3.45 && walk < 0.98;
      strollers.forEach((p, i) => {
        const k = ((t * 0.035 + i * 0.5) % 1) * 2 - 1;
        p.group.position.set(SQ.x + k * 16, 0.08, SQ.z + 6 + i * 7);
        p.group.rotation.y = i === 0 ? 0 : Math.PI;
        if (i === 1) p.group.position.x = SQ.x - k * 16;
        p.walk(dt, 0.9);
        p.group.visible = s > 2.4 && s < 3.6;
      });

      /* 4: the air ambulance takes off from the town's runway and flies home calmly */
      fly(medRig, home, s);
      medStrobe.visible = Math.sin(t * 6 + 1) > 0.85;
      ambHome.blink(s > 4.4 && Math.sin(t * 3) > 0);
    };
  });
};

export default init;
