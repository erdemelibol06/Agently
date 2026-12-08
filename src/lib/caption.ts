import { mergeTags } from './hashtags';

/** Paylaşım metninin altına eklenen iletişim bilgisi (Ayarlar > Acente bilgileri). */
export interface CaptionContact {
  phone: string;
  website: string;
}

const digits = (s: string) => s.replace(/\D/g, '');
const siteKey = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

/**
 * İletişim satırları: "📱 WhatsApp: 0312 …" ve "🌐 www.…". Boş bilgi yazılmaz.
 * Metinde aynı numara ya da site zaten geçiyorsa o satır eklenmez (iki kez yazılmasın).
 */
export function contactLines(c: CaptionContact | null | undefined, body: string): string {
  if (!c) return '';
  const lines: string[] = [];
  const phone = c.phone.trim();
  const pd = digits(phone);
  const bodyDigits = digits(body);
  if (pd.length >= 7 && !bodyDigits.includes(pd.replace(/^0/, ''))) lines.push(`📱 WhatsApp: ${phone}`);
  const site = c.website.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const key = siteKey(site);
  if (key && !body.toLowerCase().includes(key)) lines.push(`🌐 ${site}`);
  return lines.join('\n');
}

/**
 * Paylaşılan metin: açıklama + boş satır + iletişim satırları + boş satır + etiketler (gündem etiketleri dahil).
 * `contact` verilmezse iletişim satırları eklenmez.
 */
export function captionOf(p: { body: string; hashtags: string; agendaTags?: string }, contact?: CaptionContact | null): string {
  const tags = p.agendaTags ? mergeTags(p.hashtags, p.agendaTags) : p.hashtags.trim();
  const body = p.body.trim();
  return [body, contactLines(contact, body), tags].filter(Boolean).join('\n\n');
}
