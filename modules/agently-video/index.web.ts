import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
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
  /** Web: görsel yerine marka renginde açılış / kapanış kartı (uri kullanılmaz). */
  card?: 'intro' | 'outro';
  /** Web: kartın altında küçük yazı (ör. lisans). */
  footnote?: string;
  /** Web: canlı çizilen sahne (3D); uri kullanılmaz, yazı her karede caption'dan gelir. */
  live?: {
    draw: (local: number) => CanvasImageSource;
    caption: (local: number) => { text: string; subtext?: string; alpha: number } | null;
  };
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
  /** Web: açılış / kapanış kartlarının logosu ve rengi. */
  cardLogo?: string;
  cardColor?: string;
  /** Web: videonun tam uzunluğunda mono ses izi (seslendirme). */
  audio?: { samples: Float32Array; rate: number };
  /** Web: ses videoya eklenebildi mi (tarayıcı ses kodlayamıyorsa false). */
  onAudio?: (included: boolean, codec?: 'aac' | 'opus') => void;
}

const MP4_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'];
const TRANSITION = 0.5;

function mp4Type(): string | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (typeof (HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream !== 'function') return null;
  return MP4_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export const isVideoRenderAvailable = (): boolean => mp4Type() !== null || (typeof window !== 'undefined' && typeof VideoEncoder !== 'undefined');
/** Parça videoları birleştirme web'de yok. */
export const isConcatAvailable = (): boolean => false;

async function loadImage(uri: string): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(uri, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Görsel okunamadı');
  const blob = await res.blob();
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error('Görsel okunamadı'));
      img.src = url;
    });
    // Çözülen görsel bellekte kalır; adres serbest bırakılır (sızıntı olmasın).
    if (typeof img.decode === 'function') await img.decode().catch(() => {});
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** ImageBitmap'ler çizimden sonra kapatılır (GPU/bellek hemen boşalsın). */
function closeImages(list: (ImageBitmap | HTMLImageElement | null)[]) {
  for (const i of list) if (i && 'close' in i && typeof i.close === 'function') i.close();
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
  if (!isVideoRenderAvailable()) throw new Error('Bu tarayıcı video kaydedemiyor. Chrome, Edge ya da Safari\'nin güncel sürümünü kullanın.');
  if (!slides.length) throw new Error('Sahne yok');
  const W = options.width ?? 1080;
  const H = options.height ?? 1920;
  const fps = options.fps ?? 30;
  const images = await Promise.all(slides.map((s) => (s.card || s.live ? Promise.resolve(null) : loadImage(s.uri))));
  const logo = options.logo ? await loadImage(options.logo).catch(() => null) : null;
  const cardLogo = slides.some((s) => s.card) && options.cardLogo ? await loadImage(options.cardLogo).catch(() => null) : null;
  const cardColor = options.cardColor ?? options.accent ?? '#1F3A68';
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

  /** Marka renginde açılış / kapanış kartı: ortada beyaz zeminde logo, altında yazılar. */
  const drawCard = (s: VideoSlide, local: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, cardColor);
    g.addColorStop(1, shade(cardColor, -0.45));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Hafif yuvarlak süsler.
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.arc(W * 0.95, H * 0.1, 360, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.05, H * 0.92, 300, 0, Math.PI * 2);
    ctx.fill();
    const k = Math.min(1, local / 0.6);
    const appear = 1 - (1 - k) * (1 - k);
    let y = H * 0.4;
    if (cardLogo) {
      const lh = 200 * (0.9 + 0.1 * appear);
      const lw = Math.min((cardLogo.width / cardLogo.height) * lh, W - 260);
      const bw = lw + 100;
      const bh = lh + 80;
      ctx.globalAlpha = alpha * appear;
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, (W - bw) / 2, y - bh / 2, bw, bh, 36);
      ctx.fill();
      ctx.drawImage(cardLogo, (W - lw) / 2, y - lh / 2, lw, lh);
      y += bh / 2 + 120;
    } else y = H * 0.45;
    const tk = Math.min(1, Math.max(0, (local - 0.25) / 0.5));
    ctx.globalAlpha = alpha * tk;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 66px Inter, system-ui, -apple-system, sans-serif';
    for (const l of s.text ? wrap(ctx, s.text, W - 160) : []) {
      ctx.fillText(l, W / 2, y + (1 - tk) * 30);
      y += 80;
    }
    if (s.subtext) {
      y += 20;
      ctx.font = '600 44px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const part of s.subtext.split('\n')) {
        for (const l of wrap(ctx, part, W - 160)) {
          ctx.fillText(l, W / 2, y + (1 - tk) * 30);
          y += 60;
        }
      }
    }
    if (s.footnote) {
      ctx.globalAlpha = alpha * 0.7;
      ctx.font = '500 26px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      const lines = wrap(ctx, s.footnote, W - 160);
      lines.forEach((l, k) => ctx.fillText(l, W / 2, H - 90 - (lines.length - 1 - k) * 34));
    }
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  };

  const drawSlide = (i: number, progress: number, local: number, alpha: number, dx = 0) => {
    const img = images[i];
    const live = slides[i].live;
    if (live) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(live.draw(local), dx, 0, W, H);
      ctx.globalAlpha = 1;
    } else if (slides[i].card || !img) drawCard(slides[i], local, alpha);
    else drawImage(img, progress, alpha, dx);
  };

  const drawText = (s: Pick<VideoSlide, 'text' | 'subtext'>, alpha: number) => {
    ctx.globalAlpha = alpha;
    const grad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);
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
    drawSlide(i, Math.min(1, local / s.duration), local, 1);
    const left = s.duration - local;
    const next = i + 1 < slides.length && left < TRANSITION && transition !== 'none' ? i + 1 : -1;
    if (s.live) {
      const c = s.live.caption(local);
      if (c) drawText(c, c.alpha);
    } else if (!s.card) drawText(s, Math.min(1, local / 0.5));
    if (next >= 0) {
      const k = 1 - left / TRANSITION;
      if (transition === 'slide' && !slides[next].card && !s.card) drawSlide(next, 0, 0, 1, W * (1 - k));
      else drawSlide(next, 0, 0, k);
    }
    if (s.card) return;
    if (logo && logo.width > 0 && logo.height > 0) {
      // Oran korunur: geniş logoda genişlik 360 ile sınırlanınca yükseklik de küçülür.
      const lw = Math.min((logo.width / logo.height) * 110, 360);
      const lh = (lw * logo.height) / logo.width;
      ctx.drawImage(logo, W - lw - 60, 90, lw, lh);
    }
    if (options.progress) {
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(60, 50, W - 120, 8);
      ctx.fillStyle = accent;
      ctx.fillRect(60, 50, (W - 120) * Math.min(1, t / total), 8);
    }
  };

  // Kare kare kodlama (WebCodecs): cihaz ne kadar yavaş çizerse çizsin video akıcı ve tam süresinde çıkar
  // (ağır 3D sahnelerde gerçek zamanlı kayıt kare atlıyordu). Desteklenmezse gerçek zamanlı kayda dönülür.
  const audio = options.audio ? resample(options.audio.samples, options.audio.rate, AUDIO_RATE, total) : null;
  let audioIncluded = false;
  let audioCodecUsed: 'aac' | 'opus' | undefined;
  let blob: Blob;
  try {
    blob =
      (await encodeOffline(canvas, frame, total, fps, audio, (ok, c) => ((audioIncluded = ok), (audioCodecUsed = c)))) ??
      (type ? await recordRealtime(canvas, frame, total, fps, type, audio, (ok) => ((audioIncluded = ok), (audioCodecUsed = 'aac'))) : new Blob([]));
  } finally {
    closeImages([...images, logo, cardLogo]);
    canvas.width = 0;
    canvas.height = 0;
  }
  options.onAudio?.(!!audio && audioIncluded, audioCodecUsed);
  if (blob.size < 1000) throw new Error('Video kaydedilemedi');
  const res = await serverFetch(options.output, { method: 'PUT', body: blob, headers: { 'Content-Type': 'video/mp4' } });
  if (!res.ok) throw new Error('Video sunucuya kaydedilemedi');
  return options.output;
}

function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amount < 0 ? c * amount : (255 - c) * amount))));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Var olan videoya ses izi ekler (seslendirme): video kare kare okunup yeniden kodlanır, ses AAC (yoksa Opus)
 * olarak eklenir ve output'a yüklenir. Ses videodan uzunsa sonu kısılarak kesilir.
 */
export async function dubVideo(
  source: string,
  audio: { samples: Float32Array; rate: number },
  output: string,
  onAudio?: (included: boolean, codec?: 'aac' | 'opus') => void,
): Promise<number> {
  const blob = await (await fetch(source, { credentials: 'same-origin' })).blob();
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await new Promise<void>((ok, fail) => {
      video.onloadeddata = () => ok();
      video.onerror = () => fail(new Error('Video açılamadı'));
    });
    const total = video.duration;
    if (!Number.isFinite(total) || total <= 0) throw new Error('Video süresi okunamadı');
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, video.videoWidth - (video.videoWidth % 2));
    canvas.height = Math.max(2, video.videoHeight - (video.videoHeight % 2));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Tarayıcı çizim desteklemiyor');
    const seek = (t: number) =>
      new Promise<void>((ok) => {
        if (Math.abs(video.currentTime - t) < 0.001) return ok();
        const done = () => {
          video.removeEventListener('seeked', done);
          ok();
        };
        video.addEventListener('seeked', done);
        video.currentTime = t;
      });
    const frame = async (t: number) => {
      await seek(t);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    };
    const track = resample(audio.samples, audio.rate, AUDIO_RATE, total);
    // Videodan taşan sesin son yarım saniyesi kısılır (cümle ortasında sert kesilmesin).
    const fade = Math.round(AUDIO_RATE * 0.5);
    for (let i = Math.max(0, track.length - fade); i < track.length; i++) track[i] *= (track.length - i) / fade;
    let included = false;
    let codec: 'aac' | 'opus' | undefined;
    const out = await encodeOffline(canvas, frame, total, 30, track, (ok, c) => ((included = ok), (codec = c)));
    if (!out || out.size < 1000) throw new Error('Bu tarayıcı videoyu yeniden kodlayamıyor. Chrome ya da Safari\'nin güncel sürümünü kullanın.');
    onAudio?.(included, codec);
    const res = await serverFetch(output, { method: 'PUT', body: out, headers: { 'Content-Type': 'video/mp4' } });
    if (!res.ok) throw new Error('Video sunucuya kaydedilemedi');
    return total;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Videonun süresi (saniye). */
export async function videoDuration(source: string): Promise<number> {
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.src = source;
  try {
    return await new Promise<number>((ok, fail) => {
      video.onloadedmetadata = () => ok(video.duration);
      video.onerror = () => fail(new Error('Video açılamadı'));
    });
  } finally {
    // Öğe bağlantıyı açık tutmasın.
    video.removeAttribute('src');
    video.load();
  }
}

export function concatVideos(): Promise<string> {
  return Promise.reject(new Error('Video birleştirme web sürümünde yok.'));
}

const AVC_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032'];

/** WebCodecs ile kare kare H.264 MP4. Tarayıcı desteklemiyorsa null. */
const AUDIO_RATE = 48000;

/** Basit doğrusal yeniden örnekleme; çıktı tam total saniye. */
function resample(src: Float32Array, from: number, to: number, total: number): Float32Array {
  const out = new Float32Array(Math.round(total * to));
  const k = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * k;
    const a = Math.floor(x);
    if (a + 1 >= src.length) {
      if (a < src.length) out[i] = src[a];
      continue;
    }
    out[i] = src[a] + (src[a + 1] - src[a]) * (x - a);
  }
  return out;
}

/** Tarayıcının MP4'e kodlayabildiği ses: önce AAC (Instagram ve tüm oynatıcılar), yoksa Opus. */
async function audioCodec(): Promise<{ codec: string; mux: 'aac' | 'opus' } | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
  for (const c of [
    { codec: 'mp4a.40.2', mux: 'aac' as const },
    { codec: 'opus', mux: 'opus' as const },
  ]) {
    try {
      const r = await AudioEncoder.isConfigSupported({ codec: c.codec, sampleRate: AUDIO_RATE, numberOfChannels: 1, bitrate: 128_000 });
      if (r.supported) return c;
    } catch {
      /* sonraki */
    }
  }
  return null;
}

async function encodeOffline(
  canvas: HTMLCanvasElement,
  frame: (t: number) => void | Promise<void>,
  total: number,
  fps: number,
  audio: Float32Array | null = null,
  onAudio: (included: boolean, codec?: 'aac' | 'opus') => void = () => {},
): Promise<Blob | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  const width = canvas.width;
  const height = canvas.height;
  let codec: string | null = null;
  for (const c of AVC_CODECS) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec: c, width, height, bitrate: 5_000_000, framerate: fps });
      if (r.supported) {
        codec = c;
        break;
      }
    } catch {
      /* sonraki */
    }
  }
  if (!codec) return null;
  const ac = audio ? await audioCodec() : null;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    ...(ac ? { audio: { codec: ac.mux, numberOfChannels: 1, sampleRate: AUDIO_RATE } } : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  let failed: Error | null = null;
  if (ac && audio) {
    // Ses önce, tek seferde kodlanır (birkaç saniye); hata olursa video sessiz devam etmez, baştan sessiz denenir.
    let audioFailed = false;
    const aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: () => (audioFailed = true) });
    aenc.configure({ codec: ac.codec, sampleRate: AUDIO_RATE, numberOfChannels: 1, bitrate: 128_000 });
    const block = 4800;
    for (let i = 0; i < audio.length && !audioFailed; i += block) {
      const part = audio.slice(i, Math.min(audio.length, i + block));
      const ad = new AudioData({ format: 'f32', sampleRate: AUDIO_RATE, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((i / AUDIO_RATE) * 1_000_000), data: part });
      aenc.encode(ad);
      ad.close();
    }
    await aenc.flush().catch(() => (audioFailed = true));
    aenc.close();
    if (audioFailed) return encodeOffline(canvas, frame, total, fps, null, onAudio);
  }
  onAudio(!!ac, ac?.mux);
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => (failed = e instanceof Error ? e : new Error(String(e))),
  });
  encoder.configure({ codec, width, height, bitrate: 5_000_000, framerate: fps, avc: { format: 'avc' } });
  const count = Math.max(1, Math.round(total * fps));
  const step = 1_000_000 / fps;
  for (let i = 0; i < count; i++) {
    if (failed) break;
    await frame(Math.min(total - 0.001, i / fps));
    const vf = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
    encoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
    vf.close();
    // Kodlayıcı kuyruğu dolmasın; ara ara tarayıcıya nefes aldırılır (sekme donmasın).
    while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    if (i % 10 === 9) await new Promise((r) => setTimeout(r, 0));
  }
  if (failed) {
    try {
      encoder.close();
    } catch {
      /* kapalı */
    }
    return null;
  }
  await encoder.flush();
  encoder.close();
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

/** Eski yol: tuval akışını gerçek zamanlı MediaRecorder ile kaydeder. */
async function recordRealtime(
  canvas: HTMLCanvasElement,
  frame: (t: number) => void,
  total: number,
  fps: number,
  type: string,
  audio: Float32Array | null = null,
  onAudio: (included: boolean) => void = () => {},
): Promise<Blob> {
  const stream = (canvas as HTMLCanvasElement & { captureStream(fps: number): MediaStream }).captureStream(fps);
  // Ses: kayıtla aynı anda çalınan ses izi akışa eklenir.
  let actx: AudioContext | null = null;
  let src: AudioBufferSourceNode | null = null;
  if (audio && typeof AudioContext !== 'undefined') {
    try {
      actx = new AudioContext({ sampleRate: AUDIO_RATE });
      const buf = actx.createBuffer(1, audio.length, AUDIO_RATE);
      buf.copyToChannel(audio as Float32Array<ArrayBuffer>, 0);
      src = actx.createBufferSource();
      src.buffer = buf;
      const dest = actx.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    } catch {
      actx = null;
      src = null;
    }
  }
  onAudio(!!src);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
  frame(0);
  await actx?.resume().catch(() => {});
  rec.start(500);
  src?.start();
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
  await actx?.close().catch(() => {});
  return new Blob(chunks, { type: 'video/mp4' });
}
