/** Small motion toolkit for the "deneyim" homepages. No dependencies; pure parts are unit tested. */

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before a, 1 after b, eased in between. */
export function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export interface Spring {
  x: number;
  v: number;
}
/** One step of a damped spring; dt is capped so a background tab cannot blow it up. */
export function springStep(s: Spring, target: number, k: number, c: number, dt: number): Spring {
  const h = Math.min(dt, 1 / 30);
  const v = s.v + (k * (target - s.x) - c * s.v) * h;
  return { x: s.x + v * h, v };
}

/** How far a tall section with a sticky stage has been scrolled (0..1). */
export function progressOf(top: number, height: number, viewport: number): number {
  const span = height - viewport;
  return clamp(span > 40 ? -top / span : -top / Math.max(height, 1));
}

export interface Cover {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Where object-fit: cover puts an image, so drawings can be pinned to spots in a photo. */
export function coverRect(iw: number, ih: number, w: number, h: number, px = 0.5, py = 0.5): Cover {
  const s = Math.max(w / iw, h / ih);
  return { x: (w - iw * s) * px, y: (h - ih * s) * py, w: iw * s, h: ih * s };
}

export interface Frame {
  /** Seconds since start and since the last frame. */
  t: number;
  dt: number;
  /** Smoothed scroll progress of the hero, 0..1. */
  p: number;
  /** Smoothed scroll speed in viewport heights per second. */
  speed: number;
  w: number;
  h: number;
  /** Pointer inside the stage (px); `inside` is false on touch or when it left. */
  mx: number;
  my: number;
  inside: boolean;
}

export interface Env {
  stage: HTMLElement;
  /** Visitor asked for reduced motion: draw one finished frame, never loop. */
  calm: boolean;
  fine: boolean;
}

export interface Scene {
  resize?: (w: number, h: number) => void;
  frame: (f: Frame) => void;
  /** Progress shown to visitors who asked for reduced motion. */
  calmAt?: number;
}
export type SceneInit = (env: Env) => Scene | null | Promise<Scene | null>;

/** The caller names the element type, like querySelector does. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function q<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Sahne öğesi yok: ${sel}`);
  return el;
}

export function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas yok');
  return c;
}

/** Sizes a canvas for the screen and returns the pixel ratio used. */
export function fit(canvas: HTMLCanvasElement, w: number, h: number, max = 1.5): number {
  const d = Math.min(max, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * d);
  canvas.height = Math.round(h * d);
  canvas.getContext('2d')?.setTransform(d, 0, 0, d, 0, 0);
  return d;
}

export async function ready(img: HTMLImageElement): Promise<HTMLImageElement> {
  if (!img.complete || !img.naturalWidth) await img.decode().catch(() => undefined);
  return img;
}

/** A block opens once its top passes the line, and stays open when the page jumps past it. */
export const isRevealed = (top: number, line: number) => top < line;
