/**
 * Paylaşım performansı (saf mantık): Graph API yanıtlarını okuma, etkileşim puanı,
 * şablon / içerik türü özetleri ve başarılı şablonlar için seçim ağırlıkları.
 */

export interface PostStat {
  fbReactions: number | null;
  fbComments: number | null;
  fbShares: number | null;
  fbReach: number | null;
  igLikes: number | null;
  igComments: number | null;
  igReach: number | null;
  fetchedAt: string;
}

export interface StatRow {
  postId: number;
  name: string;
  template: string | null;
  category: string | null;
  scheduledAt: string;
  stat: PostStat;
  /** Küçük resim için paylaşılan görsel/video. */
  media?: { fileName: string; kind: 'image' | 'video'; thumbFile: string | null };
}

const n = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Etkileşim: beğeni/tepki + 2×yorum + 3×paylaşım (yorum ve paylaşım daha değerli). */
export function engagement(s: PostStat): number {
  return n(s.fbReactions) + n(s.igLikes) + 2 * (n(s.fbComments) + n(s.igComments)) + 3 * n(s.fbShares);
}

export function reach(s: PostStat): number | null {
  if (s.fbReach === null && s.igReach === null) return null;
  return n(s.fbReach) + n(s.igReach);
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const at = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined), o);

/** GET /{post-id}?fields=reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares */
export function parseFbFields(json: unknown): { reactions: number | null; comments: number | null; shares: number | null } {
  return {
    reactions: num(at(json, 'reactions', 'summary', 'total_count')),
    comments: num(at(json, 'comments', 'summary', 'total_count')),
    shares: num(at(json, 'shares', 'count')) ?? (at(json, 'reactions') !== undefined ? 0 : null),
  };
}

/** GET /{ig-media-id}?fields=like_count,comments_count */
export function parseIgFields(json: unknown): { likes: number | null; comments: number | null } {
  return { likes: num(at(json, 'like_count')), comments: num(at(json, 'comments_count')) };
}

/** GET /{id}/insights?metric=… → ilk metriğin değeri. */
export function parseInsight(json: unknown, metric: string): number | null {
  const data = at(json, 'data');
  if (!Array.isArray(data)) return null;
  const m = data.find((d) => at(d, 'name') === metric) ?? data[0];
  const values = at(m, 'values');
  if (Array.isArray(values) && values.length > 0) return num(at(values[values.length - 1], 'value'));
  return num(at(m, 'total_value', 'value'));
}

export interface GroupStat {
  key: string;
  count: number;
  avg: number;
}

export interface StatsSummary {
  measured: number;
  totalEngagement: number;
  avgEngagement: number;
  totalReach: number | null;
  top: (StatRow & { score: number })[];
  byTemplate: GroupStat[];
  byCategory: GroupStat[];
  /** Bu ay ile önceki ay karşılaştırması için. */
  byMonth: { month: string; count: number; avg: number }[];
}

function group(rows: StatRow[], key: (r: StatRow) => string | null): GroupStat[] {
  const m = new Map<string, number[]>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), engagement(r.stat)]);
  }
  return [...m.entries()]
    .map(([k, v]) => ({ key: k, count: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length }))
    .sort((a, b) => b.avg - a.avg || b.count - a.count);
}

export function summarize(rows: StatRow[]): StatsSummary {
  const total = rows.reduce((s, r) => s + engagement(r.stat), 0);
  const reaches = rows.map((r) => reach(r.stat)).filter((x): x is number => x !== null);
  const months = group(rows, (r) => r.scheduledAt.slice(0, 7)).map((g) => ({ month: g.key, count: g.count, avg: g.avg })).sort((a, b) => (a.month < b.month ? 1 : -1));
  return {
    measured: rows.length,
    totalEngagement: total,
    avgEngagement: rows.length ? total / rows.length : 0,
    totalReach: reaches.length ? reaches.reduce((a, b) => a + b, 0) : null,
    top: rows
      .map((r) => ({ ...r, score: engagement(r.stat) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5),
    byTemplate: group(rows, (r) => r.template),
    byCategory: group(rows, (r) => r.category),
    byMonth: months,
  };
}

/** En az bu kadar ölçülmüş paylaşım olunca şablon ağırlıkları devreye girer. */
export const MIN_MEASURED_FOR_WEIGHTS = 6;

/**
 * Şablon seçim ağırlıkları: ortalamanın üstündeki şablonlar daha sık, altındakiler daha seyrek seçilir
 * (0,5–2 arası; hiçbir şablon tamamen dışlanmaz). En az 2 kez ölçülmüş şablonlar hesaba katılır.
 */
export function templateWeights(rows: StatRow[]): Record<string, number> {
  if (rows.length < MIN_MEASURED_FOR_WEIGHTS) return {};
  const all = rows.reduce((s, r) => s + engagement(r.stat), 0) / rows.length;
  if (all <= 0) return {};
  const out: Record<string, number> = {};
  for (const g of group(rows, (r) => r.template)) {
    if (g.count < 2) continue;
    out[g.key] = Math.round(Math.min(2, Math.max(0.5, g.avg / all)) * 100) / 100;
  }
  return out;
}

/** İstatistikler yeniden çekilmeli mi? Yeni paylaşımlar (ilk 7 gün) 6 saatte, eskiler 3 günde bir. */
export function isStale(stat: PostStat | null, scheduledAt: string, now: Date): boolean {
  if (!stat) return true;
  const age = now.getTime() - Date.parse(stat.fetchedAt);
  const postAge = now.getTime() - Date.parse(scheduledAt);
  return age > (postAge < 7 * 86_400_000 ? 6 * 3_600_000 : 3 * 86_400_000);
}

export const STATS_AUTO_KEY = 'stats_auto_at';
export const STATS_AUTO_DAYS = 7;

/** Performans sayılarının kendiliğinden yenilenme zamanı geldi mi (son yenilemeden bu yana 7 gün)? */
export function autoRefreshDue(lastIso: string | null, now: Date, days = STATS_AUTO_DAYS): boolean {
  if (!lastIso) return true;
  const t = Date.parse(lastIso);
  return Number.isNaN(t) || now.getTime() - t >= days * 86_400_000;
}
