/**
 * Kaynak sayfalarından (TSB, SEDDK) bağlantı listesi çıkarma. Saf fonksiyonlar; test edilebilir.
 * Sitenin tasarımı değişse de çalışsın diye belirli bir HTML yapısına bağlı değildir:
 * tüm <a> etiketleri okunur, menü/altbilgi bağlantıları elenir, kaynağın anahtar kelimeleriyle süzülür.
 */

export interface SourceDef {
  id: string;
  name: string;
  url: string;
  home: string;
  linkText: string;
  include: string;
}

export interface SourceLink {
  title: string;
  url: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** React Native'in URL desteği sınırlı olduğundan adresler basit kurallarla çözülür. */
export function hostOf(url: string): string {
  return (/^https?:\/\/([^/?#]+)/i.exec(url)?.[1] ?? '').toLowerCase().replace(/^www\./, '');
}

export function pathOf(url: string): string {
  const p = /^https?:\/\/[^/?#]+([^?#]*)/i.exec(url)?.[1] ?? '/';
  try {
    return decodeURIComponent(p || '/');
  } catch {
    return p || '/';
  }
}

export function resolveUrl(href: string, base: string): string | null {
  const h = href.split('#')[0].trim();
  if (!h || /^(javascript|mailto|tel|data):/i.test(h)) return null;
  if (/^https?:\/\//i.test(h)) return h;
  const origin = /^(https?:)\/\/[^/?#]+/i.exec(base);
  if (!origin) return null;
  if (h.startsWith('//')) return `${origin[1]}${h}`;
  if (h.startsWith('/')) return `${origin[0]}${h}`;
  if (h.startsWith('?')) return `${base.split('?')[0]}${h}`;
  const dir = base.split('?')[0].replace(/[^/]*$/, '');
  const joined = `${dir}${h}`;
  // "./" ve "../" parçalarını sadeleştir.
  const [, root, rest] = /^(https?:\/\/[^/]+)(.*)$/i.exec(joined) ?? [];
  if (!root) return joined;
  const parts: string[] = [];
  for (const seg of rest.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return root + parts.join('/');
}

const NAV_WORDS =
  /^(ana ?sayfa|anasayfa|iletişim|hakkımızda|hakkında|giriş|üye girişi|english|en|tr|arama|ara|site haritası|kvkk|çerez|gizlilik|tümü|devamı|daha fazla|detay|detaylar|geri|ileri|önceki|sonraki|\d+)$/i;

/** Sayfadaki tüm bağlantılar (başlık + mutlak adres), tekrarsız. */
export function extractLinks(html: string, baseUrl: string): SourceLink[] {
  const out: SourceLink[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const url = resolveUrl(decodeEntities(m[2].trim()), baseUrl);
    if (!url) continue;
    const titleAttr = /title\s*=\s*(["'])(.*?)\1/i.exec(m[0])?.[2] ?? '';
    const text = decodeEntities(m[3].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() || decodeEntities(titleAttr).trim();
    if (!text || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: text, url });
  }
  return out;
}

/** Kaynağa ait içerik bağlantıları: anahtar kelimeyle eşleşen, menü olmayan, makul uzunlukta başlıklar. */
export function filterSourceLinks(links: SourceLink[], source: Pick<SourceDef, 'include' | 'url' | 'home'>): SourceLink[] {
  const include = new RegExp(source.include, 'i');
  const host = hostOf(source.home);
  return links.filter((l) => {
    if (l.title.length < 8 || l.title.length > 300 || NAV_WORDS.test(l.title)) return false;
    if (!hostOf(l.url).endsWith(host)) return false;
    if (l.url.replace(/\/$/, '') === source.url.replace(/\/$/, '')) return false;
    return include.test(l.title.toLocaleLowerCase('tr')) || include.test(pathOf(l.url).toLocaleLowerCase('tr'));
  });
}

/** Ana sayfada, kaynağın liste sayfasına giden bağlantıyı bulur (adres değiştiyse). */
export function findListingLink(links: SourceLink[], linkText: string): string | null {
  const want = linkText.toLocaleLowerCase('tr');
  const hit = links.find((l) => l.title.toLocaleLowerCase('tr').includes(want));
  return hit?.url ?? null;
}

/** Önceki taramaya göre yeni bağlantılar. */
export function newLinks(found: SourceLink[], known: ReadonlySet<string>): SourceLink[] {
  return found.filter((l) => !known.has(l.url));
}
