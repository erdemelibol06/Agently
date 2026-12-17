import { serverFetch } from '../../src/lib/web/server';

/**
 * Web sürümü: görsellerden dikey (9:16) kısa video tarayıcıda çizilir (canvas) ve MediaRecorder ile MP4 olarak
 * kaydedilir, sonra sunucuya yüklenir. Video gerçek süresinde kaydedilir (7 saniyelik animasyon ~7 saniye sürer);
 * bu sırada sekme açık kalmalıdır. Tarayıcı MP4 kaydedemiyorsa (eski sürümler) özellik kapalı görünür.
 * Birleştirme (concatVideos) web'de yoktur.
 */

export interface VideoSlide {
  uri: string;
  duration: number;
  text?: string;
  subtext?: string;
}

export interface SlideshowOptions {
  output: string;
  width?: number;
  height?: number;
  fps?: number;
  transition?: 'fade' | 'slide' | 'zoom' | 'none';
  accent?: string;
  logo?: string;
  progress?: boolean;
}

const MP4_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'];
const TRANSITION = 0.5;

function mp4Type(): string | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (typeof (HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream !== 'function') return null;
  return MP4_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export const isVideoRenderAvailable = (): boolean => mp4Type() !== null;
/** Parça videoları birleştirme web'de yok. */
export const isConcatAvailable = (): boolean => false;

async function loadImage(uri: string): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(uri, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Görsel okunamadı');
  const blob = await res.blob();
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  const img = new Image();
  await new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error('Görsel okunamadı'));
    img.src = url;
  });
  return img;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

export async function renderSlideshow(slides: VideoSlide[], options: SlideshowOptions): Promise<string> {
  const type = mp4Type();
  if (!type) throw new Error('Bu tarayıcı video kaydedemiyor. Chrome, Edge ya da Safari\'nin güncel sürümünü kullanın.');
  if (!slides.length) throw new Error('Sahne yok');
  const W = options.width ?? 1080;
  const H = options.height ?? 1920;
  const fps = options.fps ?? 30;
  const images = await Promise.all(slides.map((s) => loadImage(s.uri)));
  const logo = options.logo ? await loadImage(options.logo).catch(() => null) : null;
  const accent = options.accent ?? '#2B59C3';
  const transition = options.transition ?? 'fade';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tarayıcı çizim desteklemiyor');
  const starts: number[] = [];
  let total = 0;
  for (const s of slides) {
    starts.push(total);
    total += s.duration;
  }

  const drawImage = (img: ImageBitmap | HTMLImageElement, progress: number, alpha: number, dx = 0) => {
    const iw = img.width;
    const ih = img.height;
    const zoom = 1 + 0.12 * progress;
    const scale = Math.max(W / iw, H / ih) * zoom;
    const w = iw * scale;
    const h = ih * scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (W - w) / 2 + dx, (H - h) / 2, w, h);
    ctx.globalAlpha = 1;
  };

  const drawText = (s: VideoSlide, alpha: number) => {
    const grad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);
    ctx.globalAlpha = alpha;
    const pad = 80;
    let y = H - 260;
    ctx.font = '600 40px Inter, system-ui, -apple-system, sans-serif';
    const sub = s.subtext ? wrap(ctx, s.subtext, W - pad * 2) : [];
    ctx.font = '800 76px Inter, system-ui, -apple-system, sans-serif';
    const title = s.text ? wrap(ctx, s.text, W - pad * 2) : [];
    y -= (title.length - 1) * 88 + sub.length * 54;
    ctx.fillStyle = accent;
    ctx.fillRect(pad, y - 110, 120, 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'alphabetic';
    for (const l of title) {
      ctx.font = '800 76px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(l, pad, y);
      y += 88;
    }
    ctx.font = '600 40px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const l of sub) {
      ctx.fillText(l, pad, y);
      y += 54;
    }
    ctx.globalAlpha = 1;
  };

  const frame = (t: number) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    let i = starts.findIndex((st, k) => t >= st && t < st + slides[k].duration);
    if (i < 0) i = slides.length - 1;
    const s = slides[i];
    const local = t - starts[i];
    drawImage(images[i], Math.min(1, local / s.duration), 1);
    const left = s.duration - local;
    const next = i + 1 < slides.length && left < TRANSITION && transition !== 'none' ? i + 1 : -1;
    if (next >= 0) {
      const k = 1 - left / TRANSITION;
      if (transition === 'slide') drawImage(images[next], 0, 1, W * (1 - k));
      else drawImage(images[next], 0, k);
    }
    drawText(s, Math.min(1, local / 0.5));
    if (logo) {
      const lh = 110;
      const lw = (logo.width / logo.height) * lh;
      ctx.drawImage(logo, W - lw - 60, 90, Math.min(lw, 360), lh);
    }
    if (options.progress) {
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(60, 50, W - 120, 8);
      ctx.fillStyle = accent;
      ctx.fillRect(60, 50, (W - 120) * Math.min(1, t / total), 8);
    }
  };

  const stream = (canvas as HTMLCanvasElement & { captureStream(fps: number): MediaStream }).captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
  frame(0);
  rec.start(500);
  const t0 = performance.now();
  await new Promise<void>((ok) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) {
        frame(total - 0.001);
        ok();
        return;
      }
      frame(t);
      setTimeout(tick, 1000 / fps);
    };
    tick();
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
  const blob = new Blob(chunks, { type: 'video/mp4' });
  if (blob.size < 1000) throw new Error('Video kaydedilemedi');
  const res = await serverFetch(options.output, { method: 'PUT', body: blob, headers: { 'Content-Type': 'video/mp4' } });
  if (!res.ok) throw new Error('Video sunucuya kaydedilemedi');
  return options.output;
}

export function concatVideos(): Promise<string> {
  return Promise.reject(new Error('Video birleştirme web sürümünde yok.'));
}
