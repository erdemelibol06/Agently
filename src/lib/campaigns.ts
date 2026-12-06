/**
 * Dönemsel kampanya içerikleri (saf mantık): kış öncesi kasko, yaz tatili seyahat sağlık gibi
 * yılın belirli dönemlerine bağlı ürün içerikleri. İçerik ürün bilgi tabanındaki bilgilerle yazılır
 * (kaynak kontrolü aynen geçerli); kampanya yalnızca başlığı ve metnin bağlandığı dönemi belirler.
 */
import type { IsoDate, Occurrence } from './calendar/engine';
import type { ProductTopic } from './products';

export interface Campaign {
  id: string;
  title: string;
  product: string;
  topic: ProductTopic;
  month: number;
  day: number;
  /** Metin yazarken yapay zekâya verilen dönem bilgisi. */
  context: string;
}

export const CAMPAIGNS_OFF_KEY = 'campaigns_off';

const pad = (n: number) => String(n).padStart(2, '0');

export function campaignDate(c: Pick<Campaign, 'month' | 'day'>, year: number): IsoDate {
  return `${year}-${pad(c.month)}-${pad(c.day)}`;
}

/** [from, to] aralığına düşen kampanya tarihleri (yıl sınırını geçen aralıklar dâhil). */
export function campaignsInRange(list: Campaign[], from: IsoDate, to: IsoDate, off: string[] = []): { campaign: Campaign; date: IsoDate }[] {
  const out: { campaign: Campaign; date: IsoDate }[] = [];
  const y0 = Number(from.slice(0, 4));
  const y1 = Number(to.slice(0, 4));
  for (let y = y0; y <= y1; y++) {
    for (const c of list) {
      if (off.includes(c.id)) continue;
      const d = campaignDate(c, y);
      if (d >= from && d <= to) out.push({ campaign: c, date: d });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Bu gün ve ürün konusu bir kampanyaya mı denk geliyor? */
export function campaignAt(list: Campaign[], productId: string, topic: ProductTopic, date: IsoDate): Campaign | null {
  return list.find((c) => c.product === productId && c.topic === topic && date.slice(5) === `${pad(c.month)}-${pad(c.day)}`) ?? null;
}

/** Ürün içeriğini kampanyaya göre adlandırır: başlık kampanyadan, bilgiler üründen gelir. */
export function applyCampaign(o: Occurrence, c: Campaign, productShort: string): Occurrence {
  return { ...o, name: `${c.title} · ${productShort}`, headline: c.title, campaign: { id: c.id, title: c.title, context: c.context } };
}

/** Bir sonraki kampanya tarihi (ayarlar ekranında "sıradaki" bilgisi). */
export function nextCampaignDate(c: Campaign, today: IsoDate): IsoDate {
  const y = Number(today.slice(0, 4));
  const d = campaignDate(c, y);
  return d >= today ? d : campaignDate(c, y + 1);
}
