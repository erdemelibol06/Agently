import { serverFetch } from './server';

/** Web: oturum açıkken yeni passkey kaydı (ör. telefonu ya da ikinci bilgisayarı ekleme). */
const b2u = (b: ArrayBuffer) => {
  let s = '';
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const u2b = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const o = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
  return o.buffer;
};

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await serverFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? `Hata (${r.status})`);
  return j;
}

export async function addPasskey(name: string): Promise<void> {
  type Opts = { challengeId: string; mode: string; options: Record<string, any> };
  const { challengeId, mode, options: o } = await post<Opts>('/auth/register/begin', {});
  const publicKey = {
    ...o,
    challenge: u2b(o.challenge),
    user: { ...o.user, id: u2b(o.user.id) },
    excludeCredentials: (o.excludeCredentials ?? []).map((c: { id: string }) => ({ ...c, id: u2b(c.id) })),
  } as PublicKeyCredentialCreationOptions;
  let cred: PublicKeyCredential;
  try {
    cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential;
  } catch (e) {
    throw new Error(e instanceof Error && e.name === 'NotAllowedError' ? 'İşlem iptal edildi ya da süre doldu.' : 'Passkey oluşturulamadı.');
  }
  const r = cred.response as AuthenticatorAttestationResponse;
  await post('/auth/register/finish', {
    mode,
    challengeId,
    name,
    response: {
      id: cred.id,
      rawId: b2u(cred.rawId),
      type: cred.type,
      clientExtensionResults: cred.getClientExtensionResults(),
      response: { clientDataJSON: b2u(r.clientDataJSON), attestationObject: b2u(r.attestationObject), transports: r.getTransports?.() ?? [] },
    },
  });
}

export const account = {
  get: () => post<AccountInfo>('/auth/account', {}),
  deletePasskey: (id: string) => post('/auth/passkey/delete', { id }),
  revoke: (id: string) => post('/auth/session/revoke', { id }),
  logoutAll: () => post('/auth/logout-all', {}),
  logout: () => post('/auth/logout', {}),
  newRecoveryCodes: () => post<{ recoveryCodes: string[] }>('/auth/recovery/regenerate', {}),
  pairCode: (name: string) => post<{ code: string; expiresInSec: number; host?: string }>('/auth/pair/create', { name }),
};

export interface AccountInfo {
  credentials: { id: string; name: string; created_at: number; last_used_at: number | null }[];
  sessions: { id: string; kind: 'web' | 'device' | 'recovery'; name: string | null; created_at: number; last_seen_at: number; ip: string | null; ua: string | null; current: boolean }[];
  recoveryCodesLeft: number;
  log: { at: number; event: string; ip: string | null; detail: string | null }[];
}
