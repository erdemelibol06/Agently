/**
 * Sunucudan LinkedIn paylaşımı (saf mantık, uygulama ve sunucu ortak). LinkedIn planlı paylaşım sunmadığı için
 * uygulama planlı içerikleri (son metin, görsel adları, saat) sunucuya bildirir; sunucu saati gelince yayınlar.
 */
export interface LiJob {
  postId: number;
  /** Paylaşım saati (epoch ms). */
  at: number;
  /** LinkedIn biçimine çevrilmiş metin. */
  commentary: string;
  alt: string;
  /** Sunucudaki görsel adları (1–20). */
  files: string[];
}

export interface LiQueue {
  token: string;
  sub: string;
  jobs: LiJob[];
}

/** Saati geldikten sonra en fazla bu kadar süre içinde yayınlanır (daha eskisi atlanır). */
export const LI_WINDOW_MS = 6 * 3600_000;
const SAFE_FILE = /^[a-z0-9._-]+\.(jpe?g|png|webp)$/i;

export const liJobRef = (j: Pick<LiJob, 'postId' | 'at'>) => `${j.postId}|${j.at}`;

export function parseLiQueue(raw: unknown): LiQueue | null {
  const j = raw as Partial<LiQueue> | null;
  if (!j || typeof j.token !== 'string' || !j.token || typeof j.sub !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(j.sub) || !Array.isArray(j.jobs)) return null;
  const jobs: LiJob[] = [];
  for (const x of j.jobs.slice(0, 200)) {
    const files = Array.isArray(x?.files) ? x.files.filter((f): f is string => typeof f === 'string' && SAFE_FILE.test(f)).slice(0, 20) : [];
    if (!Number.isInteger(x?.postId) || !Number.isFinite(x?.at) || typeof x?.commentary !== 'string' || !x.commentary.trim() || files.length === 0) continue;
    jobs.push({ postId: x.postId, at: x.at, commentary: x.commentary.slice(0, 3000), alt: String(x.alt ?? '').slice(0, 120), files });
  }
  return { token: j.token, sub: j.sub, jobs };
}

/** Saati gelmiş, henüz denenmemiş işler. */
export function dueLiJobs(jobs: LiJob[], nowMs: number, done: Set<string>): LiJob[] {
  return jobs.filter((j) => j.at <= nowMs && nowMs - j.at <= LI_WINDOW_MS && !done.has(liJobRef(j)));
}
