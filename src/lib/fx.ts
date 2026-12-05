/**
 * Dolar/TL kuru. Birincil kaynak TCMB'nin günlük kur listesi (today.xml, döviz satış),
 * o alınamazsa anahtarsız, ücretsiz open.er-api.com. Ağ isteği ve önbellek features/ai/fx.ts'dedir.
 */

export interface UsdTry {
  rate: number;
  /** Kurun ait olduğu gün (ör. "05.12.2026"). */
  date: string;
  source: 'TCMB' | 'open.er-api.com';
  /** Alındığı an (ISO). */
  fetchedAt: string;
}

export const TCMB_URL = 'https://www.tcmb.gov.tr/kurlar/today.xml';
export const FALLBACK_URL = 'https://open.er-api.com/v6/latest/USD';

const num = (s: string | undefined) => {
  const n = Number((s ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** TCMB today.xml içinden USD döviz satış kurunu okur. */
export function parseTcmb(xml: string, now: Date = new Date()): UsdTry | null {
  const block = xml.match(/<Currency[^>]*CurrencyCode="USD"[^>]*>([\s\S]*?)<\/Currency>/)?.[1];
  if (!block) return null;
  const unit = num(block.match(/<Unit>([^<]*)<\/Unit>/)?.[1]) ?? 1;
  const selling = num(block.match(/<ForexSelling>([^<]*)<\/ForexSelling>/)?.[1]);
  if (!selling) return null;
  const date = xml.match(/Tarih="([^"]+)"/)?.[1] ?? '';
  return { rate: selling / unit, date, source: 'TCMB', fetchedAt: now.toISOString() };
}

/** open.er-api.com yanıtından TRY kurunu okur. */
export function parseOpenEr(json: unknown, now: Date = new Date()): UsdTry | null {
  const j = json as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string } | null;
  const rate = j?.rates?.TRY;
  if (j?.result !== 'success' || typeof rate !== 'number' || !(rate > 0)) return null;
  const d = j.time_last_update_utc ? new Date(j.time_last_update_utc) : now;
  const date = Number.isNaN(d.getTime())
    ? ''
    : `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
  return { rate, date, source: 'open.er-api.com', fetchedAt: now.toISOString() };
}

/** Önbellekteki kur yenilenmeli mi? (6 saatten eski) */
export function isStale(fx: UsdTry | null, now: Date = new Date()): boolean {
  if (!fx) return true;
  return now.getTime() - new Date(fx.fetchedAt).getTime() > 6 * 3600_000;
}

/** "₺1,69", "₺1.235" — Hermes'te toLocaleString'e güvenmeden elle biçimlenir; 100 TL üstü küsuratsız. */
export function formatTry(n: number): string {
  const digits = n >= 100 ? 0 : 2;
  const [int, frac] = n.toFixed(digits).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `₺${grouped}${frac ? `,${frac}` : ''}`;
}
