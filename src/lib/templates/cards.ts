/**
 * Bilgi kartı şablonları (soru-cevap, kontrol listesi, ikonlu kart, karusel) için içerik.
 * Yapay zekâdan kısa soru, cevap ve 3 madde istenir; ürünlerde yalnızca bilgi tabanındaki bilgiler kullanılır.
 * React'ten bağımsız, test edilebilir.
 */

import { findBannedPhrases } from '../ai/prompts';
import type { CardExtras, CardIcon } from './templates';

export const MAX_POINTS = 3;
const MAX_POINT = 70;
const MAX_ANSWER = 150;
const MAX_QUESTION = 70;

/** Kelime sınırında kısaltır. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '')}…`;
}

export function parseExtras(json: string | null | undefined): CardExtras | null {
  if (!json) return null;
  try {
    const j = JSON.parse(json);
    if (typeof j?.question !== 'string') return null;
    return { question: j.question, answer: typeof j.answer === 'string' ? j.answer : '', points: Array.isArray(j.points) ? j.points.filter((p: unknown) => typeof p === 'string') : [] };
  } catch {
    return null;
  }
}

export interface CardSource {
  name: string;
  headline: string;
  description?: string;
  /** Ürün bilgileri: verilirse kart yalnızca bunlarla yazılır. */
  facts?: string[];
  solemn?: boolean;
}

export function buildCardRequest(src: CardSource) {
  const grounded = !!src.facts?.length;
  return {
    system: [
      'Bir sigorta acentesinin Instagram bilgi kartı için kısa Türkçe metinler yazıyorsun.',
      'Yalnızca JSON döndür: {"soru": string, "cevap": string, "maddeler": [string, string, string]}.',
      `- soru: en fazla ${MAX_QUESTION} karakter, soru işaretiyle biter.`,
      `- cevap: soruya en fazla ${MAX_ANSWER} karakterlik net cevap.`,
      `- maddeler: tam 3 madde, her biri en fazla ${MAX_POINT} karakter; kısa, eyleme dönük ifadeler (ör. "Kaza yerini fotoğraflayın").`,
      grounded ? '- YALNIZCA verilen bilgileri kullan; rakam, oran, süre, limit ya da yeni şart EKLEME.' : '- Konuyla ilgili genel ve doğru bilgiler yaz; rakam, oran, süre ve tutar yazma.',
      '- "en ucuz", "garanti", "kesin ödeme", "%100", "her şeyi karşılar" gibi ifadeler ASLA kullanma. Emoji ve hashtag yazma.',
      src.solemn ? '- Anma günü: saygılı ve sakin bir dil kullan; satış dili kullanma.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [`Konu: ${src.name}`, `Başlık: ${src.headline}`, src.description && !grounded ? `Açıklama: ${src.description}` : '', ...(src.facts ?? []).map((f) => `- ${f}`)].filter(Boolean).join('\n'),
    maxTokens: 350,
    json: true,
  };
}

const ok = (s: string) => s.length > 0 && findBannedPhrases(s).length === 0;

export function parseCardResponse(text: string): CardExtras | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const question = clip(String(j.soru ?? j.question ?? ''), MAX_QUESTION);
    const answer = clip(String(j.cevap ?? j.answer ?? ''), MAX_ANSWER);
    const raw: unknown[] = Array.isArray(j.maddeler) ? j.maddeler : Array.isArray(j.points) ? j.points : [];
    const points = raw.map((p) => clip(String(p), MAX_POINT)).filter(ok).slice(0, MAX_POINTS);
    if (!ok(question) || !ok(answer) || points.length < 2) return null;
    return { question: /\?$/.test(question) ? question : `${question.replace(/[.…]$/, '')}?`, answer, points };
  } catch {
    return null;
  }
}

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Yapay zekâ yoksa: bilgilerden ya da açıklamadan cümleler kısaltılarak kullanılır. */
export function fallbackExtras(src: CardSource): CardExtras {
  const pool = src.facts?.length ? src.facts.flatMap(sentences) : sentences(src.description ?? '');
  const question = /\?$/.test(src.headline) ? src.headline : `${clip(src.headline, MAX_QUESTION - 25)}: neleri bilmelisiniz?`;
  return {
    question,
    answer: clip(pool[0] ?? src.name, MAX_ANSWER),
    points: (pool.length > 1 ? pool.slice(1) : pool).slice(0, MAX_POINTS).map((s) => clip(s, MAX_POINT)),
  };
}

/** Ürün grubu ya da gün kategorisinden ikon. */
export function iconFor(category: string, productGroup?: string, productId?: string): CardIcon {
  if (productId === 'seyahat') return 'plane';
  if (productId === 'tarim' || productId === 'evcil') return 'leaf';
  if (productGroup) return ({ arac: 'car', konut: 'home', isyeri: 'store', saglik: 'heart', hayat: 'shield', meslek: 'briefcase' } as Record<string, CardIcon>)[productGroup] ?? 'shield';
  if (category === 'sozluk') return 'book';
  if (category === 'sigorta') return 'shield';
  return 'star';
}
