/**
 * 3D sahneyi videoya çizer: görünmeyen bir WebGL tuvalinde sahne zaman çizelgesiyle oynatılır; her karede
 * tuval kopyalanır (VideoSlide.live). Yalnızca web.
 */
import type { Env } from './core';
import { journeyDuration, loadScene, timelineAt, type Scene3d } from './catalog';
import type { VideoEnv, VideoFrame } from './sinema/run';

export interface LiveSlide {
  duration: number;
  /** local saniyesindeki kare. */
  draw: (local: number) => CanvasImageSource;
  caption: (local: number) => { text: string; subtext?: string; alpha: number } | null;
  dispose: () => void;
}

export async function prepare3dSlide(def: Scene3d, holds?: number[], w = 720, h = 1280, small = false): Promise<LiveSlide> {
  const init = await loadScene(def.scene);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const n = def.chapters.length;
  const env: VideoEnv = { stage: canvas as unknown as HTMLElement, calm: false, fine: true, canvas, chapters: n, small, width: w, height: h };
  const loseContext = () => {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  };
  const scene = await init(env as Env);
  if (!scene) throw new Error('3D sahne bu tarayıcıda çalışmıyor (WebGL yok).');
  // Modeller ve dokular inmeden kayda başlanmaz (boş sokak olmasın); yavaş bağlantıda en çok 40 sn beklenir.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([env.ready ?? Promise.resolve(), new Promise((r) => (timer = setTimeout(r, 40_000)))]);
  } catch (e) {
    // Model yüklenemedi: WebGL bağlamı serbest bırakılır (sayfada açık bağlam sınırı dolmasın).
    loseContext();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  let last = 0;
  const frame = (local: number) => {
    const { s } = timelineAt(local, n, holds);
    const dt = Math.min(0.1, Math.max(0, local - last));
    last = local;
    const f: VideoFrame = { t: local, dt, p: 0, speed: 0, w, h, mx: 0, my: 0, inside: false, s };
    scene.frame(f);
  };
  // Parçacıklar (yağmur, kıvılcım) ilk karelerde birikmesin diye birkaç kare önceden çizilir.
  for (let i = 0; i < 5; i++) frame(i / 30);
  last = 0;
  return {
    duration: journeyDuration(n, holds),
    draw(local) {
      frame(local);
      return canvas;
    },
    caption(local) {
      const c = timelineAt(local, n, holds);
      if (!c.caption || c.alpha <= 0) return null;
      if (c.caption > n) return { text: def.outro, alpha: c.alpha };
      const ch = def.chapters[c.caption - 1];
      return { text: ch.title, subtext: ch.text, alpha: c.alpha };
    },
    dispose: loseContext,
  };
}
