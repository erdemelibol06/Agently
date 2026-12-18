/**
 * WEO "sinema" sahnelerinin Agently'deki çalıştırıcısı. Sahne dosyaları değiştirilmeden `cinema(env, options, build)`
 * çağırır; burada kaydırma yerine video zaman çizelgesi istasyon konumunu (`s`) verir.
 */
import type { Env, Frame, Scene } from './core';
import { createWorld, type World, type WorldOptions } from './kit';

export interface Tick {
  /** İstasyon: 0 açılış, 1..n bölümler, n + 1 kapanış. */
  s: number;
  t: number;
  dt: number;
  n: number;
}

export type Build = (world: World) => (tick: Tick) => void;

/** Videoda sahneye verilen ortam: çizim tuvali ve bölüm sayısı. */
export interface VideoEnv extends Env {
  canvas: HTMLCanvasElement;
  chapters: number;
  small: boolean;
}

/** Video karesi: Frame alanlarına ek olarak istasyon konumu. */
export type VideoFrame = Frame & { s: number };

export function cinema(env: Env, options: WorldOptions, build: Build): Scene | null {
  const v = env as VideoEnv;
  const world = createWorld(v.canvas, { ...options, small: v.small, video: true });
  const update = build(world);
  return {
    resize(w, h) {
      world.resize(w, h);
    },
    frame(f) {
      update({ s: (f as VideoFrame).s, t: f.t, dt: f.dt, n: v.chapters });
      world.render();
    },
  };
}
