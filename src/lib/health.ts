/**
 * Durum denetimleri (saf hesap, test edilebilir): uygulamanın ve sunucunun her parçası için
 * "yolunda / dikkat / sorun" ve kullanıcının kendisinin yapabileceği çözüm.
 */

export type HealthLevel = 'ok' | 'info' | 'warn' | 'error';

export interface HealthCheck {
  id: string;
  title: string;
  level: HealthLevel;
  detail: string;
  /** Çözüm için açılacak ekran. */
  action?: { label: string; route: string };
  /** Ekranda çalıştırılabilen düzeltme. */
  fix?: 'ig-run' | 'reload' | 'sync';
}

export interface ServerHealth {
  serverTime: number;
  cronLast: number | null;
  release: string | null;
  sync: { version: number; updatedAt: number; device: string | null } | null;
  media: { count: number; bytes: number; deletedCount: number };
  backups: { count: number; lastAuto: number | null; last: { at: number; ok: boolean; message: string } | null };
  instagram: { last: { at: number; ok?: boolean; message: string; lastPublishedAt?: number | null } | null };
  facebook: { at: number; valid: boolean | null; expiresAt: number | null; dataAccessExpiresAt: number | null; error: string | null } | null;
  push: { devices: { device: string | null; created_at: number; last_ok: number | null; fails: number }[] };
  storage: { bytes: number; limitBytes: number; dbs?: number[] };
  errors: { at: number; device: string | null; place: string | null; message: string }[];
}

export interface HealthInput {
  now: number;
  web: boolean;
  /** Telefon web'e bağlı mı (web'de her zaman true). */
  paired: boolean;
  server: ServerHealth | null;
  serverError: string | null;
  syncError: string | null;
  meta: { pageName: string; igId: string | null; igUsername: string | null; autoFacebook: boolean } | null;
  /** Sunucu yoksa cihazdan yapılan Facebook denetimi. */
  localFb: { ok: boolean; message: string } | null;
  linkedin: { name: string; daysLeft: number } | null;
  aiKeyProviders: number;
  /** Önümüzdeki 7 günün boş olanları (YYYY-MM-DD) ve ilk 3 günden boş olanlar. */
  emptyDays: string[];
  emptySoon: string[];
  localBackupDays: number | null;
  push: { standalone: boolean; ios: boolean; registered: boolean | null; blocker: string | null } | null;
  security: { passkeys: number; recoveryLeft: number } | null;
}

const DAY = 86_400_000;
const date = (ms: number) => new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const ago = (ms: number, now: number) => {
  const m = Math.round((now - ms) / 60_000);
  if (m < 2) return 'az önce';
  if (m < 60) return `${m} dakika önce`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} saat önce`;
  return `${Math.round(h / 24)} gün önce`;
};
export const isExpiredText = (s: string) => /süresi dol|expired|Error validating access token|invalid oauth|session has been invalidated|code 190/i.test(s);

export function buildChecks(i: HealthInput): HealthCheck[] {
  const out: HealthCheck[] = [];
  const s = i.server;

  // Sunucu ve eşitleme
  if (i.paired) {
    if (!s) {
      out.push({ id: 'server', title: 'Sunucu', level: 'error', detail: `Sunucuya ulaşılamadı${i.serverError ? `: ${i.serverError}` : ''}. İnternet bağlantınızı kontrol edin; sorun sürerse biraz sonra yeniden deneyin.` });
    } else {
      const cronOk = s.cronLast !== null && i.now - s.cronLast < 20 * 60_000;
      out.push({
        id: 'server',
        title: 'Sunucu',
        level: cronOk ? 'ok' : 'error',
        detail: cronOk
          ? `Çalışıyor. Otomatik işler (Instagram aktarımı, bildirimler, yedek) 5 dakikada bir yapılıyor; son çalışma ${ago(s.cronLast!, i.now)}.`
          : 'Sunucunun otomatik işleri 20 dakikadır çalışmadı. Cloudflare kaynaklı geçici bir durum olabilir; birkaç saat sürerse geliştiriciye haber verin.',
      });
    }
    if (i.syncError) out.push({ id: 'sync', title: 'Eşitleme', level: 'error', detail: i.syncError, fix: 'sync', action: { label: 'Web ve eşitleme', route: '/esitleme' } });
    else if (s?.sync) out.push({ id: 'sync', title: 'Eşitleme', level: 'ok', detail: `Veriler sunucuda. Son kayıt ${ago(s.sync.updatedAt, i.now)} (${s.sync.device ?? 'cihaz'}).` });
  } else {
    out.push({ id: 'sync', title: 'Web ve eşitleme', level: 'info', detail: "Bu telefon web'e bağlı değil. Bağlarsanız veriler sunucuda da durur; Instagram aktarımı, bildirimler ve haftalık yedek telefon kapalıyken de çalışır.", action: { label: "Web'e bağla", route: '/esitleme' } });
  }

  // Facebook
  if (!i.meta) {
    out.push({ id: 'facebook', title: 'Facebook', level: 'warn', detail: "Bağlı değil: içerikler Facebook'ta kendiliğinden yayınlanmaz.", action: { label: 'Facebook\'u bağla', route: '/sosyal/facebook' } });
  } else {
    const fb = s?.facebook;
    const igErr = s?.instagram.last?.ok === false ? s.instagram.last.message : '';
    const expired = (fb && fb.valid === false) || isExpiredText(igErr) || (i.localFb && !i.localFb.ok && isExpiredText(i.localFb.message));
    if (expired) {
      out.push({ id: 'facebook', title: 'Facebook', level: 'error', detail: "Bağlantının süresi dolmuş: paylaşımlar Facebook ve Instagram'a gitmiyor. Facebook ekranında \"Daha önce kurdum\" ile 3 adımda yenileyin; uygulama gizli kodunu da girerseniz bir daha dolmaz.", action: { label: 'Bağlantıyı yenile', route: '/sosyal/facebook' } });
    } else if (fb?.expiresAt && fb.expiresAt > 0 && fb.expiresAt - i.now < 7 * DAY) {
      out.push({ id: 'facebook', title: 'Facebook', level: 'warn', detail: `Anahtarın süresi ${date(fb.expiresAt)} tarihinde doluyor. Şimdi yenilerseniz paylaşımlar kesilmez; uygulama gizli kodunu girerseniz süresiz olur.`, action: { label: 'Bağlantıyı yenile', route: '/sosyal/facebook' } });
    } else if (fb?.dataAccessExpiresAt && fb.dataAccessExpiresAt - i.now < 14 * DAY) {
      out.push({ id: 'facebook', title: 'Facebook', level: 'warn', detail: `Facebook'un veri erişim izni ${date(fb.dataAccessExpiresAt)} tarihinde bitiyor (Facebook bunu 90 günde bir ister). Bağlantıyı yenilemeniz yeterli.`, action: { label: 'Bağlantıyı yenile', route: '/sosyal/facebook' } });
    } else if (i.localFb && !i.localFb.ok) {
      out.push({ id: 'facebook', title: 'Facebook', level: 'error', detail: `Facebook'a ulaşılamadı: ${i.localFb.message}`, action: { label: 'Facebook ekranı', route: '/sosyal/facebook' } });
    } else {
      out.push({ id: 'facebook', title: 'Facebook', level: i.meta.autoFacebook ? 'ok' : 'info', detail: `${i.meta.pageName || 'Sayfa'} bağlı${fb?.expiresAt === 0 ? ', anahtar süresiz' : ''}.${i.meta.autoFacebook ? ' Onaylanan içerikler saatinde kendiliğinden yayınlanır.' : ' "Facebook\'ta kendiliğinden yayınla" kapalı.'}` });
    }
  }

  // Instagram
  if (i.meta) {
    const last = s?.instagram.last;
    if (!i.meta.igId) {
      out.push({ id: 'instagram', title: 'Instagram', level: 'warn', detail: 'Facebook Sayfanıza bağlı bir Instagram işletme hesabı bulunamadı. Instagram\'ı işletme hesabı yapıp Sayfanıza bağlayın, sonra "Bağlantıyı kontrol et"e basın.', action: { label: 'Instagram ekranı', route: '/sosyal/instagram' } });
    } else if (last && last.ok === false && !isExpiredText(last.message)) {
      out.push({ id: 'instagram', title: 'Instagram aktarımı', level: 'error', detail: `${last.message} (${ago(last.at, i.now)})`, fix: 'ig-run', action: { label: 'Instagram ekranı', route: '/sosyal/instagram' } });
    } else if (last && last.ok !== false) {
      out.push({ id: 'instagram', title: 'Instagram aktarımı', level: 'ok', detail: `@${i.meta.igUsername ?? ''}: Facebook'ta yayınlanan gönderiler 5 dakika içinde Instagram'a aktarılıyor.${last.lastPublishedAt ? ` Son aktarım ${ago(last.lastPublishedAt, i.now)}.` : ''}`, fix: 'ig-run' });
    } else if (!i.paired) {
      out.push({ id: 'instagram', title: 'Instagram', level: 'info', detail: `@${i.meta.igUsername ?? ''} bağlı. Uygulama kapalıyken de Instagram'a gitmesi için telefonu web'e bağlayın.`, action: { label: "Web'e bağla", route: '/esitleme' } });
    }
  }

  // LinkedIn
  if (i.linkedin) {
    const d = i.linkedin.daysLeft;
    out.push(
      d < 0
        ? { id: 'linkedin', title: 'LinkedIn', level: 'error', detail: 'Anahtarın süresi doldu; LinkedIn paylaşımları yapılamıyor. Token Generator\'dan yeni anahtar alıp yeniden bağlayın (LinkedIn ekranı, 4. adım).', action: { label: 'LinkedIn ekranı', route: '/sosyal/linkedin' } }
        : d < 7
          ? { id: 'linkedin', title: 'LinkedIn', level: 'warn', detail: `Anahtarın süresi ${d} gün sonra doluyor. LinkedIn anahtarları 60 günde bir yenilenir.`, action: { label: 'LinkedIn ekranı', route: '/sosyal/linkedin' } }
          : { id: 'linkedin', title: 'LinkedIn', level: 'ok', detail: `${i.linkedin.name} bağlı (${d} gün geçerli).` },
    );
  }

  // Yapay zekâ
  out.push(
    i.aiKeyProviders > 0
      ? { id: 'ai', title: 'Yapay zekâ', level: 'ok', detail: `${i.aiKeyProviders} hizmetin anahtarı girili.` }
      : { id: 'ai', title: 'Yapay zekâ', level: 'warn', detail: 'Hiçbir hizmetin anahtarı girili değil: yalnızca anahtarsız ücretsiz modeller kullanılıyor (daha yavaş ve daha düşük kalite). Ücretsiz bir Google Gemini anahtarı 2 dakikada alınır.', action: { label: 'Yapay zekâ modelleri', route: '/ayarlar/yapay-zeka' } },
  );

  // Planlama
  if (i.emptySoon.length > 0) out.push({ id: 'plan', title: 'Planlama', level: 'warn', detail: `Önümüzdeki 3 günde ${i.emptySoon.length} gün planlı paylaşım yok. 7 günde toplam ${i.emptyDays.length} boş gün.`, action: { label: 'Takvimi aç', route: '/takvim' } });
  else if (i.emptyDays.length > 0) out.push({ id: 'plan', title: 'Planlama', level: 'info', detail: `Önümüzdeki 3 gün dolu; 7 gün içinde ${i.emptyDays.length} boş gün var.`, action: { label: 'Toplu hazırla', route: '/toplu-hazirla' } });
  else out.push({ id: 'plan', title: 'Planlama', level: 'ok', detail: 'Önümüzdeki 7 günün hepsinde planlı paylaşım var.' });

  // Bildirimler ve ana ekran (web)
  if (i.web && i.push) {
    if (i.push.ios && !i.push.standalone) out.push({ id: 'push', title: 'Ana ekran ve bildirimler', level: 'warn', detail: "Agently Safari'den açılmış. Ana ekrana eklerseniz uygulama gibi açılır ve bildirim alabilirsiniz.", action: { label: 'Nasıl yapılır?', route: '/bildirimler' } });
    else if (i.push.blocker === 'denied') out.push({ id: 'push', title: 'Bildirimler', level: 'warn', detail: 'Bu cihazda bildirim izni kapalı.', action: { label: 'Bildirim ayarları', route: '/bildirimler' } });
    else if (i.push.registered === false) out.push({ id: 'push', title: 'Bildirimler', level: s && s.push.devices.length > 0 ? 'info' : 'warn', detail: `Bu cihaza bildirim gelmiyor.${s && s.push.devices.length > 0 ? ` (${s.push.devices.length} başka cihaza geliyor.)` : ' Paylaşım saatinden ve sorunlardan haberiniz olmaz.'}`, action: { label: 'Bildirimleri aç', route: '/bildirimler' } });
    else if (i.push.registered) out.push({ id: 'push', title: 'Bildirimler', level: 'ok', detail: 'Bu cihaza bildirim geliyor.' });
  }

  // Yedek
  if (s) {
    const last = s.backups.last;
    if (last && !last.ok) out.push({ id: 'backup', title: 'Sunucu yedeği', level: 'error', detail: last.message, action: { label: 'Yedekleme', route: '/yedekleme' } });
    else if (!s.backups.lastAuto && s.backups.count === 0) out.push({ id: 'backup', title: 'Sunucu yedeği', level: 'info', detail: 'Henüz yedek yok. İlk otomatik yedek, veriler sunucuya ulaştıktan sonra alınır; "Şimdi sunucuda yedekle" ile hemen alabilirsiniz.', action: { label: 'Yedekleme', route: '/yedekleme' } });
    else if (!s.backups.lastAuto || i.now - s.backups.lastAuto > 9 * DAY) out.push({ id: 'backup', title: 'Sunucu yedeği', level: 'warn', detail: 'Son haftalık otomatik yedek 9 günden eski. "Şimdi sunucuda yedekle" ile elle alabilirsiniz.', action: { label: 'Yedekleme', route: '/yedekleme' } });
    else out.push({ id: 'backup', title: 'Sunucu yedeği', level: 'ok', detail: `Her hafta otomatik. Son yedek ${ago(s.backups.lastAuto, i.now)}; ${s.backups.count} yedek saklanıyor.` });
  } else if (!i.paired) {
    const d = i.localBackupDays;
    out.push(
      d === null || d > 14
        ? { id: 'backup', title: 'Yedek', level: 'warn', detail: d === null ? 'Hiç yedek alınmamış. Telefon kaybolursa veriler gider.' : `Son yedek ${d} gün önce.`, action: { label: 'Yedek al', route: '/yedekleme' } }
        : { id: 'backup', title: 'Yedek', level: 'ok', detail: `Son yedek ${d === 0 ? 'bugün' : `${d} gün önce`}.` },
    );
  }

  // Depolama
  if (s) {
    const pct = s.storage.bytes / s.storage.limitBytes;
    out.push({ id: 'storage', title: 'Depolama', level: pct > 0.95 ? 'error' : pct > 0.8 ? 'warn' : 'ok', detail: `${s.storage.dbs && s.storage.dbs.length > 1 ? `Ana veri tabanı ${(s.storage.dbs[0] / 1e6).toFixed(0)} MB, görsel deposu ${(s.storage.dbs[1] / 1e6).toFixed(0)} MB (her biri için ücretsiz sınır ${(s.storage.limitBytes / 1e6).toFixed(0)} MB; en dolusu %${Math.max(1, Math.round(pct * 100))}).` : `${(s.storage.bytes / 1e6).toFixed(0)} MB kullanılıyor (ücretsiz sınır ${(s.storage.limitBytes / 1e6).toFixed(0)} MB, %${Math.max(1, Math.round(pct * 100))}).`}${pct > 0.95 ? ' Sınır dolunca yeni kayıt yapılamaz; Galeri\'den eski videoları silin.' : pct > 0.8 ? ' Eski videoları silmek yer açar.' : ''}` });
  }

  // Güvenlik (web)
  if (i.security) {
    const sec = i.security;
    if (sec.recoveryLeft < 3) out.push({ id: 'security', title: 'Güvenlik', level: 'warn', detail: `Yalnızca ${sec.recoveryLeft} kurtarma kodu kaldı. Yenilerini oluşturup güvenli bir yere yazın.`, action: { label: 'Giriş ve güvenlik', route: '/esitleme' } });
    else if (sec.passkeys < 2) out.push({ id: 'security', title: 'Güvenlik', level: 'warn', detail: 'Yalnızca bir cihazla giriş yapılabiliyor. O cihaz kaybolursa yalnızca kurtarma kodlarıyla girebilirsiniz; ikinci bir cihaz (ör. bilgisayar) ekleyin.', action: { label: 'Cihaz ekle', route: '/esitleme' } });
    else out.push({ id: 'security', title: 'Güvenlik', level: 'ok', detail: `${sec.passkeys} cihazla giriş yapılabiliyor; ${sec.recoveryLeft} kurtarma kodu var.` });
  }

  // Son hatalar
  if (s) {
    const recent = s.errors.filter((e) => i.now - e.at < DAY);
    if (recent.length > 0) out.push({ id: 'errors', title: 'Uygulama hataları', level: 'info', detail: `Son 24 saatte ${recent.length} hata kaydedildi (aşağıda). Çoğu geçicidir; aynı hata tekrarlanıyorsa durum raporunu geliştiriciye iletin.` });
  }

  return out;
}

const ORDER: Record<HealthLevel, number> = { error: 0, warn: 1, info: 2, ok: 3 };
export const sortChecks = (c: HealthCheck[]) => [...c].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
export const problems = (c: HealthCheck[]) => c.filter((x) => x.level === 'error' || x.level === 'warn');

/** Hata metninden anahtar/parola benzeri değerleri çıkarır (hata kaydı ve durum raporu için). */
export function scrub(text: string): string {
  return text
    .replace(/EAA[A-Za-z0-9]{20,}/g, '***')
    .replace(/\bAQ[A-Za-z0-9_-]{30,}/g, '***')
    .replace(/\b(sk|gsk|key|AIza)[-_A-Za-z0-9]{16,}/g, '***')
    .replace(/((?:access_token|key|token|secret|password|api_key)=)[^&\s"']+/gi, '$1***')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{10,}/g, '$1***');
}

/** Geliştiriciye iletilebilecek düz metin rapor (gizli değer içermez). */
export function healthReport(checks: HealthCheck[], s: ServerHealth | null, now: number): string {
  const icon: Record<HealthLevel, string> = { ok: '✓', info: '·', warn: '!', error: '✗' };
  const lines = [`Agently durum raporu · ${new Date(now).toLocaleString('tr-TR')}`, s?.release ? `Web sürümü: ${s.release}` : '', ''];
  for (const c of sortChecks(checks)) lines.push(`${icon[c.level]} ${c.title}: ${c.detail}`);
  if (s && s.errors.length > 0) {
    lines.push('', 'Son hatalar:');
    for (const e of s.errors.slice(0, 10)) lines.push(`- ${new Date(e.at).toLocaleString('tr-TR')} [${e.device ?? ''}${e.place ? ' · ' + e.place : ''}] ${e.message}`);
  }
  return scrub(lines.filter((l, i) => l !== '' || i > 1).join('\n'));
}
