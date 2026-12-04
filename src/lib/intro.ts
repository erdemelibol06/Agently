/**
 * Intro: videoların başına/sonuna eklenen kısa marka kartları (9:16, Reels/hikâye).
 * Yapay zekâ yalnızca soyut arka planı üretir; logo, acente adı ve iletişim bilgisi
 * şablonla basılır (yapay zekâ görselindeki bozuk yazı sorununu önlemek için).
 */

export type IntroLayout = 'merkez' | 'alt' | 'serit';
export type IntroPosition = 'basa' | 'sona' | 'ikisi';

export const INTRO_LAYOUTS: { id: IntroLayout; label: string }[] = [
  { id: 'merkez', label: 'Ortada logo' },
  { id: 'alt', label: 'Altta imza' },
  { id: 'serit', label: 'Renkli şerit' },
];

export const INTRO_POSITIONS: { id: IntroPosition; label: string }[] = [
  { id: 'basa', label: 'Başa' },
  { id: 'sona', label: 'Sona' },
  { id: 'ikisi', label: 'Başa ve sona' },
];

/** Bir üretimde kaç intro hazırlanır (planda "üçer beşer"). */
export const INTRO_BATCH = 3;
/** Fotoğraf intro Reels'te kaç saniye gösterilir (önizlemede de bu kullanılır). */
export const INTRO_SECONDS = 3;

const SCENES = [
  { prompt: 'Abstract flowing silk waves in deep navy blue with soft golden light streaks', stock: 'abstract blue waves background' },
  { prompt: 'Soft blurred bokeh lights over a calm dark blue gradient, elegant and premium', stock: 'blue bokeh background' },
  { prompt: 'Minimal geometric shapes with gentle shadows on a light grey and blue background', stock: 'minimal geometric background' },
  { prompt: 'Smooth glossy abstract 3D ribbons in corporate blue and white, studio lighting', stock: 'abstract 3d ribbon background' },
  { prompt: 'Calm sunrise light over soft clouds, warm and hopeful atmosphere, wide empty sky', stock: 'sunrise clouds sky' },
  { prompt: 'Subtle paper texture with soft diagonal light and a clean modern feel', stock: 'clean texture background light' },
];

const RULES =
  'Background only: no text, no letters, no numbers, no logos, no people, no faces, no buildings, no flags, no religious symbols. Large calm empty area in the center. Vertical 9:16 composition.';

export interface IntroBrief {
  prompt: string;
  stockQuery: string;
  layout: IntroLayout;
}

/** `index`. intronun arka plan tarifi ve yerleşimi. Ardışık üretimler farklı sahne ve yerleşim alır. */
export function introBrief(index: number): IntroBrief {
  const n = ((index % SCENES.length) + SCENES.length) % SCENES.length;
  const scene = SCENES[n];
  return {
    prompt: `${scene.prompt}. ${RULES}`,
    stockQuery: scene.stock,
    layout: INTRO_LAYOUTS[((index % INTRO_LAYOUTS.length) + INTRO_LAYOUTS.length) % INTRO_LAYOUTS.length].id,
  };
}

export const INTRO_AVOID = ['text', 'logo', 'people', 'person', 'woman', 'man', 'face', 'mosque', 'church', 'flag', 'istanbul', 'city'];

export type SequencePart = 'intro' | 'video';

export function introSequence(position: IntroPosition): SequencePart[] {
  if (position === 'basa') return ['intro', 'video'];
  if (position === 'sona') return ['video', 'intro'];
  return ['intro', 'video', 'intro'];
}

export interface IntroPrefs {
  position: IntroPosition;
  slogan: string;
}

export const DEFAULT_INTRO_PREFS: IntroPrefs = { position: 'basa', slogan: 'Güvenceniz yanınızda' };

export function parseIntroPrefs(raw: string | null | undefined): IntroPrefs {
  if (!raw) return { ...DEFAULT_INTRO_PREFS };
  try {
    const v = JSON.parse(raw) as Partial<IntroPrefs>;
    return {
      position: v.position === 'sona' || v.position === 'ikisi' || v.position === 'basa' ? v.position : DEFAULT_INTRO_PREFS.position,
      slogan: typeof v.slogan === 'string' ? v.slogan.slice(0, 60) : DEFAULT_INTRO_PREFS.slogan,
    };
  } catch {
    return { ...DEFAULT_INTRO_PREFS };
  }
}

/** Ana intro silinirse yeni ana: en yeni intro. */
export function nextMainId(items: { id: number; isMain: boolean }[], removedId: number): number | null {
  const rest = items.filter((i) => i.id !== removedId);
  if (rest.length === 0) return null;
  const main = rest.find((i) => i.isMain);
  return main ? main.id : Math.max(...rest.map((i) => i.id));
}
