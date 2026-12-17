/**
 * Giriş güvenliği uyarıları (WEO panelindeki gibi): yeni cihazdan giriş, kurtarma kodu kullanımı,
 * telefon bağlanması, yeni passkey ve art arda başarısız denemeler → anlık bildirim + e-posta.
 * Cihaz yalnızca tarayıcı/işletim sistemi türüyle tanınır; IP saklanmaz (güvenlik kaydındaki hariç).
 */
import { getMeta, setMeta } from './automation';
import { deviceLabel } from './device';
import { sendMail } from './mail';
import { notifyAll } from './push';
import { clientIp, HOUR, now, sha256Hex, userAgent, type Env } from './util';

const FAILURES = ['login_failed', 'recovery_failed', 'setup_failed', 'move_failed', 'pair_failed', 'register_failed', 'access_denied'];
const FAIL_LIMIT = 5;

const trTime = (t: number) => {
  const d = new Date(t + 3 * HOUR).toISOString();
  return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)} ${d.slice(11, 13)}.${d.slice(14, 16)}`;
};

async function alert(env: Env, title: string, text: string): Promise<void> {
  const origin = env.PUBLIC_ORIGIN ?? '';
  await Promise.allSettled([
    notifyAll(env, origin, { title, body: text.split('\n')[0], url: '/esitleme', tag: 'guvenlik' }),
    sendMail(env, `Agently güvenlik: ${title}`, `${text}\n\nGüvenlik kaydı ve cihazlar: ${origin}/esitleme\nBu siz değilseniz: Web ve eşitleme > "Diğer tüm cihazlardan çıkış" yapın ve tanımadığınız passkey'i silin.`),
  ]);
}

/** Yeni cihaz mı? İlk girişte uyarı yok; daha önce başka cihaz varsa ve bu tür ilk kez görülüyorsa true. */
export async function rememberDevice(env: Env, ua: string): Promise<{ isNew: boolean; label: string }> {
  const label = deviceLabel(ua);
  const hash = await sha256Hex('dev:' + label);
  const t = now();
  const row = await env.DB.prepare('UPDATE known_devices SET last_seen = ? WHERE hash = ? RETURNING hash').bind(t, hash).first();
  if (row) return { isNew: false, label };
  const any = await env.DB.prepare('SELECT COUNT(*) AS n FROM known_devices').first<{ n: number }>();
  await env.DB.prepare('INSERT OR IGNORE INTO known_devices (hash, label, first_seen, last_seen) VALUES (?, ?, ?, ?)').bind(hash, label, t, t).run();
  return { isNew: (any?.n ?? 0) > 0, label };
}

/** Güvenlik kaydına yazılan her olaydan sonra çağrılır. Hata uygulamayı etkilemez. */
export async function securityEvent(env: Env, req: Request | null, event: string, detail?: string): Promise<void> {
  const ua = req ? userAgent(req) : '';
  const where = req ? `${deviceLabel(ua)}, IP ${clientIp(req)}${req.headers.get('CF-IPCountry') ? ` (${req.headers.get('CF-IPCountry')})` : ''}` : '';
  const at = trTime(now());
  if (event === 'login' || event === 'setup_done') {
    if (!req) return;
    const d = await rememberDevice(env, ua);
    if (d.isNew && event === 'login') await alert(env, 'Yeni cihazdan giriş', `Daha önce görülmemiş bir cihazdan (${where}) Agently'ye giriş yapıldı${detail ? `, passkey: ${detail}` : ''}. Zaman: ${at}.`);
    return;
  }
  if (event === 'recovery_used') return alert(env, 'Kurtarma kodu kullanıldı', `Bir kurtarma kodu kullanıldı (${where}). Zaman: ${at}. Bu siz değilseniz hemen yeni kurtarma kodları oluşturun.`);
  if (event === 'passkey_added') return alert(env, 'Yeni passkey eklendi', `"${detail ?? 'Passkey'}" adlı yeni bir giriş anahtarı eklendi (${where}). Zaman: ${at}.`);
  if (event === 'device_paired') return alert(env, 'Telefon bağlandı', `"${detail ?? 'Telefon'}" eşleştirme koduyla bağlandı (${where}). Zaman: ${at}.`);
  if (event === 'move_claimed') return alert(env, 'Yeni adres için cihaz kaydı', `Eski adresten yeni adrese geçiş yapıldı (${where}). Zaman: ${at}.`);
  if (FAILURES.includes(event)) {
    const since = now() - HOUR;
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE at > ? AND event IN (${FAILURES.map(() => '?').join(',')})`).bind(since, ...FAILURES).first<{ n: number }>();
    if ((n?.n ?? 0) < FAIL_LIMIT) return;
    const last = (await getMeta<number>(env, 'alert_failures')) ?? 0;
    if (now() - last < HOUR) return;
    await setMeta(env, 'alert_failures', now());
    return alert(env, 'Art arda başarısız giriş denemeleri', `Son bir saatte ${n?.n} başarısız giriş/kod denemesi oldu. Sonuncusu: ${at} (${where}). Denemeler hız sınırıyla durduruluyor.`);
  }
}
