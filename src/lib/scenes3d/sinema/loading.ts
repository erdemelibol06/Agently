import { Material, Texture, type Camera, type Object3D } from 'three';

/**
 * Downloads a 3D scene is still waiting for. The scene runner keeps the photo poster up until
 * they are done, so a visitor never sees an empty street or blank boxes while models arrive.
 */
const pending = new Set<Promise<unknown>>();

export function track<T>(p: Promise<T>): Promise<T> {
  pending.add(p);
  const done = () => pending.delete(p);
  p.then(done, done);
  return p;
}

/**
 * Resolves once every download asked for so far has arrived or failed, including any asked for
 * while waiting (a model that starts the next one when it lands).
 */
export async function allLoaded(): Promise<void> {
  while (pending.size) {
    await Promise.allSettled([...pending]);
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** What `prepare` needs of a three.js renderer (kept narrow so it can be tested without WebGL). */
export interface Preparer {
  initTexture: (t: Texture) => void;
  compileAsync: (scene: Object3D, camera: Camera) => Promise<unknown>;
}

/**
 * Uploads every texture and compiles every shader of the scene behind the poster, hidden objects
 * included (a fire, a flood or a car that appears later in the journey). Otherwise the browser
 * does this the first time each one comes into view, and the picture stalls or goes blank while
 * the visitor scrolls.
 */
export async function prepare(renderer: Preparer, scene: Object3D, camera: Camera): Promise<void> {
  const hidden: Object3D[] = [];
  const textures = new Set<Texture>();
  scene.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
    const m: unknown = 'material' in o ? o.material : undefined;
    const mats: unknown[] = Array.isArray(m) ? m : m ? [m] : [];
    for (const mat of mats)
      if (mat instanceof Material)
        for (const v of Object.values(mat) as unknown[])
          if (v instanceof Texture) textures.add(v as Texture);
  });
  let done: Promise<unknown>;
  try {
    for (const t of textures) renderer.initTexture(t);
    // compileAsync starts every program at once; only the waiting is asynchronous, so the
    // hidden objects are hidden again before the next frame is drawn
    done = renderer.compileAsync(scene, camera);
  } finally {
    for (const o of hidden) o.visible = false;
  }
  await done.catch(() => undefined);
}
