import { AiError, classifyHttpStatus } from './types';

const DEFAULT_TIMEOUT_MS = 60_000;

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.round((date - Date.now()) / 1000)) : undefined;
}

/** Hata ayrıntısından anahtar benzeri dizileri temizler; ekranda gösterilecek kısa metin. */
function shortMessage(body: string): string {
  const cleaned = body.replace(/(sk|gsk|AIza|sk-or|xai)[-_A-Za-z0-9]{8,}/g, '•••').replace(/\s+/g, ' ').trim();
  try {
    const j = JSON.parse(cleaned);
    const m = j?.error?.message ?? j?.errors?.[0]?.message ?? j?.message ?? j?.error;
    if (typeof m === 'string') return m.slice(0, 200);
  } catch {
    // JSON değil
  }
  return cleaned.slice(0, 200);
}

export interface RequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

async function request(url: string, opts: RequestOptions): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  // Çok parçalı form (FLUX.2): Content-Type sınır bilgisiyle birlikte fetch tarafından yazılır.
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: { ...(opts.body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
      body: opts.body ? (isForm ? (opts.body as FormData) : JSON.stringify(opts.body)) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    throw new AiError('network', aborted ? 'Zaman aşımı' : 'İnternet bağlantısı kurulamadı');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new AiError(classifyHttpStatus(res.status, text), shortMessage(text) || `HTTP ${res.status}`, {
      status: res.status,
      retryAfterSec: parseRetryAfter(res.headers.get('retry-after')),
    });
  }
  return res;
}

export async function requestJson<T = any>(url: string, opts: RequestOptions = {}): Promise<T> {
  const res = await request(url, opts);
  try {
    return (await res.json()) as T;
  } catch {
    throw new AiError('server', 'Yanıt okunamadı');
  }
}
