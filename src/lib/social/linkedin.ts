/** LinkedIn paylaşımı (saf mantık): API sürümü, metin biçimi ("little text"), gönderi bağlantısı. */

/** LinkedIn metninde ters bölüyle kaçırılması gereken karakterler. */
const RESERVED = /[\\|{}@[\]()<>*_~]/g;

const esc = (s: string) => s.replace(RESERVED, (c) => `\\${c}`);

/**
 * Paylaşım metnini LinkedIn'in "little text" biçimine çevirir: ayrılmış karakterler kaçırılır,
 * kelime başındaki #etiketler tıklanabilir hashtag olur. LinkedIn metin sınırı 3000 karakterdir.
 */
export function linkedinCommentary(caption: string): string {
  let out = '';
  const re = /#([\p{L}\p{N}_]+)|#/gu;
  let last = 0;
  for (const m of caption.matchAll(re)) {
    const i = m.index ?? 0;
    out += esc(caption.slice(last, i));
    const before = i === 0 ? ' ' : caption[i - 1];
    if (m[1] && /\s/.test(before)) out += `{hashtag|\\#|${esc(m[1])}}`;
    else out += `\\#${m[1] ? esc(m[1]) : ''}`;
    last = i + m[0].length;
  }
  out += esc(caption.slice(last));
  return out.length > 3000 ? out.slice(0, 3000) : out;
}

/** "YYYYMM" biçiminde, bugünden `monthsBack` ay önceki LinkedIn API sürümü (sürümler yaklaşık bir yıl geçerlidir). */
export function linkedinVersion(now: Date, monthsBack: number): string {
  const d = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function linkedinPostUrl(urn: string): string {
  return `https://www.linkedin.com/feed/update/${urn}/`;
}

/** LinkedIn hata yanıtından kullanıcıya gösterilecek açıklama. */
export function linkedinErrorText(status: number, body: unknown): string {
  const msg = body && typeof body === 'object' && 'message' in body ? String((body as { message: unknown }).message) : '';
  if (status === 401) return 'LinkedIn anahtarının süresi dolmuş ya da geçersiz. Sosyal medya hesapları > LinkedIn bölümünden yeni anahtarla bağlayın.';
  if (status === 403) return "LinkedIn paylaşım izni vermedi. Anahtarı oluştururken w_member_social iznini seçtiğinizden ve uygulamada Share on LinkedIn ürününün açık olduğundan emin olun.";
  if (status === 422 && /duplicate/i.test(msg)) return "Bu metin LinkedIn'de kısa süre önce paylaşılmış; LinkedIn aynı içeriğin tekrarına izin vermez.";
  if (status === 429) return 'LinkedIn günlük paylaşım sınırına ulaşıldı. Yarın yeniden deneyin.';
  return `LinkedIn paylaşımı yapılamadı (kod ${status})${msg ? `: ${msg}` : ''}.`;
}
