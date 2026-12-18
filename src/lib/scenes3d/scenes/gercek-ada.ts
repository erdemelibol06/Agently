/**
 * Every branch, realistic golden-hour take ("Gerçek Adalar"): the Yüzen Adalar story with real
 * islands floating high above a sea of clouds in a photographed sunset sky. Each island is a
 * small diorama of everyday life: a lawn, a band of soil and a rock underside, with real models
 * on top. They float in a ring; the camera flies from one to the next and at the end rises to
 * see the whole ring at once. Nothing goes wrong anywhere: calm, protected everyday life.
 * Stations: 0 opening, 1 roads (a car on a road), 2 home (a house with a garden), 3 health (a
 * clinic with an ambulance, and an airliner on its runway for travel), 4 work (a modern shop),
 * 5 loved ones and the future (a park, a man walking his dog), 6 closing.
 */
import {
  AnimationMixer,
  Box3,
  CanvasTexture,
  Color,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { SceneInit } from '../core';
import { Journey, rng, seg } from '../sinema/kit';
import { loadModel, loadTexture, modelBase, realCar } from '../sinema/real';
import { blob, prop, shade, sunLight, walker } from '../sinema/gunduz';
import { photoSky, slab, surface } from '../sinema/klinik';
import { cloudSea, floatingIsland, type Island, sunFromPhoto } from '../sinema/ada';
import { cinema } from '../sinema/run';

type P3 = [number, number, number];
interface Shot {
  at: number;
  pos: P3;
  /** What the shot is about. */
  subj: P3;
  /** Screen side for the subject on wide screens (+1 right, -1 left), away from the caption. */
  side?: number;
  /** Tall screens only: a different position and subject. */
  tall?: { pos: P3; subj: P3; exact?: boolean };
}

/**
 * Two camera paths: on wide screens the subject sits beside the caption; on tall screens it is
 * centred, a little farther away, above the caption at the bottom.
 */
function framed(shots: Shot[], amount = 0.22, lift = 0.22) {
  const up = new Vector3(0, 1, 0);
  const make = (k: number, pull: number, up2: number, isTall: boolean) =>
    shots.map((sh) => {
      const own = isTall ? sh.tall : undefined;
      const q = new Vector3(...(own?.subj ?? sh.subj));
      const p = new Vector3(...(own?.pos ?? sh.pos));
      const exact = own?.exact ?? false;
      if (!exact) p.sub(q).multiplyScalar(pull).add(q);
      const d = q.clone().sub(p);
      const right = d.clone().normalize().cross(up).normalize();
      // tall screens: aim below the subject, so it sits in the upper part, above the caption
      const look = q
        .clone()
        .addScaledVector(right, -(sh.side ?? 0) * d.length() * k)
        .addScaledVector(up, exact ? 0 : -d.length() * up2);
      return { at: sh.at, pos: [p.x, p.y, p.z] as P3, look: [look.x, look.y, look.z] as P3 };
    });
  const wide = new Journey(make(amount, 1, 0, false));
  const tall = new Journey(make(0, 1.3, lift, true));
  return {
    apply(camera: PerspectiveCamera, s: number) {
      (camera.aspect < 0.8 ? tall : wide).apply(camera, s);
    },
  };
}

/** A skinned, animated model (the dog) at a height in metres, facing +x after `turn`. */
function skinned(base: string, file: string, height: number, turn: number, shadows: boolean) {
  const group = new Group();
  let mixer: AnimationMixer | null = null;
  void loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = cloneSkinned(gltf.scene);
    const b = new Box3().setFromObject(gltf.scene);
    const k = height / (b.getSize(new Vector3()).y || 1);
    body.scale.setScalar(k);
    body.position.y = -b.min.y * k;
    const inner = new Group();
    inner.rotation.y = turn;
    inner.add(body);
    body.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = shadows;
        o.frustumCulled = false;
      }
    });
    group.add(inner);
    const clip = gltf.animations[0];
    if (clip) {
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
      mixer.update(0.3);
    }
  });
  return {
    group,
    step(dt: number) {
      mixer?.update(dt);
    },
  };
}

/** Painted lettering on a plain panel (a clinic sign): reads from the front only. */
function sign(text: string, w: number, h: number, bg: string, ink: string): Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * h) / w);
  const draw = () => {
    const g = c.getContext('2d');
    if (!g) return;
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = ink;
    g.font = `700 ${Math.round(c.height * 0.5)}px Mulish, "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.92);
  };
  draw();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  void document.fonts.load('700 40px Mulish').then(() => {
    draw();
    t.needsUpdate = true;
  });
  return new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: t, roughness: 0.5 }));
}

/** A flat strip of road paint (lines, dashes) lying on a surface. */
function paint(w: number, d: number, x: number, y: number, z: number, m: MeshStandardMaterial) {
  const p = new Mesh(new PlaneGeometry(w, d), m);
  p.rotation.x = -Math.PI / 2;
  p.position.set(x, y, z);
  p.receiveShadow = true;
  return p;
}

const init: SceneInit = (env) => {
  const BASE = modelBase(env.stage, 'gercek-ada');
  return cinema(env, { bg: 0xc9a78c, fog: [240, 1500], exposure: 1.08, fov: 40 }, (world) => {
    const { scene, camera, small } = world;
    camera.far = 2400;
    const shadows = !small;

    /* ------------------------------------------------------------- sky and light */
    // the photo's sun sits low in the north (-z), so most shots look south at sunlit fronts
    const TURN = -Math.PI / 2 - 0.44;
    photoSky(world, `${BASE}/gok.webp`, TURN, 0.75);
    const SUN = sunFromPhoto(0.57, 0.582, TURN);
    const sun = sunLight(world, SUN, shadows);
    sun.light.color.set(0xffc996);
    sun.light.intensity = 3.1;
    const hemi = new HemisphereLight(0xbcd2ff, 0x8a6a50, 0.45);
    scene.add(hemi);
    const clouds = cloudSea(-75, 260, small ? 18 : 40);
    scene.add(clouds.group);
    if (scene.fog) scene.fog.color.set(0xf1d2a4);

    /* ------------------------------------------------------------- materials */
    const tarmac = new MeshStandardMaterial({
      map: loadTexture(`${BASE}/asfalt.webp`, 1 / 4),
      normalMap: loadTexture(`${BASE}/asfalt-n.webp`, 1 / 4, false),
      color: 0x8a8c90,
      roughness: 0.88,
    });
    const paving = surface(BASE, {
      map: 'parke',
      normal: 'parke-n',
      tile: 2.4,
      color: 0xfff0d8,
      roughness: 0.85,
    });
    const gravel = surface(BASE, {
      map: 'parke',
      normal: 'parke-n',
      tile: 1.2,
      color: 0xffd8ac,
      roughness: 0.95,
    });
    const soilBed = surface(BASE, { map: 'toprak', normal: 'toprak-n', tile: 1.6, roughness: 1 });
    const lineM = new MeshStandardMaterial({ color: 0xece9e0, roughness: 0.7 });
    const kerbM = new MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.8 });

    /* ------------------------------------------------------------- islands */
    // a ring of six; the camera visits them in this order
    const R = 82;
    const ringAt = (deg: number, y: number): Vector3 =>
      new Vector3(Math.cos((deg * Math.PI) / 180) * R, y, Math.sin((deg * Math.PI) / 180) * R);
    interface Spot {
      at: Vector3;
      island: Island;
      /** Children sit on the lawn of this group; it bobs gently. */
      deck: Group;
      phase: number;
    }
    const spots: Spot[] = [];
    const make = (at: Vector3, rx: number, rz: number, depth: number, seed: number): Spot => {
      const island = floatingIsland(BASE, { rx, rz, depth, seed, shadows, loose: small ? 0 : 3 });
      const deck = island.group;
      deck.position.copy(at);
      scene.add(deck);
      const sp = { at, island, deck, phase: seed * 1.7 };
      spots.push(sp);
      return sp;
    };
    const roads = make(ringAt(180, 0), 15, 11, 17, 1);
    const home = make(ringAt(240, 5), 14, 13, 16, 2);
    const clinic = make(ringAt(296, -3), 13, 11.5, 15, 3);
    const runway = make(ringAt(352, -12), 30, 13, 20, 4);
    const work = make(ringAt(60, 4), 11, 10, 13, 5);
    const park = make(ringAt(120, -1), 13.5, 12.5, 16, 6);

    const tree = (deck: Group, x: number, z: number, h: number, turn = 0) => {
      const t = prop(BASE, 'agac', { height: h }, shadows);
      t.group.position.set(x, 0, z);
      t.group.rotation.y = turn;
      deck.add(t.group);
      if (!shadows) {
        const b = blob(h * 0.5, h * 0.5, 0.35);
        b.position.set(x, 0.01, z);
        deck.add(b);
      }
      return t;
    };

    /* 1. roads: a stretch of two-lane road across the island, a car driving along it */
    const roadLen = 2 * Math.min(roads.island.edge(0), roads.island.edge(Math.PI)) - 2.4;
    {
      const d = roads.deck;
      const road = slab(roadLen, 0.22, 7, tarmac, 0, 0.0, 0);
      road.receiveShadow = true;
      d.add(road);
      for (const z of [-3.68, 3.68]) {
        const k = slab(roadLen, 0.26, 0.36, kerbM, 0, 0.02, z);
        k.receiveShadow = true;
        d.add(k);
      }
      // edge lines and the dashed centre line
      for (const z of [-3.15, 3.15]) d.add(paint(roadLen - 0.4, 0.12, 0, 0.113, z, lineM));
      for (let x = -roadLen / 2 + 1; x < roadLen / 2 - 2; x += 6)
        d.add(paint(3, 0.12, x + 1.5, 0.113, 0, lineM));
      tree(d, -9, -7.2, 6.5, 0.4);
      tree(d, 5.5, 7.4, 7, 2.1);
      tree(d, 10.5, -6.4, 5.5, 4);
    }
    const car = realCar(BASE, 'sedan');
    car.group.position.set(-6, 0.11, 1.75);
    roads.deck.add(car.group);
    if (shadows)
      void loadModel(`${BASE}/sedan.glb`).then(() => {
        shade(car.group);
      });

    /* 2. home: a house with a garden, a path to the door and a bench under a tree */
    {
      const d = home.deck;
      const house = prop(BASE, 'ev', { length: 12.6 }, shadows);
      house.group.position.set(0.5, 0, 2.2);
      house.group.rotation.y = Math.PI;
      d.add(house.group);
      // the drive runs from the garage door to the edge of the lawn; the path from the front
      // door joins it halfway (both start under the eaves, against the wall)
      d.add(slab(3.2, 0.06, 8.6, paving, 4.9, 0.0, -6.7));
      d.add(slab(1.3, 0.06, 5.3, paving, -0.15, 0.0, -3.6));
      d.add(slab(2.9, 0.06, 1.3, paving, 1.9, 0.0, -5.6));
      // a flower bed under the window on the other side of the door
      const bed = slab(4.2, 0.08, 1.0, soilBed, -3.4, 0.0, -2.1);
      d.add(bed);
      tree(d, 9, -7, 6.5, 1.2);
      tree(d, -9.5, 4.5, 7.5, 3);
      tree(d, 9.5, 5.5, 6, 5);
      const bench = prop(BASE, 'bank', { length: 1.9 }, shadows);
      bench.group.position.set(-5.6, 0, -7.6);
      bench.group.rotation.y = 0.2;
      d.add(bench.group);
    }

    /* 3. health: a clinic with an ambulance at the door; the runway island beyond */
    {
      const d = clinic.deck;
      const building = prop(BASE, 'klinik', { length: 13.5 }, shadows);
      building.group.position.set(0, 0, 3.2);
      building.group.rotation.y = Math.PI;
      d.add(building.group);
      d.add(slab(16, 0.08, 6.4, paving, 0, 0.0, -4.0));
      const board = sign('SAĞLIK MERKEZİ', 6.4, 0.85, '#f4f6f7', '#1b4f8a');
      board.position.set(0, 3.35, -1.05);
      board.rotation.y = Math.PI;
      d.add(board);
      const amb = realCar(BASE, 'ambulans');
      amb.group.position.set(-3.2, 0.08, -4.6);
      amb.group.rotation.y = 0.05;
      d.add(amb.group);
      if (shadows)
        void loadModel(`${BASE}/ambulans.glb`).then(() => {
          shade(amb.group);
        });
      tree(d, 8.5, -5.5, 6, 0.7);
      tree(d, -9, -4, 5.5, 2.4);
    }
    {
      const d = runway.deck;
      // the island is an ellipse: keep the strip's corners on the grass
      const len = 2 * 0.76 * Math.min(runway.island.edge(0), runway.island.edge(Math.PI));
      const strip = slab(len, 0.2, 12, tarmac, 0, 0, 0.5);
      strip.receiveShadow = true;
      d.add(strip);
      for (const z of [-5.0, 6.0]) d.add(paint(len - 1, 0.25, 0, 0.103, z, lineM));
      for (let x = -len / 2 + 6; x < len / 2 - 4; x += 7)
        d.add(paint(4, 0.3, x, 0.103, 0.5, lineM));
      // threshold bars at the start of the runway
      for (let k = 0; k < 6; k++) {
        const z = -3.9 + k * 1.7 + (k > 2 ? 0.4 : 0);
        d.add(paint(5, 0.9, -len / 2 + 3.2, 0.103, z, lineM));
      }
      const plane = prop(BASE, 'ucak', { length: 36 }, shadows);
      plane.group.position.set(-2, 0.1, 0.5);
      d.add(plane.group);
      void plane.ready.then((model) => {
        model.traverse((o) => {
          if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
            const m = o.material;
            // painted aluminium: glossy white, black tyres and windows stay as they are
            if (m.color.r > 0.5) {
              m.color.set(0xf2f2f0);
              m.roughness = 0.32;
              m.metalness = 0.15;
            }
          }
        });
      });
    }

    /* 4. work: a modern shop on a paved corner, a customer on the way in */
    {
      const d = work.deck;
      d.add(slab(15, 0.08, 9, paving, 0, 0.0, -1.2));
      const shop = prop(BASE, 'dukkan', { length: 7.5 }, shadows);
      shop.group.position.set(0, 0.08, 1.6);
      shop.group.rotation.y = Math.PI;
      d.add(shop.group);
      // a plain shop sign on the light band above the windows
      const name = sign('MAĞAZA', 3.4, 0.62, '#f1ece3', '#23262b');
      name.position.set(-0.85, 3.58, -0.5);
      name.rotation.y = Math.PI;
      d.add(name);
      tree(d, -6.2, -3.2, 6, 1.1);
      tree(d, 6.5, 3.5, 5.5, 2.9);
    }
    const customer = walker(BASE, 'insan', 1.78, shadows);
    work.deck.add(customer.group);
    const customerBlob = blob(0.9, 0.9, 0.4);
    work.deck.add(customerBlob);

    /* 5. loved ones: a park with a loop path, trees, a bench, a man and his dog */
    const loop: Vector3[] = [];
    {
      const d = park.deck;
      const N = 64;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const rr = 5.2 + 0.5 * Math.sin(a * 2 + 1);
        loop.push(new Vector3(Math.cos(a) * rr * 1.1, 0, Math.sin(a) * rr));
      }
      // the gravel path, laid as short segments
      for (let i = 0; i < N; i++) {
        const a = loop[i] ?? new Vector3();
        const b = loop[(i + 1) % N] ?? a;
        const seg3 = slab(
          a.distanceTo(b) + 0.2,
          0.04,
          1.1,
          gravel,
          (a.x + b.x) / 2,
          0,
          (a.z + b.z) / 2,
        );
        seg3.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        d.add(seg3);
      }
      tree(d, -1.5, 1, 8.5, 0.3);
      tree(d, 9.2, 5.8, 7, 1.9);
      tree(d, -9.6, -4.4, 6.5, 3.3);
      tree(d, 3, 9.5, 6, 4.4);
      for (const [x, z, ry] of [
        [2.2, -8.1, 0.12],
        [-6.8, 5.6, Math.PI - 0.6],
      ] as const) {
        const b = prop(BASE, 'bank', { length: 1.9 }, shadows);
        b.group.position.set(x, 0, z);
        b.group.rotation.y = ry;
        d.add(b.group);
      }
    }
    const owner = walker(BASE, 'insan', 1.8, shadows);
    const dog = skinned(BASE, 'kopek', 0.72, Math.PI / 2, shadows);
    park.deck.add(owner.group, dog.group);
    const ownerBlob = blob(0.9, 0.9, 0.4);
    const dogBlob = blob(1.1, 0.6, 0.35);
    park.deck.add(ownerBlob, dogBlob);

    /* ------------------------------------------------------------- camera */
    const at = (sp: Spot, x: number, y: number, z: number): P3 => [
      sp.at.x + x,
      sp.at.y + y,
      sp.at.z + z,
    ];
    const SHOTS: Shot[] = [
      // the opening: the first islands over the clouds, the low sun beyond them
      {
        at: 0,
        pos: at(roads, -34, 26, 46),
        subj: at(roads, 6, -2, -10),
        tall: { pos: at(roads, -30, 30, 52), subj: at(roads, 4, -3, -6) },
      },
      {
        at: 1,
        pos: at(roads, 6, 7.5, -26),
        subj: at(roads, 0, 1.2, 0),
        side: 1,
        tall: { pos: at(roads, 2, 9, -27), subj: at(roads, 0, 1, 0) },
      },
      {
        at: 2,
        pos: at(home, 4, 8, -30),
        subj: at(home, 0, 2, 0),
        side: -1,
        tall: { pos: at(home, 2, 10, -31), subj: at(home, 0, 1.5, 0) },
      },
      {
        at: 3,
        pos: at(clinic, -10, 9, -32),
        subj: at(clinic, 6, 2, 4),
        side: 1,
        tall: { pos: at(clinic, -4, 11, -34), subj: at(clinic, 5, 2, 4) },
      },
      {
        at: 4,
        pos: at(work, -2, 6, -20),
        subj: at(work, 0, 2, 0),
        side: -1,
        tall: { pos: at(work, 1, 7.5, -21), subj: at(work, 0, 1.6, 0) },
      },
      {
        at: 5,
        pos: at(park, 4, 6, -17),
        subj: at(park, 0, 1, 0),
        side: 1,
        tall: { pos: at(park, 2, 8, -19), subj: at(park, 0, 0.8, 0) },
      },
      // the closing: back and up, the whole ring of islands around the last line
      {
        at: 6,
        pos: [0, 72, 178],
        subj: [0, -6, -12],
        tall: { pos: [0, 175, 175], subj: [0, 14, -14], exact: true },
      },
    ];
    const path = framed(SHOTS);

    /* ------------------------------------------------------------- motion */
    const r = rng(5);
    const bobs = spots.map(() => 0.25 + r() * 0.25);
    const focus = new Vector3();
    const dir = new Vector3();
    const tmp = new Vector3();
    const warm = new Color(0xfff0de);
    const carFrom = -roadLen / 2 + 2.6;
    let lastDist = 0;
    const loopLen = loop.reduce(
      (sum, p, i) => sum + p.distanceTo(loop[(i + 1) % loop.length] ?? p),
      0,
    );
    const onLoop = (u: number, out: Vector3): number => {
      const n = loop.length;
      const f = (((u % 1) + 1) % 1) * n;
      const i = Math.floor(f);
      const a = loop[i] ?? out;
      const b = loop[(i + 1) % n] ?? a;
      out.lerpVectors(a, b, f - i);
      return -Math.atan2(b.z - a.z, b.x - a.x);
    };

    return ({ s, t }) => {
      path.apply(camera, s);
      camera.getWorldDirection(dir);
      focus.copy(camera.position).addScaledVector(dir, 30);
      sun.follow(focus);

      spots.forEach((sp, i) => {
        sp.deck.position.y = sp.at.y + Math.sin(t * 0.35 + sp.phase) * (bobs[i] ?? 0.3);
      });

      /* the car drives in, waits in the middle of its lane, then drives on */
      const arrive = seg(s, 0.3, 1.0);
      const leave = seg(s, 1.35, 1.95);
      const ease = (k: number) => 1 - (1 - k) * (1 - k);
      const cx = carFrom + ease(arrive) * (1.5 - carFrom) + leave * leave * 9;
      car.roll(cx - car.group.position.x);
      car.group.position.x = cx;

      /* the customer walks across the square to the shop door */
      const w = seg(s, 3.45, 4.15);
      customer.group.position.set(-4.8 + w * 4.1, 0.08, -6.2 + w * 3.6);
      customer.group.rotation.y = -Math.atan2(3.6, 4.1);
      customer.hold(w * 3 * customer.duration);
      customerBlob.position.set(customer.group.position.x, 0.1, customer.group.position.z);

      /* the man and his dog stroll round the park path, passing the front at the stop */
      const along = 0.62 + seg(s, 4.2, 5.8) * 0.3;
      const dist = along * loopLen;
      owner.group.rotation.y = onLoop(along, tmp);
      owner.group.position.set(tmp.x, 0.04, tmp.z);
      owner.hold((dist / 2.9) * owner.duration);
      ownerBlob.position.set(tmp.x, 0.05, tmp.z);
      dog.group.rotation.y = onLoop(along + 1.4 / loopLen, tmp);
      // the dog keeps to the inside of the path, a step ahead
      dog.group.position.set(tmp.x * 0.92, 0.04, tmp.z * 0.92);
      dogBlob.position.set(tmp.x * 0.92, 0.05, tmp.z * 0.92);
      dog.step((dist - lastDist) * 0.9);
      lastDist = dist;

      clouds.update(t, warm);
    };
  });
};

export default init;
