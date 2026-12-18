import type { SQLiteDatabase } from 'expo-sqlite';
import { getPost, updatePost } from '@/db/contentRepository';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { captionOf } from '@/lib/caption';
import { getCaptionContact } from '@/features/content/captionContact';
import { readMediaBytes } from '@/lib/media';
import { dedupeFiles } from '@/features/media/dedupeImages';
import { linkedinCommentary, linkedinErrorText, linkedinPostUrl, linkedinVersion } from '@/lib/social/linkedin';
import { getLinkedInConnection, linkedInToken } from './accountsService';
import { isStoryDay } from '@/lib/weeklyStories';

/**
 * LinkedIn tek dokunuşla yayın (sunucusuz, ücretsiz "Share on LinkedIn" izni): görsel LinkedIn'e yüklenir,
 * gönderi kişisel profilde yayınlanır. LinkedIn planlı paylaşım sunmadığı için Instagram'daki gibi
 * paylaşım saatindeki bildirime dokununca yapılır.
 */

const API = 'https://api.linkedin.com/rest';
const MAX_IMAGES = 20;

export type LiStep = 'upload' | 'publish';
export const LI_STEP_LABELS: Record<LiStep, string> = { upload: "Görsel LinkedIn'e yükleniyor", publish: 'Yayınlanıyor' };

export type LiResult = { ok: true; url: string | null } | { ok: false; message: string };

class LiError extends Error {}

/** Paylaşım saatindeki bildirime dokununca LinkedIn'de yayınlanacak mı (yalnızca görsel içerikler)? */
export async function linkedinOneTap(db: SQLiteDatabase, p: { kind: string }): Promise<boolean> {
  const c = await getLinkedInConnection(db);
  return !!c?.sub && c.auto !== false && p.kind !== 'video';
}

/** LinkedIn REST çağrısı. Sürüm kabul edilmezse bir önceki aylık sürümle yeniden dener. */
async function rest(path: string, token: string, body: unknown): Promise<Response> {
  let last: Response | null = null;
  for (let back = 1; back <= 4; back++) {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'LinkedIn-Version': linkedinVersion(new Date(), back),
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new LiError("LinkedIn'e bağlanılamadı. İnternet bağlantınızı kontrol edin.");
    }
    if (res.ok) return res;
    const json = await res.clone().json().catch(() => null);
    const versionProblem = res.status === 426 || /version/i.test(JSON.stringify(json ?? ''));
    if (!versionProblem) throw new LiError(linkedinErrorText(res.status, json));
    last = res;
  }
  throw new LiError(linkedinErrorText(last?.status ?? 0, null));
}

async function uploadImage(token: string, owner: string, file: string): Promise<string> {
  const res = await rest('/images?action=initializeUpload', token, { initializeUploadRequest: { owner } });
  const json = (await res.json()) as { value?: { uploadUrl?: string; image?: string } };
  const url = json.value?.uploadUrl;
  const image = json.value?.image;
  if (!url || !image) throw new LiError('LinkedIn görsel yükleme adresi vermedi.');
  const bytes = await readMediaBytes(file);
  let put: Response;
  try {
    put = await fetch(url, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: bytes as unknown as BodyInit });
  } catch {
    throw new LiError('Görsel LinkedIn\'e yüklenemedi. İnternet bağlantınızı kontrol edin.');
  }
  if (!put.ok) throw new LiError(`Görsel LinkedIn'e yüklenemedi (kod ${put.status}).`);
  return image;
}

const inFlight = new Set<number>();

/** LinkedIn'de yayınlar (tek görsel ya da çok sayfalı). Aynı içerik iki kez yayınlanmaz; başarılıysa içerik "Paylaşıldı" olur. */
export async function publishLinkedIn(db: SQLiteDatabase, postId: number, onStep?: (s: LiStep) => void): Promise<LiResult> {
  if (inFlight.has(postId)) return { ok: false, message: 'Bu içerik şu anda yayınlanıyor.' };
  inFlight.add(postId);
  try {
    const p = await getPost(db, postId);
    if (!p) return { ok: false, message: 'İçerik bulunamadı.' };
    if (p.liStatus === 'published') return { ok: true, url: p.liUrl };
    if (isStoryDay(p.dayId)) return { ok: false, message: "Bu içerik yalnızca hikâye olarak paylaşılır; LinkedIn'e gönderilmez." };
    const conn = await getLinkedInConnection(db);
    const token = await linkedInToken();
    if (!conn?.sub || !token) return { ok: false, message: 'LinkedIn bağlı değil. Ayarlar > Sosyal medya hesapları > LinkedIn bölümünden bağlayın.' };
    if (p.kind === 'video') return { ok: false, message: "Videolar şimdilik LinkedIn'de elle paylaşılır: Paylaş'a basın." };
    const caption = captionOf(p, await getCaptionContact(db));
    const banned = findBannedPhrases(caption);
    if (banned.length > 0) return { ok: false, message: `Metinde kullanılmaması gereken ifade var: ${banned.join(', ')}. Metni düzeltin.` };

    // Sunucu bu içeriği saatinde zaten yayınladıysa (ya da şu an yayınlıyorsa) ikinci kez paylaşılmaz.
    const { claimLinkedIn } = await import('@/features/sync/linkedinQueue');
    if ((await claimLinkedIn(db, p)) === 'server') {
      const fresh = await getPost(db, p.id);
      if (fresh?.liStatus === 'published') return { ok: true, url: fresh.liUrl };
      return { ok: false, message: "Bu içerik sunucu tarafından LinkedIn'de yayınlanıyor. Birkaç dakika sonra durumu yeniden kontrol edin." };
    }
    await updatePost(db, p.id, { liStatus: 'publishing', liError: null });
    const owner = `urn:li:person:${conn.sub}`;
    onStep?.('upload');
    const files = (await dedupeFiles(p.slides.length > 1 ? p.slides : [p.fileName])).keep.slice(0, MAX_IMAGES);
    const images: string[] = [];
    for (const f of files) images.push(await uploadImage(token, owner, f));

    onStep?.('publish');
    const content = images.length > 1 ? { multiImage: { images: images.map((id) => ({ id, altText: p.name })) } } : { media: { id: images[0], altText: p.name } };
    const res = await rest('/posts', token, {
      author: owner,
      commentary: linkedinCommentary(caption),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content,
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    });
    const urn = res.headers.get('x-restli-id');
    const url = urn ? linkedinPostUrl(urn) : null;
    await updatePost(db, p.id, { liStatus: 'published', liError: null, liUrl: url, status: 'shared', sharedAt: p.sharedAt ?? new Date().toISOString(), liAt: new Date().toISOString() });
    return { ok: true, url };
  } catch (e) {
    const message = (e as Error).message || 'LinkedIn paylaşımı başarısız.';
    await updatePost(db, postId, { liStatus: 'error', liError: message }).catch(() => {});
    return { ok: false, message };
  } finally {
    inFlight.delete(postId);
  }
}
