/**
 * Yapay zekâ metinlerini doğallaştırma ve Instagram akışı denetimi (saf, testli).
 * - Görünmez karakterler, uzun tire, kıvrık tırnak gibi "yapay zekâ izleri" temizlenir.
 * - Cümle başındaki kalıp dolgu ifadeleri ("Unutmayın ki," "Günümüz dünyasında,") ve selamlama atılır.
 * - Akışta "… devamı"ndan önce görünen kısım (yaklaşık 125 karakter) hesaplanır.
 */

/** Instagram akışında açıklamanın kesilmeden görünen yaklaşık uzunluğu. */
export const FEED_PREVIEW_CHARS = 125;

const INVISIBLE = /[­᠎​-‏‪-‮⁠-⁤﻿]/g;

/** Cümle başında atılabilecek kalıp ifadeler (atılınca cümle yine düzgün kalır). */
export const OPENERS = [
  'unutmayın ki',
  'unutmayalım ki',
  'şunu unutmamak gerekir ki',
  'şunu unutmayın',
  'günümüz dünyasında',
  'hepimizin bildiği gibi',
  'bildiğiniz gibi',
  'sonuç olarak',
  'kısacası',
];
/** Metnin başındaki selamlama (akışta ilk görünen kısmı boşa harcar). */
export const GREETINGS = ['merhaba', 'merhabalar', 'selam', 'değerli takipçilerimiz', 'sevgili takipçilerimiz', 'değerli müşterilerimiz', 'sevgili dostlar', 'herkese merhaba'];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const upperFirst = (s: string) => (s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : s);

export function humanizeText(text: string): string {
  let t = text.replace(INVISIBLE, '');
  // Tipografi: uzun tire → virgül, kıvrık tırnak → düz tırnak.
  t = t
    .replace(/\s*—\s*/g, ', ')
    .replace(/(\S)\s+–\s+(\S)/g, '$1 - $2')
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?');
  // Baştaki selamlama: "Merhaba! ..." / "Değerli takipçilerimiz, ..."
  const g = new RegExp(`^\\s*(?:${GREETINGS.map(esc).join('|')})\\s*[,!.]+\\s*`, 'iu');
  if (g.test(t)) {
    const rest = t.replace(g, '');
    if (rest.trim().length >= 20) t = upperFirst(rest);
  }
  // Cümle başındaki kalıp ifadeler.
  const o = new RegExp(`(^|[.!?]\\s+|\\n\\s*)(?:${OPENERS.map(esc).join('|')})\\s*[,:]?\\s+(\\S)`, 'giu');
  t = t.replace(o, (_, pre: string, c: string) => `${pre}${c.toLocaleUpperCase('tr')}`);
  return t
    .replace(/ +,/g, ',')
    .replace(/,\s*,/g, ',')
    .replace(/,([.!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ');
}

/** Akışta görünen kısım: ilk satır sonu ya da ~125 karakter (kelime ortasında kesilmez). `cut`: devamı var mı. */
export function feedPreview(text: string, max = FEED_PREVIEW_CHARS): { text: string; cut: boolean } {
  const t = text.trim();
  const nl = t.indexOf('\n');
  const firstLine = nl >= 0 ? t.slice(0, nl).trim() : t;
  if (firstLine.length <= max) return { text: firstLine, cut: firstLine.length < t.length };
  const slice = firstLine.slice(0, max);
  const sp = slice.lastIndexOf(' ');
  return { text: (sp > max * 0.6 ? slice.slice(0, sp) : slice).replace(/[\s,;:]+$/, ''), cut: true };
}

/** Akış için ipuçları: ilk cümle uzunsa ya da selamlama/hashtag ile başlıyorsa. */
export function feedHints(text: string, max = FEED_PREVIEW_CHARS): string[] {
  const t = text.trim();
  if (!t) return [];
  const out: string[] = [];
  const first = (t.match(/^[^.!?\n]+[.!?]?/) ?? [t])[0].trim();
  if (new RegExp(`^(?:${GREETINGS.map(esc).join('|')})\\b`, 'iu').test(t)) out.push('Selamlama ile başlıyor; akışta görünen ilk satırı dikkat çeken bir cümleye ayırın.');
  if (/^#/.test(t)) out.push('Hashtag ile başlıyor; ilk satır dikkat çeken bir cümle olsun.');
  if (first.length > max) out.push(`İlk cümle ${first.length} karakter; akışta yarım görünür. ${max} karakterden kısa tutun.`);
  return out;
}
