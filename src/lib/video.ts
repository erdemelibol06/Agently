/**
 * Konuya göre video: uygulama 9:16 kısa video için sahne sahne senaryo ve İngilizce video istemleri yazar.
 * Video, kullanıcının seçtiği video aracında üretilir; çıkan video güne eklenince metin ve hashtagler hazırlanır.
 * (Expo Go'da video kodlama yapılamadığı ve ücretsiz video üretim servisi bulunmadığı için.)
 * React'ten bağımsız, test edilebilir.
 */

import { findBannedPhrases } from './ai/prompts';
import { clip } from './templates/cards';

export interface VideoShot {
  /** Video aracına yapıştırılacak İngilizce istem. */
  prompt: string;
  /** Videonun üzerine yazılacak kısa Türkçe metin. */
  text: string;
}

export interface VideoScript {
  /** İlk 2 saniyede ekranda görünecek dikkat çekici cümle. */
  hook: string;
  shots: VideoShot[];
  /** Son karede çağrı. */
  cta: string;
}

const SHOT_SUFFIX =
  'Vertical 9:16 video clip, about 5 seconds, smooth cinematic camera movement (slow dolly-in or gentle pan), photorealistic, natural light, people seen from behind or with faces out of focus, no text, no logos, no watermarks.';

export interface VideoSource {
  name: string;
  headline: string;
  description?: string;
  facts?: string[];
  /** Günün elle yazılmış İngilizce sahneleri (varsa sahne istemleri bunlardan yapılır). */
  scenes?: string[];
  points?: string[];
  solemn?: boolean;
}

export function buildVideoScriptRequest(src: VideoSource) {
  return {
    system: [
      'Bir sigorta acentesinin Instagram Reels videosu için kısa senaryo yazıyorsun.',
      'Yalnızca JSON döndür: {"kanca": string, "sahneler": [{"istem": string, "yazi": string}], "cagri": string}.',
      '- kanca: ilk 2 saniyede ekranda görünecek, merak uyandıran Türkçe cümle (en fazla 60 karakter).',
      '- sahneler: 3 ya da 4 sahne. "istem": video üretim aracına verilecek İngilizce sahne tarifi (gerçek hayattan bir an, kişiler arkadan ya da yüzleri seçilmeden; yazı, logo, ülke ya da şehir adı yok). "yazi": o sahnede ekranda görünecek kısa Türkçe metin (en fazla 50 karakter).',
      '- cagri: son karede kısa iletişim çağrısı (en fazla 50 karakter).',
      src.facts?.length ? '- Türkçe metinlerde YALNIZCA verilen bilgileri kullan; rakam, oran, süre ya da yeni şart ekleme.' : '- Türkçe metinlerde rakam, oran ve tutar yazma.',
      '- "en ucuz", "garanti", "kesin ödeme", "%100", "her şeyi karşılar" gibi ifadeler ASLA kullanma. Emoji ve hashtag yazma.',
      src.solemn ? '- Anma günü: saygılı ve sakin; satış dili yok.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [
      `Konu: ${src.name}`,
      `Başlık: ${src.headline}`,
      src.description && !src.facts?.length ? `Açıklama: ${src.description}` : '',
      ...(src.facts ?? []).map((f) => `- ${f}`),
      src.scenes?.length ? `Örnek sahneler (İngilizce, ilham için): ${src.scenes.slice(0, 4).join(' | ')}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 700,
    json: true,
  };
}

const clean = (s: unknown, max: number) => clip(String(s ?? ''), max);
const isOk = (s: string) => s.length > 0 && findBannedPhrases(s).length === 0;

/** İstemin sonuna video biçimi ve güvenlik kuralları eklenir. */
export function shotPrompt(scene: string): string {
  return `${scene.replace(/\.\s*$/, '')}. ${SHOT_SUFFIX}`;
}

export function parseVideoScript(text: string): VideoScript | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const hook = clean(j.kanca ?? j.hook, 60);
    const cta = clean(j.cagri ?? j.cta, 50);
    const raw: any[] = Array.isArray(j.sahneler) ? j.sahneler : Array.isArray(j.shots) ? j.shots : [];
    const shots = raw
      .map((s) => ({ scene: clean(s?.istem ?? s?.prompt, 400), text: clean(s?.yazi ?? s?.text, 50) }))
      .filter((s) => s.scene && isOk(s.text) && !/\b(turkey|turkish|istanbul|ankara|logo|text)\b/i.test(s.scene))
      .slice(0, 4)
      .map((s) => ({ prompt: shotPrompt(s.scene), text: s.text }));
    if (!isOk(hook) || !isOk(cta) || shots.length < 3) return null;
    return { hook, shots, cta };
  } catch {
    return null;
  }
}

const GENERIC_SCENES = [
  'a family seen from behind walking toward their modern home at golden hour, a car parked in the driveway',
  'an insurance advisor seen from behind explaining a policy document to a couple at a bright office desk',
  'a calm city street at dusk with soft traffic light trails and warm shop windows',
];

/** Metin hizmeti yoksa: günün sahneleri ve kart maddeleriyle basit bir senaryo. */
export function fallbackVideoScript(src: VideoSource, agencyName?: string): VideoScript {
  const scenes = [...(src.scenes ?? []), ...GENERIC_SCENES].slice(0, 3);
  // Açılış yazısı sahnelerde tekrar etmesin; bilgi azsa genel ama doğru cümleler.
  const texts = [...new Set([...(src.points ?? []), src.name, 'Detayları birlikte inceleyelim', 'Sorularınızı yanıtlayalım'])].filter(
    (x) => x && x.trim() !== src.headline.trim(),
  );
  return {
    hook: clip(src.headline, 60),
    shots: scenes.map((s, i) => ({ prompt: shotPrompt(s), text: clip(texts[i], 50) })),
    cta: agencyName ? clip(`${agencyName} · bize ulaşın`, 50) : 'Sorularınız için bize ulaşın',
  };
}

/** Tüm senaryo, tek seferde kopyalamak için. */
export function scriptAsText(s: VideoScript): string {
  return [
    `Açılış yazısı: ${s.hook}`,
    ...s.shots.map((sh, i) => `\nSahne ${i + 1}\nİstem: ${sh.prompt}\nEkran yazısı: ${sh.text}`),
    `\nKapanış yazısı: ${s.cta}`,
  ].join('\n');
}
