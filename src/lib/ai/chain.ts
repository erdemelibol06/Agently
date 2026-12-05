import { AiError, type AiErrorType } from './types';

/**
 * Sıralı geçiş: adaylar sırayla denenir; kota dolmuş, anahtarı olmayan ya da
 * hata veren aday atlanır. İlk başarılı sonuç döndürülür.
 */

export interface Candidate {
  providerId: string;
  providerName: string;
  modelId: string;
}

export interface Attempt {
  candidate: Candidate;
  outcome: 'success' | 'skipped' | 'failed';
  reason?: AiErrorType;
  message?: string;
}

export interface ChainDeps<T> {
  /** Anahtar girilmiş mi? */
  isConfigured: (c: Candidate) => boolean | Promise<boolean>;
  /** Kota açısından kullanılabilir mi? */
  isAvailable: (c: Candidate) => boolean | Promise<boolean>;
  call: (c: Candidate) => Promise<T>;
  onSuccess?: (c: Candidate) => void | Promise<void>;
  onError?: (c: Candidate, err: AiError) => void | Promise<void>;
}

export type ChainResult<T> =
  | { ok: true; value: T; used: Candidate; attempts: Attempt[] }
  | { ok: false; attempts: Attempt[]; reason: 'no-provider' | 'all-exhausted' | 'all-failed' };

export function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const message = err instanceof Error ? err.message : String(err);
  // fetch ağ hataları TypeError olarak gelir.
  if (err instanceof TypeError || /network|fetch|timeout|abort/i.test(message)) return new AiError('network', message);
  return new AiError('server', message);
}

export async function runChain<T>(candidates: Candidate[], deps: ChainDeps<T>): Promise<ChainResult<T>> {
  const attempts: Attempt[] = [];

  for (const c of candidates) {
    if (!(await deps.isConfigured(c))) {
      attempts.push({ candidate: c, outcome: 'skipped', reason: 'not-configured' });
      continue;
    }
    if (!(await deps.isAvailable(c))) {
      attempts.push({ candidate: c, outcome: 'skipped', reason: 'quota' });
      continue;
    }
    try {
      const value = await deps.call(c);
      await deps.onSuccess?.(c);
      attempts.push({ candidate: c, outcome: 'success' });
      return { ok: true, value, used: c, attempts };
    } catch (e) {
      const err = toAiError(e);
      await deps.onError?.(c, err);
      attempts.push({ candidate: c, outcome: 'failed', reason: err.type, message: err.message });
    }
  }

  const tried = attempts.filter((a) => a.reason !== 'not-configured');
  let reason: 'no-provider' | 'all-exhausted' | 'all-failed' = 'all-failed';
  if (tried.length === 0) reason = 'no-provider';
  else if (tried.every((a) => a.reason === 'quota')) reason = 'all-exhausted';
  return { ok: false, attempts, reason };
}

/** Kayıtlı sıra korunur; sonradan eklenen sağlayıcılar varsayılan sıradaki yerlerine (bir sonraki komşusunun önüne) girer. */
export function mergeOrder(stored: string[] | undefined, defaults: string[]): string[] {
  const out = (stored ?? []).filter((id) => defaults.includes(id));
  defaults.forEach((id, i) => {
    if (out.includes(id)) return;
    const next = defaults.slice(i + 1).find((d) => out.includes(d));
    if (next) out.splice(out.indexOf(next), 0, id);
    else out.push(id);
  });
  return out;
}
