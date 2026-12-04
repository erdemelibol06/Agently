import { mergeTags } from './hashtags';

/** Instagram'a yapıştırılacak metin: açıklama + boş satır + etiketler (gündem etiketleri dahil). */
export function captionOf(p: { body: string; hashtags: string; agendaTags?: string }): string {
  const tags = p.agendaTags ? mergeTags(p.hashtags, p.agendaTags) : p.hashtags.trim();
  return [p.body.trim(), tags].filter(Boolean).join('\n\n');
}
