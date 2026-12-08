/**
 * Kanca (ilk cümle) kalıpları ve puanlama (saf, testli).
 * Paylaşım metninin akışta görünen ilk cümlesi ve Reels videosunun açılış yazısı için 3 aday üretilir, Türkçe puanlanır,
 * kullanıcı birini seçer. Kalıplar kurallara uyarlanmıştır: uydurma istatistik, örnek müşteri hikâyesi ve kesin vaat yok.
 */

import type { TextRequest } from './adapters';
import { FEED_PREVIEW_CHARS, GREETINGS, OPENERS } from './humanize';
import { findBannedPhrases } from './prompts';

export type HookMode = 'post' | 'video';

/** Video açılış yazısı en fazla bu kadar karakter (ekranda 2 saniyede okunur). */
export const VIDEO_HOOK_CHARS = 60;
export const hookMax = (mode: HookMode) => (mode === 'video' ? VIDEO_HOOK_CHARS : FEED_PREVIEW_CHARS);

export interface HookFormula {
  id: string;
  name: string;
  /** Yapay zekâya verilen tarif. */
  how: string;
  /** Konu yerine "{k}" yazılan hazır kalıp (yapay zekâya ulaşılamazsa). */
  template: string;
}

export const HOOK_FORMULAS: HookFormula[] = [
  { id: 'soru', name: 'Doğrudan soru', how: 'Okura doğrudan, cevabını merak edeceği bir soru sor.', template: '{k} olursa ne yapacağınızı biliyor musunuz?' },
  { id: 'yanlis', name: 'Sık yapılan yanlış', how: 'Yaygın bir yanlış inancı söyle ve düzelteceğini ima et (rakam verme).', template: '{k} hakkında sık duyulan bir yanlış var.' },
  { id: 'bilmeniz', name: 'Bilmeniz gerekenler', how: '"… önce bilmeniz gereken N şey" biçimi (N en fazla 3, metinde gerçekten o kadar madde olmalı).', template: '{k} öncesi bilmeniz gereken 3 şey' },
  { id: 'hata', name: 'En sık hata', how: 'Konuda insanların sık yaptığı bir hatayı işaret et.', template: '{k} konusunda en sık yapılan hata' },
  { id: 'kontrol', name: 'Kontrol çağrısı', how: 'Okuru hemen bir şeyi kontrol etmeye çağır (poliçe, tarih, belge).', template: '{k} için poliçenizde şu maddeye bakın.' },
  { id: 'senaryo', name: 'Varsayımsal an', how: '"Sabah arabanıza geldiniz ve…" gibi okurun kendini koyacağı kısa bir an (gerçek müşteri hikâyesi değil, "siz" diliyle).', template: '{k} başınıza gelse ilk 10 dakikada ne yaparsınız?' },
  { id: 'fark', name: 'Fark / karşılaştırma', how: 'İki kavram arasındaki farkı merak ettir (ör. kasko ile trafik sigortası).', template: '{k}: çoğu kişinin karıştırdığı fark' },
  { id: 'uyari', name: 'Kısa uyarı', how: '"… yapmadan yola çıkmayın" gibi kısa ve sakin bir uyarı (korku dili yok).', template: '{k} gelmeden bunu bir kez kontrol edin.' },
  { id: 'nedir', name: 'Kısaca nedir', how: 'Kavramı 30 saniyede anlatacağını söyle.', template: '{k} nedir? 30 saniyede anlatıyoruz.' },
  { id: 'siz-de', name: 'Siz de mi?', how: 'Okurun tanıdığı bir davranışı yakala ("Siz de … ertelediyseniz").', template: 'Siz de {k} konusunu hep sonraya bırakıyorsanız' },
  { id: 'gundem', name: 'Gündemden köprü', how: 'Herkesin konuştuğu gündem konusundan sigortaya kısa ve esprili/akıllıca bir köprü kur.', template: 'Herkes {k} konuşuyor; biz de bir şey hatırlatalım.' },
  { id: 'benzetme', name: 'Benzetme', how: 'Gündem ya da günlük hayattan bir benzetme kur (ör. oyunda "kayıt noktası" var, gerçek hayatta sigorta).', template: '{k} gibi düşünün: gerçek hayatta yeniden başlama tuşu yok.' },
  { id: 'adim', name: 'Adım adım', how: '"3 adımda …" biçimi (metinde gerçekten o adımlar olmalı).', template: '3 adımda {k}' },
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GREETING_RE = new RegExp(`^\\s*(?:${GREETINGS.map(esc).join('|')})\\b`, 'iu');
const OPENER_RE = new RegExp(`^\\s*(?:${OPENERS.map(esc).join('|')})\\b`, 'iu');
const CURIOUS = /\?|\b(neden|niçin|nasıl|ne olur|ne yapar|hiç|biliyor mu|bilmeniz|fark|hata|yanlış|sanıyor|şu madde|gerçekten|aslında|kontrol edin|bakın)/iu;
/** "3 şey", "3 adım" gibi madde sayıları uydurma istatistik sayılmaz. */
const COUNT_WORD = /\b\d{1,2}\s+(adım|şey|soru|madde|ipucu|saniye|dakika|belge|nokta)/iu;
const STAT = /%|\byüzde\b|\b\d{2,}\b/iu;
const INSURANCE = /(sigorta|kasko|dask|poliçe|teminat|hasar|trafik|konut|sağlık|deprem|yangın|kaza)/iu;

export interface ScoredHook {
  text: string;
  formula: string;
  score: number;
  /** Türkçe açıklamalar (iyi ve kötü yanlar). */
  notes: string[];
  /** Yasaklı ifade içeriyorsa kullanılamaz. */
  blocked: boolean;
}

const lower = (s: string) => s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');

/** Konu kelimeleri (3 harften uzun) metinde geçiyor mu. */
function mentionsTopic(text: string, topic: string): boolean {
  const t = lower(text);
  return lower(topic)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 3)
    .some((w) => t.includes(w.slice(0, Math.max(4, w.length - 2))));
}

/** Kancayı 0–100 arası puanlar: uzunluk, merak, somutluk, selamlama/kalıp ifade yokluğu, yasaklı ifade yokluğu. */
export function scoreHook(text: string, mode: HookMode, topic = '', formula = ''): ScoredHook {
  const h = text.trim();
  const max = hookMax(mode);
  const notes: string[] = [];
  const banned = findBannedPhrases(h);
  if (banned.length > 0) return { text: h, formula, score: 0, notes: [`Kullanılmaması gereken ifade: ${banned.join(', ')}`], blocked: true };
  let score = 50;
  if (h.length > max) {
    score -= 20;
    notes.push(`${h.length} karakter; ${mode === 'video' ? 'ekranda okunmaz' : 'akışta yarım görünür'} (en fazla ${max})`);
  } else if (h.length < 15) {
    score -= 10;
    notes.push('Çok kısa; ne anlattığı anlaşılmayabilir');
  } else {
    score += 15;
    notes.push(mode === 'video' ? 'Ekranda rahat okunur' : 'Akışta tamamı görünür');
  }
  if (CURIOUS.test(h)) {
    score += 15;
    notes.push('Merak uyandırıyor');
  } else notes.push('Merak unsuru zayıf');
  if (topic && mentionsTopic(h, topic)) {
    score += 10;
    notes.push('Konuyu açıkça söylüyor');
  } else if (INSURANCE.test(h)) {
    score += 5;
    notes.push('Sigorta konusuna değiniyor');
  } else notes.push('Konusu belirsiz');
  if (COUNT_WORD.test(h)) {
    score += 5;
    notes.push('Somut (madde sayısı)');
  } else if (STAT.test(h)) {
    score -= 15;
    notes.push('Rakam/oran var; doğru ve kaynaklı değilse çıkarın');
  }
  if (GREETING_RE.test(h)) {
    score -= 30;
    notes.push('Selamlama ile başlıyor');
  }
  if (OPENER_RE.test(h)) {
    score -= 15;
    notes.push('Kalıp ifadeyle başlıyor');
  }
  if (/^[#@]/.test(h)) {
    score -= 15;
    notes.push('Hashtag ile başlıyor');
  }
  const letters = h.replace(/[^\p{L}]/gu, '');
  if (letters.length > 8 && letters === letters.toLocaleUpperCase('tr-TR')) {
    score -= 10;
    notes.push('Tamamı büyük harf; bağırıyor gibi');
  }
  if ((h.match(/!/g) ?? []).length > 1) {
    score -= 5;
    notes.push('Fazla ünlem');
  }
  return { text: h, formula, score: Math.max(0, Math.min(100, score)), notes, blocked: false };
}

export interface HookTopic {
  topic: string;
  detail?: string;
  /** Mevcut paylaşım metni (kanca buna uymalı). */
  body?: string;
  /** Anma/ciddi konu: espri, soru oyunu yok. */
  solemn?: boolean;
  /** Gündem konusu (varsa gündem köprüsü ve benzetme kalıpları da önerilir). */
  trend?: string;
}

export function buildHookRequest(src: HookTopic, mode: HookMode): TextRequest {
  const max = hookMax(mode);
  const list = HOOK_FORMULAS.filter((f) => src.trend || (f.id !== 'gundem' && f.id !== 'benzetme'));
  return {
    system: [
      `Bir sigorta acentesinin Instagram ${mode === 'video' ? 'Reels videosunun ilk 2 saniyede ekranda görünen açılış yazısını' : 'paylaşımının akışta görünen ilk cümlesini (kanca)'} yazıyorsun.`,
      'Yalnızca JSON döndür: {"kancalar": [{"kalip": string, "metin": string}]}. Tam 3 kanca yaz, her biri FARKLI bir kalıpla.',
      `- Her kanca en fazla ${max} karakter, Türkçe, tek cümle; selamlama, hashtag ve emoji yok.`,
      '- Uydurma istatistik, oran, örnek müşteri hikâyesi ya da kesin vaat yazma. "en ucuz", "garanti", "kesin ödeme", "%100" ASLA.',
      src.body ? '- Kanca, verilen metnin içeriğine uysun; metinde olmayan bilgi vaat etme.' : '',
      src.solemn ? '- Ciddi/anma konusu: saygılı ve sakin; espri ve satış dili yok.' : '',
      'Kalıplar (kalip alanına kimliğini yaz):',
      ...list.map((f) => `  ${f.id}: ${f.how}`),
    ]
      .filter(Boolean)
      .join('\n'),
    user: [
      `Konu: ${src.topic}`,
      src.trend ? `Gündem: ${src.trend}` : '',
      src.detail ? `Ayrıntı: ${src.detail}` : '',
      src.body ? `Metin:\n${src.body.slice(0, 900)}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    maxTokens: 400,
    json: true,
  };
}

export function parseHooks(text: string): { formula: string; text: string }[] {
  const m = text.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return [];
  try {
    const j = JSON.parse(m[0]);
    const list: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.kancalar) ? j.kancalar : Array.isArray(j?.hooks) ? j.hooks : [];
    return list
      .map((x: any) => (typeof x === 'string' ? { formula: '', text: x } : { formula: String(x?.kalip ?? x?.formula ?? ''), text: String(x?.metin ?? x?.text ?? '') }))
      .map((x) => ({ formula: x.formula.trim(), text: x.text.replace(/\s+/g, ' ').replace(/^["'«]+|["'»]+$/g, '').trim() }))
      .filter((x) => x.text.length > 0);
  } catch {
    return [];
  }
}

/** Yapay zekâ yoksa: konuya hazır kalıplardan 3 kanca (soru, kontrol, bilmeniz; gündemde köprü). */
export function fallbackHooks(src: HookTopic, mode: HookMode): { formula: string; text: string }[] {
  const ids = src.solemn ? ['nedir'] : src.trend ? ['gundem', 'soru', 'kontrol'] : ['soru', 'kontrol', 'bilmeniz', 'hata'];
  const k = (src.trend && src.solemn !== true ? src.trend : src.topic).trim();
  return ids.map((id) => {
    const f = HOOK_FORMULAS.find((x) => x.id === id)!;
    const text = f.template.replace('{k}', f.id === 'gundem' ? k : src.topic.trim());
    return { formula: id, text: text.length > hookMax(mode) ? text.slice(0, hookMax(mode)).replace(/\s+\S*$/, '') : text };
  });
}

/** Adayları puanlar; yasaklılar ve tekrarlar atılır, en iyi 3 (puan sırasıyla) döner. */
export function rankHooks(cands: { formula: string; text: string }[], mode: HookMode, topic = ''): ScoredHook[] {
  const seen = new Set<string>();
  const out: ScoredHook[] = [];
  for (const c of cands) {
    const key = lower(c.text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const s = scoreHook(c.text, mode, topic, c.formula);
    if (!s.blocked) out.push(s);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

export const formulaName = (id: string) => HOOK_FORMULAS.find((f) => f.id === id)?.name ?? '';

/**
 * Seçilen kancayı metnin ilk cümlesi yapar: ilk cümle çıkarılır, kanca ayrı satır olarak başa gelir.
 * İlk paragraf tek cümleyse tamamen kancayla değişir.
 */
export function applyHook(body: string, hook: string): string {
  const b = body.trim();
  const h = hook.trim();
  if (!h) return b;
  if (!b) return h;
  const nl = b.search(/\n/);
  const firstPara = nl >= 0 ? b.slice(0, nl) : b;
  const after = nl >= 0 ? b.slice(nl).replace(/^\n+/, '') : '';
  const m = firstPara.match(/^[^.!?]*[.!?]+(?:\s+|$)/);
  const restOfPara = m ? firstPara.slice(m[0].length).trim() : '';
  const rest = [restOfPara, after].filter(Boolean).join('\n\n').trim();
  return rest ? `${h}\n\n${rest}` : h;
}
