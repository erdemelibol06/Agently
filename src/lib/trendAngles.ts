/**
 * Popüler kültür gündeminden (oyun, film, dizi, konser, viral) sigortaya bağlanan 3 paylaşım fikri (saf, testli).
 * Her fikir farklı tonda (esprili, bilgilendirici, ciddi); kullanıcı birini seçer, gönderi ya da Reels o fikirle hazırlanır.
 */

import type { TextRequest } from './ai/adapters';
import { findBannedPhrases } from './ai/prompts';
import { POP_RULE, type Trend, type TrendTone } from './trends';

export type AngleTone = 'esprili' | 'bilgilendirici' | 'ciddi';

export const ANGLE_TONE_LABELS: Record<AngleTone, string> = { esprili: 'Esprili', bilgilendirici: 'Bilgilendirici', ciddi: 'Ciddi' };

export interface TrendAngle {
  tone: AngleTone;
  /** Görsel başlığı (kısa). */
  title: string;
  /** Fikrin 1-2 cümlelik açıklaması (metin yazarına gider). */
  idea: string;
  /** İlk cümle / video açılışı önerisi. */
  hook: string;
  /** İlgili sigorta konusu (kasko, konut, seyahat…), varsa. */
  product: string;
}

export function buildAngleRequest(t: Pick<Trend, 'title' | 'newsTitle'>): TextRequest {
  return {
    system: [
      'Bir sigorta acentesinin sosyal medya yöneticisisin. Türkiye gündemindeki bir popüler kültür konusunu (oyun, film, dizi, konser, viral içerik) sigortayla bağlayan paylaşım fikirleri üretiyorsun; birçok marka bunu kendi sektörüne göre yapıyor.',
      'Yalnızca JSON döndür: {"fikirler": [{"ton": "esprili" | "bilgilendirici" | "ciddi", "baslik": string, "fikir": string, "kanca": string, "urun": string}]}.',
      '- Tam 3 fikir; her biri farklı tonda (bir esprili, bir bilgilendirici, bir ciddi).',
      '- baslik: görsel başlığı, en fazla 40 karakter. fikir: 1-2 cümle, bağlantının ne olduğu. kanca: ilk cümle, en fazla 90 karakter, selamlama yok. urun: ilgili sigorta konusu (ör. kasko, konut sigortası, seyahat sağlık sigortası, ferdi kaza) ya da boş.',
      '- Köprü doğal ve akıllıca olsun (ör. oyunda kayıt noktası var, gerçek hayatta yok; uzun dizi maratonunda evin elektrik tesisatı; konser yolculuğunda araç). Zorlama satış yok.',
      `- ${POP_RULE}`,
      '- "en ucuz", "garanti", "kesin ödeme", "%100", "bedava", "risksiz" ASLA. Uydurma istatistik, örnek müşteri hikâyesi, fiyat, kampanya yok. Teminat hakkında kesin hüküm verme.',
      '- Ölüm, afet, şiddet, siyaset ve şehitlerle ilgili espri yapma; konu bunlara değiyorsa esprili fikir yerine saygılı bir fikir yaz.',
    ].join('\n'),
    user: [`Gündem konusu: ${t.title}`, t.newsTitle ? `Haber: ${t.newsTitle}` : ''].filter(Boolean).join('\n'),
    maxTokens: 700,
    json: true,
  };
}

const TONES: AngleTone[] = ['esprili', 'bilgilendirici', 'ciddi'];
const cut = (s: unknown, max: number) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}` : t;
};
const okText = (s: string) => findBannedPhrases(s).length === 0;

export function parseAngles(text: string): TrendAngle[] {
  const m = text.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const j = JSON.parse(m[0]);
    const list: any[] = Array.isArray(j?.fikirler) ? j.fikirler : Array.isArray(j?.ideas) ? j.ideas : [];
    return list
      .map((x) => {
        const tone = String(x?.ton ?? x?.tone ?? '').toLocaleLowerCase('tr-TR') as AngleTone;
        return {
          tone: TONES.includes(tone) ? tone : 'bilgilendirici',
          title: cut(x?.baslik ?? x?.title, 40),
          idea: cut(x?.fikir ?? x?.idea, 300),
          hook: cut(x?.kanca ?? x?.hook, 90),
          product: cut(x?.urun ?? x?.product, 40),
        };
      })
      .filter((a) => a.title && a.idea && okText(`${a.title} ${a.idea} ${a.hook} ${a.product}`))
      .slice(0, 3);
  } catch {
    return [];
  }
}

/** Yapay zekâ yoksa: her popüler kültür konusuna uyan 3 genel fikir. */
export function fallbackAngles(t: Pick<Trend, 'title'>): TrendAngle[] {
  const k = t.title.trim();
  return [
    {
      tone: 'esprili',
      title: 'Gerçek hayatta kayıt noktası yok',
      idea: `${k} herkesin gündeminde. Oyunlarda ve hikâyelerde baştan başlamak mümkün; gerçek hayatta ise önceden hazırlıklı olmak gerekir. Esprili bir köprüyle sigortanın bu "hazırlık" rolüne değin.`,
      hook: `${k} konuşulurken küçük bir hatırlatma: gerçek hayatta yeniden başla tuşu yok.`,
      product: 'kasko',
    },
    {
      tone: 'bilgilendirici',
      title: 'Evdeki değerli eşyalar',
      idea: `${k} için ekran başına geçenler çok. Evdeki televizyon, konsol, bilgisayar gibi eşyalar için konut sigortası poliçesinin gözden geçirilmesini öner; kapsam için poliçeye ve acenteye yönlendir.`,
      hook: `${k} keyfi sürerken evdeki elektronik eşyalarınızı düşündünüz mü?`,
      product: 'konut sigortası',
    },
    {
      tone: 'ciddi',
      title: 'Yola çıkmadan önce',
      idea: `${k} için etkinliğe, sinemaya ya da arkadaşlara gidecekler var. Yola çıkmadan aracın ve trafik sigortası/kasko bitiş tarihinin kontrolünü sakin bir dille hatırlat.`,
      hook: 'Etkinliğe giderken aracınızın poliçe tarihini bir kez kontrol edin.',
      product: 'trafik sigortası',
    },
  ].map((a) => ({ ...a, tone: a.tone as AngleTone, hook: cut(a.hook, 90) }));
}

/** Seçilen fikrin içerik notuna eklenecek açıklaması (metin ve senaryo bu fikre göre yazılır). */
export function angleNote(a: TrendAngle): string {
  return [
    `Paylaşım fikri (${ANGLE_TONE_LABELS[a.tone]}): ${a.idea}`,
    a.hook ? `İlk cümle olarak şunu ya da benzerini kullan: "${a.hook}"` : '',
    a.product ? `İlgili sigorta konusu: ${a.product}.` : '',
    a.tone === 'esprili' ? 'Ton: hafif ve esprili ama kurumsal; alay ve argo yok.' : a.tone === 'ciddi' ? 'Ton: sakin ve ciddi.' : 'Ton: bilgilendirici ve samimi.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Fikrin tonuna karşılık gelen gündem tonu (görsel sahneleri için). */
export const angleTrendTone = (a: Pick<TrendAngle, 'tone'>): TrendTone => (a.tone === 'esprili' ? 'kutlama' : 'bilgi');
