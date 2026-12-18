/**
 * A real dog for the gercek-* designs: a rigged labrador (glTF, idle clip) posed in code. The
 * rig's paws hang on IK bones, so after the legs are turned the paw bones are moved to the leg
 * ends ("follow"). Gaits are simple sine cycles: a trot, a three-legged limp, lying on the side.
 */
import {
  AnimationMixer,
  Box3,
  Bone,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from 'three';
import { loadModel } from './real';

/** Pose of one frame; every field is optional and 0 means "as at rest". */
export interface DogPose {
  /** Gait phase in radians (advance it with the distance covered). */
  phase?: number;
  /** Stride 0..1: 0 stands, 0.6 walks, 1 runs. */
  stride?: number;
  /** 0..1: the front left paw held up off the ground. */
  limp?: number;
  /** 0..1: lying down like a sphinx (legs folded, body lowered by about 0.4 × height). */
  rest?: number;
  /** Tail wag: phase and size (0..1). */
  wag?: number;
  wagSize?: number;
  /** Head turn to the side (radians, + to the dog's left) and nod (+ down). */
  look?: number;
  nod?: number;
}

export interface RealDog {
  /** Place and turn this; the dog faces +x and stands on y = 0. */
  group: Group;
  /** Fires when the model is in; the paw anchor exists from then on. */
  ready: Promise<void>;
  /** Advance the idle clip and apply a pose. */
  pose: (dt: number, p: DogPose) => void;
  /** Rides on the front left forearm (for a bandage): metres, y up along the leg. */
  paw: Group;
}

const LEGS = [
  ['FrontLowerLegL', 'IKFrontLegL'],
  ['FrontLowerLegR', 'IKFrontLegR'],
  ['BackLowerLegL', 'IKBackLegL'],
  ['BackLowerLegR', 'IKBackLegR'],
] as const;

/** A labrador about `height` metres to the top of the head. */
export function realDog(base: string, file: string, height = 0.72): RealDog {
  const group = new Group();
  const paw = new Group();
  const bones = new Map<string, Bone>();
  const rest = new Map<string, { q: Quaternion; qw: Quaternion }>();
  const rel: Matrix4[] = [];
  let root: Object3D | null = null;
  let mixer: AnimationMixer | null = null;
  const inv = new Matrix4();
  const m = new Matrix4();
  const pm = new Matrix4();
  const flat = new Matrix4();
  const wrist = new Vector3();
  const X = new Vector3(1, 0, 0);
  const Y = new Vector3(0, 1, 0);
  const r = new Quaternion();
  const d = new Quaternion();

  const model = (b: Object3D, out: Matrix4) => out.multiplyMatrices(inv, b.matrixWorld);

  const ready = loadModel(`${base}/${file}.glb`).then((gltf) => {
    const body = gltf.scene;
    const box = new Box3().setFromObject(body);
    body.scale.setScalar(height / Math.max(box.max.y, 0.01));
    // the model faces +z: turn it to face +x like the cars and people
    const inner = new Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(body);
    group.add(inner);
    body.updateMatrixWorld(true);
    inv.copy(body.matrixWorld).invert();
    let skin: SkinnedMesh | null = null;
    body.traverse((o) => {
      if (o instanceof Bone) bones.set(o.name.replace(/_\d+$/, ''), o as Bone);
      if (o instanceof Mesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        if (o instanceof SkinnedMesh) skin = o;
      }
    });
    for (const [n, b] of bones) {
      const qw = new Quaternion();
      model(b, m).decompose(new Vector3(), qw, new Vector3());
      rest.set(n, { q: b.quaternion.clone(), qw });
    }
    for (const [leg, ik] of LEGS) {
      const l = bones.get(leg);
      const k = bones.get(ik);
      rel.push(l && k ? model(l, new Matrix4()).invert().multiply(model(k, m)) : new Matrix4());
    }
    // a few claw vertices hang on a bone that never moves: give them to the nearest paw
    const sk = skin as SkinnedMesh | null;
    if (sk) {
      const list = sk.skeleton.bones;
      const still = list.findIndex((b) => b.name.startsWith('neutral'));
      const paws = ['FFL', 'FFR', 'FFBL', 'FFBR'].map((n) => {
        const b = bones.get(n);
        return {
          i: b ? list.indexOf(b) : -1,
          p: b ? b.getWorldPosition(new Vector3()) : new Vector3(),
        };
      });
      const J = sk.geometry.getAttribute('skinIndex');
      const W = sk.geometry.getAttribute('skinWeight');
      const P = sk.geometry.getAttribute('position');
      const v = new Vector3();
      if (still >= 0)
        for (let i = 0; i < J.count; i++)
          for (let c = 0; c < 4; c++) {
            if (J.getComponent(i, c) !== still || W.getComponent(i, c) <= 0) continue;
            v.fromBufferAttribute(P, i).applyMatrix4(sk.matrixWorld);
            let best = paws[0];
            for (const p of paws) if (best && p.p.distanceTo(v) < best.p.distanceTo(v)) best = p;
            if (best && best.i >= 0) J.setComponent(i, c, best.i);
          }
      J.needsUpdate = true;
    }
    // the mouth hair is a loose mesh: let it ride on the head
    const head = bones.get('Head');
    body.traverse((o) => {
      if (o instanceof Mesh && !(o instanceof SkinnedMesh) && head) head.attach(o);
    });
    // the paw anchor: halfway down the front left forearm, y along the leg, in metres
    const elbow = bones.get('FrontLowerLegL');
    const foot = bones.get('FFL');
    if (elbow && foot) {
      group.updateMatrixWorld(true);
      const e = body.worldToLocal(elbow.getWorldPosition(new Vector3()));
      const f = body.worldToLocal(foot.getWorldPosition(new Vector3()));
      paw.position.lerpVectors(e, f, 0.55);
      paw.quaternion.setFromUnitVectors(Y, e.sub(f).normalize());
      paw.scale.setScalar(1 / body.scale.x);
      body.add(paw);
      group.updateMatrixWorld(true);
      elbow.attach(paw);
    }
    root = body;
    const clip = gltf.animations[0];
    if (clip) {
      clip.tracks = clip.tracks.filter((t) => !t.name.includes('morphTargetInfluences'));
      mixer = new AnimationMixer(body);
      mixer.clipAction(clip).play();
    }
  });

  /** Turns a bone by `a` about a model-space axis, on top of its current (animated) pose. */
  const turn = (name: string, a: number, axis = X) => {
    const b = bones.get(name);
    const R = rest.get(name);
    if (!b || !R || a === 0) return;
    r.setFromAxisAngle(axis, a);
    d.copy(R.qw).invert().multiply(r).multiply(R.qw);
    b.quaternion.multiply(d);
  };

  return {
    group,
    ready,
    paw,
    pose(dt, p) {
      if (!root) return;
      // back to the rest pose, then the idle clip, then the turns on top
      for (const [n, b] of bones) {
        const R = rest.get(n);
        if (R) b.quaternion.copy(R.q);
      }
      mixer?.update(dt);
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      const ph = p.phase ?? 0;
      const st = p.stride ?? 0;
      const limp = p.limp ?? 0;
      const lie = p.rest ?? 0;
      // trot: diagonal pairs swing together (front left with back right)
      const legs: [string, string, number, boolean][] = [
        ['FrontUpperLeg', 'FrontLowerLeg', 0, true],
        ['FrontUpperLeg', 'FrontLowerLeg', Math.PI, true],
        ['BackLeg', 'BackLowerLeg', Math.PI, false],
        ['BackLeg', 'BackLowerLeg', 0, false],
      ];
      legs.forEach(([up, low, off, front], i) => {
        const side = i % 2 === 0 ? 'L' : 'R';
        const s = Math.sin(ph + off);
        // swing: - forward, + back; the lower leg folds while the paw travels forward
        const lift = Math.max(0, Math.sin(ph + off + 1.3));
        let a = s * 0.5 * st;
        let b = (front ? 1.1 : -0.7) * lift * st;
        if (front && side === 'L') {
          a = a * (1 - limp) - 0.9 * limp;
          b = b * (1 - limp) + 2.4 * limp;
        }
        // lying down like a sphinx: forearms flat in front, hind legs tucked under the belly
        a += lie * (front ? -0.8 : -1.0);
        b += lie * (front ? -0.5 : -0.9);
        turn(`${up}${side}`, a);
        turn(`${low}${side}`, b);
        if (!front) turn(`BackUpperLeg${side}`, lie * 1.2);
      });
      // the body bobs with the gait, the head stays steady
      turn('Back', Math.sin(ph * 2) * 0.03 * st);
      turn('Neck1', -Math.sin(ph * 2) * 0.04 * st + (p.nod ?? 0) * 0.5);
      turn('Neck2', (p.look ?? 0) * 0.5, Y);
      turn('Head', (p.look ?? 0) * 0.5, Y);
      turn('Head', (p.nod ?? 0) * 0.4);
      // tail: carried higher when moving, wags side to side
      const w = Math.sin(p.wag ?? 0) * (p.wagSize ?? 0);
      turn('Tail1', -0.25 * st);
      for (const t of ['Tail1', 'Tail2', 'Tail3', 'Tail4']) turn(t, w * 0.3, Y);
      // paws follow the leg ends
      root.updateMatrixWorld(true);
      LEGS.forEach(([leg, ik], i) => {
        const l = bones.get(leg);
        const k = bones.get(ik);
        const R = rel[i];
        if (!l || !k || !R || !k.parent) return;
        model(l, m).multiply(R);
        // lying down, the front paws lie flat on the ground instead of standing on their toes
        if (i < 2 && lie > 0) {
          wrist.setFromMatrixPosition(m);
          m.setPosition(0, 0, 0)
            .premultiply(flat.makeRotationX(lie * 1.3))
            .setPosition(wrist);
        }
        model(k.parent, pm).invert();
        m.premultiply(pm);
        m.decompose(k.position, k.quaternion, k.scale);
      });
    },
  };
}
