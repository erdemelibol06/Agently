/**
 * 3D videonun seslendirmesi (saf hesaplar; testli). Metin tek istekte seslendirilir (bölümler arasında uzun duraklama),
 * ses sessizliklerden bölümlere ayrılır ve her bölüm videoda kendi yerine (açılış kartı, teminat durakları, kapanış
 * cümlesi, iletişim kartı) konur. Duraklar, cümlesi bitene kadar ekranda kalır.
 */
import { END_HOLD, HOLD, holdStart, journeyDuration, MOVE, type Scene3d } from './scenes3d/catalog';

export type VoiceChoice = 'kadin' | 'erkek' | 'kapali';
export const VOICE_SETTING = 'video_voice';
export const VOICE_LABELS: Record<VoiceChoice, string> = { kadin: 'Kadın sesi', erkek: 'Erkek sesi', kapali: 'Sessiz' };
/** Gemini hazır sesleri: Kore (kadın, kararlı), Charon (erkek, bilgilendirici). */
export const VOICE_NAMES: Record<Exclude<VoiceChoice, 'kapali'>, string> = { kadin: 'Kore', erkek: 'Charon' };
export const VOICE_STYLE = 'warm, clear and trustworthy, like a friendly insurance advisor; natural Turkish, moderate pace';
/** Bölümler arasına konan duraklama etiketi (Gemini TTS satır içi etiketi). */
export const SEGMENT_BREAK = ' <long pause> ';

export function parseVoice(v: string | null | undefined): VoiceChoice {
  return v === 'erkek' || v === 'kapali' ? v : 'kadin';
}

const sentence = (s: string) => {
  const t = s.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
};

/** Okunacak bölümler: [açılış, 1..n teminat, kapanış cümlesi, iletişim]. */
export function narrationTexts(def: Pick<Scene3d, 'intro' | 'chapters' | 'outro'>, agency?: string | null): string[] {
  const a = (agency ?? '').trim();
  return [
    def.intro,
    ...def.chapters.map((c) => `${sentence(c.title)} ${c.text.trim()}`),
    sentence(def.outro),
    a ? `Detaylı bilgi için ${a} ile iletişime geçebilirsiniz.` : 'Detaylı bilgi için bize ulaşabilirsiniz.',
  ];
}

export interface Segment {
  start: number;
  end: number;
}

/**
 * Sesi count bölüme ayırır. Önce en uzun count - 1 sessizlik denenir; bölüm süreleri metin uzunluklarıyla çok
 * çelişirse her beklenen sınıra en yakın sessizlik (yoksa orantılı nokta) seçilir.
 */
export function splitSegments(samples: Float32Array, rate: number, weights: number[]): Segment[] {
  const count = weights.length;
  const win = Math.max(1, Math.round(rate * 0.01));
  const frames = Math.floor(samples.length / win);
  const rms = new Float32Array(frames);
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * win; i < (f + 1) * win; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / win);
    peak = Math.max(peak, rms[f]);
  }
  const thr = Math.max(0.002, peak * 0.04);
  let first = 0;
  while (first < frames && rms[first] < thr) first++;
  let last = frames - 1;
  while (last > first && rms[last] < thr) last--;
  const toSec = (f: number) => (f * win) / rate;
  const speechStart = toSec(first);
  const speechEnd = toSec(last + 1);
  if (count === 1 || frames === 0) return [{ start: speechStart, end: speechEnd }];

  // Konuşma içindeki sessizlikler (en az 0,2 sn).
  const gaps: { a: number; b: number; len: number }[] = [];
  for (let f = first; f <= last; ) {
    if (rms[f] >= thr) {
      f++;
      continue;
    }
    let g = f;
    while (g <= last && rms[g] < thr) g++;
    const len = toSec(g) - toSec(f);
    if (len >= 0.2) gaps.push({ a: toSec(f), b: toSec(g), len });
    f = g;
  }
  const span = speechEnd - speechStart;
  const total = weights.reduce((x, y) => x + y, 0) || 1;
  const expected: number[] = [];
  let acc = 0;
  for (let k = 0; k < count - 1; k++) {
    acc += weights[k];
    expected.push(speechStart + (acc / total) * span);
  }
  const build = (cuts: { a: number; b: number }[]): Segment[] => {
    const out: Segment[] = [];
    let s = speechStart;
    for (const c of cuts) {
      out.push({ start: Math.max(0, s - 0.05), end: c.a + 0.05 });
      s = c.b;
    }
    out.push({ start: Math.max(0, s - 0.05), end: speechEnd });
    return out;
  };
  const plausible = (segs: Segment[]) =>
    segs.every((g, k) => {
      const want = (weights[k] / total) * span;
      const got = g.end - g.start;
      return got > want / 3 && got < want * 3;
    });
  if (gaps.length >= count - 1) {
    const longest = [...gaps].sort((x, y) => y.len - x.len).slice(0, count - 1).sort((x, y) => x.a - y.a);
    const segs = build(longest);
    if (plausible(segs)) return segs;
  }
  // Yedek: beklenen her sınıra en yakın sessizlik (sırayı bozmadan); yoksa orantılı nokta.
  const cuts: { a: number; b: number }[] = [];
  let after = speechStart;
  for (const e of expected) {
    const near = gaps.filter((g) => g.a > after && Math.abs((g.a + g.b) / 2 - e) < span * 0.12).sort((x, y) => Math.abs((x.a + x.b) / 2 - e) - Math.abs((y.a + y.b) / 2 - e))[0];
    const c = near ?? { a: Math.max(after + 0.05, e), b: Math.max(after + 0.05, e) };
    cuts.push(c);
    after = c.b;
  }
  return build(cuts);
}

export interface VoicedPlan {
  /** Açılış kartı süresi. */
  intro: number;
  /** Durak beklemeleri (n) + kapanış beklemesi. */
  holds: number[];
  /** Kapanış (iletişim) kartı süresi. */
  outro: number;
  /** Her bölümün videodaki başlangıç saniyesi. */
  place: number[];
  total: number;
}

/**
 * Bölüm süreleri (durs: açılış, n teminat, kapanış cümlesi, iletişim) ile video zaman planı. base: sessiz videodaki
 * açılış / kapanış kartı süreleri.
 */
export function planVoiced(durs: number[], n: number, base: { intro: number; outro: number }): VoicedPlan {
  const lead = 0.25;
  const tail = 0.45;
  const intro = Math.max(base.intro, lead + durs[0] - MOVE * 0.6);
  const holds = [...durs.slice(1, n + 1).map((d) => Math.max(HOLD, d + tail)), Math.max(END_HOLD, durs[n + 1] + tail)];
  const live = journeyDuration(n, holds);
  const outro = Math.max(base.outro, 0.3 + durs[n + 2] + 0.9);
  const place = [lead];
  for (let i = 1; i <= n + 1; i++) place.push(intro + holdStart(i, holds) + 0.15);
  place.push(intro + live + 0.3);
  return { intro, holds, outro, place, total: intro + live + outro };
}

/** Bölümleri planlanan yerlerine koyup videonun tam uzunluğunda tek ses izi üretir (kısa giriş/çıkış yumuşatmalı). */
export function placeSegments(samples: Float32Array, rate: number, segs: Segment[], place: number[], total: number): Float32Array {
  const out = new Float32Array(Math.ceil(total * rate));
  const ramp = Math.round(rate * 0.02);
  segs.forEach((g, k) => {
    const a = Math.max(0, Math.floor(g.start * rate));
    const b = Math.min(samples.length, Math.ceil(g.end * rate));
    const at = Math.floor(place[k] * rate);
    for (let i = a; i < b && at + i - a < out.length; i++) {
      const edge = Math.min(1, (i - a) / ramp, (b - 1 - i) / ramp);
      out[at + i - a] += samples[i] * Math.max(0, edge);
    }
  });
  return out;
}

/** Base64 ses: WAV (16 bit PCM) ya da başlıksız 16 bit PCM (rate varsayılan 24 kHz) → mono örnekler. */
export function decodePcm(bytes: Uint8Array, fallbackRate = 24000): { samples: Float32Array; rate: number } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  let rate = fallbackRate;
  let channels = 1;
  let bits = 16;
  let start = 0;
  let length = bytes.length;
  if (bytes.length > 12 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    let o = 12;
    while (o + 8 <= bytes.length) {
      const id = tag(o);
      const size = dv.getUint32(o + 4, true);
      if (id === 'fmt ') {
        channels = dv.getUint16(o + 10, true);
        rate = dv.getUint32(o + 12, true);
        bits = dv.getUint16(o + 22, true);
      } else if (id === 'data') {
        start = o + 8;
        // Akışta yazılan WAV'larda boyut 0 / en büyük değer olabilir: dosya sonuna kadar okunur.
        length = size > 0 && start + size <= bytes.length ? size : bytes.length - start;
        break;
      }
      o += 8 + size + (size % 2);
    }
  }
  if (bits !== 16) throw new Error('Ses biçimi desteklenmiyor');
  const frames = Math.floor(length / 2 / channels);
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += dv.getInt16(start + (i * channels + c) * 2, true);
    samples[i] = sum / channels / 32768;
  }
  return { samples, rate };
}
