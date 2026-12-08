/** Yapay zekâ katmanının ortak tipleri. React / Expo'ya bağlı değildir. */

export type ProviderCategory = 'text' | 'image' | 'text-image' | 'stock';
export type ModelKind = 'text' | 'image';
export type ResetZone = 'utc' | 'pacific';

export interface KeyField {
  id: string;
  label: string;
  placeholder?: string;
  /** false ise gizli değildir (ör. hesap kimliği), yine de güvenli depoda tutulur. */
  secret?: boolean;
  optional?: boolean;
}

export interface ModelConfig {
  id: string;
  kind: ModelKind;
  dailyLimit: number | null;
  hourlyLimit?: number | null;
  reset: ResetZone;
}

export interface ProviderConfig {
  id: string;
  name: string;
  category: ProviderCategory;
  defaultEnabled: boolean;
  experimental?: boolean;
  /** Ücretli hizmet: varsayılan kapalı, yalnızca kullanıcı açarsa kullanılır. */
  paid?: boolean;
  /** Ücretli hizmetlerde görsel başına maliyet (uygulamanın gönderdiği ayarlarla). */
  pricing?: ProviderPricing;
  /** Sağlayıcının ücretsiz hakkı (bilindiği kadarıyla; sık değişir). recurring: her gün/ay yenilenir. */
  freeTier?: { text: string; recurring: boolean; url?: string; checkedAt: string };
  /** Kullanıcının adresini kendisinin girdiği genel OpenAI uyumlu hizmet. */
  custom?: boolean;
  signupUrl: string;
  /** Anahtarlar başka bir sağlayıcıyla ortak (ör. Cloudflare'ın diğer modelleri aynı hesabı kullanır). */
  keysFrom?: string;
  keyFields: KeyField[];
  guide: string[];
  models: ModelConfig[];
}

export type AiErrorType = 'quota' | 'auth' | 'network' | 'server' | 'bad-request' | 'not-configured' | 'empty';

export class AiError extends Error {
  type: AiErrorType;
  status?: number;
  retryAfterSec?: number;

  constructor(type: AiErrorType, message: string, opts: { status?: number; retryAfterSec?: number } = {}) {
    super(message);
    this.name = 'AiError';
    this.type = type;
    this.status = opts.status;
    this.retryAfterSec = opts.retryAfterSec;
  }
}

/** HTTP durum kodunu hata türüne çevirir. */
export function classifyHttpStatus(status: number, bodyText = ''): AiErrorType {
  if (status === 429) return 'quota';
  if (status === 401 || status === 403) {
    // Bazı sağlayıcılar kota dolduğunda 403 + "quota" döndürür.
    return /quota|limit|exhaust|allocation|neurons/i.test(bodyText) ? 'quota' : 'auth';
  }
  if (status === 402) return 'quota';
  if (status >= 500) return 'server';
  if (status === 400 && /quota|limit: 0|exhaust|billing|allocation|neurons/i.test(bodyText)) return 'quota';
  return 'bad-request';
}

export const ERROR_LABELS: Record<AiErrorType, string> = {
  quota: 'Kota doldu',
  auth: 'Anahtar geçersiz',
  network: 'Bağlantı yok',
  server: 'Sağlayıcı yanıt vermedi',
  'bad-request': 'İstek reddedildi',
  'not-configured': 'Anahtar girilmedi',
  empty: 'Sonuç bulunamadı',
};

export interface ProviderPricing {
  currency: 'USD';
  /** Uygulamanın ayarlarıyla bir görselin tahmini maliyeti. */
  perImage: number;
  min?: number;
  max?: number;
  /** Fiyatın hesaplandığı ayar (ör. "1024×1536, yüksek kalite"). */
  setting: string;
  note?: string;
  /** Fiyatın kontrol edildiği ay (YYYY-MM). */
  checkedAt: string;
  url: string;
}
