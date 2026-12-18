import { requireOptionalNativeModule } from 'expo';

/** Videodaki bir sahne: görsel, ekranda kalma süresi ve üzerine yazılacak metinler. */
export interface VideoSlide {
  /** file:// adresi */
  uri: string;
  /** Saniye */
  duration: number;
  /** Büyük ekran yazısı */
  text?: string;
  /** Küçük alt yazı (ör. acente adı) */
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
  /** Çıktı dosyası (file:// adresi) */
  output: string;
  width?: number;
  height?: number;
  fps?: number;
  /** Sahne geçişi (varsayılan yumuşak geçiş). */
  transition?: 'fade' | 'slide' | 'zoom' | 'none';
  /** Marka rengi (#RRGGBB): vurgu çizgisi ve ilerleme çubuğu. */
  accent?: string;
  /** Logo (file://), sağ üst köşe. */
  logo?: string;
  /** Üstte sahne ilerleme çubuğu. */
  progress?: boolean;
  /** Web: açılış / kapanış kartlarının logosu ve rengi. */
  cardLogo?: string;
  cardColor?: string;
  /** Web: videonun tam uzunluğunda mono ses izi (seslendirme). */
  audio?: { samples: Float32Array; rate: number };
  /** Web: ses videoya eklenebildi mi. */
  onAudio?: (included: boolean, codec?: 'aac' | 'opus') => void;
}

interface NativeAgentlyVideo {
  renderSlideshow(slides: VideoSlide[], options: SlideshowOptions): Promise<string>;
  concatVideos(uris: string[], output: string): Promise<string>;
}

/** Yerel modül yalnızca TestFlight/EAS derlemesinde vardır; Expo Go'da ve web'de null. */
const native = requireOptionalNativeModule<NativeAgentlyVideo>('AgentlyVideo');

export const isVideoRenderAvailable = (): boolean => native != null;
/** Parça videoları tek videoda birleştirme (yalnızca yerel modülde). */
export const isConcatAvailable = (): boolean => native != null;

export function renderSlideshow(slides: VideoSlide[], options: SlideshowOptions): Promise<string> {
  if (!native) return Promise.reject(new Error('Video oluşturma bu kurulumda yok (TestFlight sürümü gerekir).'));
  // Tanımsız alanlar gönderilmez (yerel tarafta varsayılanlar geçerli olur).
  const clean = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined && v !== null)) as SlideshowOptions;
  return native.renderSlideshow(slides, { width: 1080, height: 1920, fps: 30, ...clean });
}

export function concatVideos(uris: string[], output: string): Promise<string> {
  if (!native) return Promise.reject(new Error('Video birleştirme bu kurulumda yok (TestFlight sürümü gerekir).'));
  return native.concatVideos(uris, output);
}

/** Var olan videoya ses ekleme yalnızca web sürümünde. */
export function dubVideo(
  _source: string,
  _audio: { samples: Float32Array; rate: number },
  _output: string,
  _onAudio?: (included: boolean, codec?: 'aac' | 'opus') => void,
): Promise<number> {
  return Promise.reject(new Error('Ses ekleme web sürümünde yapılır.'));
}

export function videoDuration(_source: string): Promise<number> {
  return Promise.reject(new Error('Yalnızca web sürümünde.'));
}
