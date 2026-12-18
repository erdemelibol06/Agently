/**
 * Agently: WEO "sinema" sahnelerinin video çalıştırıcısı (WEO'daki sayfa çalıştırıcısının yerine). Sahne dosyaları
 * değiştirilmeden `cinema(env, options, build)` çağırır; kaydırma yerine video zaman çizelgesi istasyonu (`s`) verir.
 * Model ve dokular inip gölgelendiriciler hazırlanınca `env.ready` çözülür; kayıt ondan sonra başlar.
 */
import type { Env, Frame, Scene } from '../core';
import { allLoaded, prepare } from './loading';
import { createWorld, type World, type WorldOptions } from './kit';

export interface Tick {
  /** İstasyon: 0 açılış, 1..n bölümler, n + 1 kapanış. */
  s: number;
  t: number;
  dt: number;
  n: number;
}

export type Build = (world: World) => (tick: Tick) => void;

/** Videoda sahneye verilen ortam. */
export interface VideoEnv extends Env {
  canvas: HTMLCanvasElement;
  chapters: number;
  small: boolean;
  width: number;
  height: number;
  ready?: Promise<void>;
}

/** Video karesi: Frame alanlarına ek olarak istasyon konumu. */
export type VideoFrame = Frame & { s: number };

export function cinema(env: Env, options: WorldOptions, build: Build): Scene | null {
  const v = env as VideoEnv;
  const world = createWorld(v.canvas, { ...options, small: v.small, video: true });
  // Kamera oranı sahne kurulmadan bilinsin (bazı sahneler dikey kadrajı kurulumda seçiyor).
  world.resize(v.width, v.height);
  const update = build(world);
  world.resize(v.width, v.height);
  v.ready = allLoaded().then(() => prepare(world.renderer, world.scene, world.camera));
  return {
    resize(w, h) {
      world.resize(w, h);
    },
    frame(f) {
      update({ s: (f as VideoFrame).s, t: f.t, dt: f.dt, n: v.chapters });
      const shadows = world.renderer.shadowMap;
      if (shadows.enabled) {
        shadows.autoUpdate = false;
        shadows.needsUpdate = true;
      }
      world.render();
    },
  };
}
