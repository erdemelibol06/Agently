/**
 * Akıllı görsel sırası: görsel denetiminin geçmiş kararlarından her modelin her konu türünde
 * ne sıklıkla uygun görsel ürettiği hesaplanır; açıkken en başarılı model önce denenir.
 * Yeterli geçmişi olmayan modeller kullanıcının sırasındaki yerini korur (orta puan alır).
 */

/** Konu türü: sözlük terimleri, sigorta ürünleri ve özel günler ayrı değerlendirilir. */
export type TopicGroup = 'sozluk' | 'urun' | 'gun';

export function topicGroupOf(category: string | undefined): TopicGroup {
  if (category === 'sozluk') return 'sozluk';
  if (category === 'urun') return 'urun';
  return 'gun';
}

export const TOPIC_GROUP_LABELS: Record<TopicGroup, string> = { sozluk: 'Sözlük', urun: 'Ürünler', gun: 'Özel günler' };

export interface ImageStat {
  providerId: string;
  group: TopicGroup;
  accepted: number;
  rejected: number;
}

/** Bir modelin sıralamaya katılması için gereken en az denetim sayısı. */
export const MIN_SAMPLES = 3;

/** Geçme oranı (az örnekte aşırı uçlara kaçmasın diye yumuşatılmış). */
export function passRate(s: Pick<ImageStat, 'accepted' | 'rejected'>): number {
  return (s.accepted + 1) / (s.accepted + s.rejected + 2);
}

/**
 * Sağlayıcıları konu türündeki başarıya göre sıralar. Geçmişi az olanlar 0,5 sayılır;
 * yakın oranlar (0,1'lik dilim) ve eşitlikte kullanıcının sırası korunur.
 */
export function smartOrder(ids: string[], stats: ImageStat[], group: TopicGroup): string[] {
  const key = (id: string) => {
    const s = stats.find((x) => x.providerId === id && x.group === group);
    if (!s || s.accepted + s.rejected < MIN_SAMPLES) return 0.5;
    return Math.round(passRate(s) * 10) / 10;
  };
  return ids
    .map((id, i) => ({ id, i, k: key(id) }))
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .map((x) => x.id);
}
