/**
 * Uyarı e-postası: Cloudflare Email Routing "send_email" bağlaması (WEO panelindeki yöntem).
 * Üçüncü taraf posta servisi yok; alıcı, Email Routing'de doğrulanmış kutuya yönlenen adrestir.
 */
import { EmailMessage } from 'cloudflare:email';
import { buildMime } from './mime';
import type { Env } from './util';

/** E-posta gönderir; ayarlı değilse ya da gönderilemezse false (uyarı bildirimi yine gider). */
export async function sendMail(env: Env, subject: string, text: string): Promise<boolean> {
  if (!env.SEND_EMAIL || !env.ALERT_MAIL_TO || !env.ALERT_MAIL_FROM) return false;
  try {
    const raw = buildMime({ from: env.ALERT_MAIL_FROM, to: env.ALERT_MAIL_TO, subject, text }, new Date(), crypto.randomUUID());
    await env.SEND_EMAIL.send(new EmailMessage(env.ALERT_MAIL_FROM, env.ALERT_MAIL_TO, raw));
    return true;
  } catch {
    return false;
  }
}
