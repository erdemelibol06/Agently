import type { SQLiteDatabase } from 'expo-sqlite';
import type { GalleryItem } from '@/db/galleryRepository';
import { getProfile, getSetting } from '@/db/repositories';
import { generateText } from '@/features/ai/aiService';
import { saveToGallery } from '@/features/gallery/galleryService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { makeVideoThumb, mediaUri, newMediaFile } from '@/lib/media';
import { parseVoice, VOICE_NAMES, VOICE_SETTING, type VoiceChoice } from '@/lib/voiceover';
import { dubVideo, isVideoRenderAvailable, videoDuration } from '../../../modules/agently-video';
import { geminiKey, speak } from './tts';
import { render3d, SCENE_MARK, sceneByKey } from './video3d.web';

/** Galeri'de "Ses ekle": web'de, video kayıtları için. */
export const canAddVoice = (item: Pick<GalleryItem, 'kind'>): boolean => item.kind === 'video' && isVideoRenderAvailable();

const WORDS_PER_SEC = 2.1;

/** Konuya ve süreye uygun kısa Türkçe seslendirme metni (yapay zekâ; olmazsa hazır kalıp). */
async function narrationFor(db: SQLiteDatabase, topic: string, seconds: number, agency: string): Promise<string> {
  const words = Math.max(8, Math.floor((seconds - 1.2) * WORDS_PER_SEC));
  const lead = /[.!?…]$/.test(topic) ? topic : `${topic}.`;
  const fallback = agency ? `${lead} Detaylı bilgi için ${agency} ile iletişime geçebilirsiniz.` : `${lead} Detaylı bilgi için bize ulaşabilirsiniz.`;
  const r = await generateText(db, {
    system:
      'Bir sigorta acentesinin sosyal medya videosu için Türkçe seslendirme metni yazarsın. Sade, sıcak, güven veren bir dil kullan. ' +
      '"en ucuz", "kesin ödeme", "garanti" gibi ifadeler ve fiyat vaadi kullanma. Yalnızca okunacak metni yaz; başlık, tırnak, emoji, sahne notu yazma.',
    user: `Konu: ${topic}\nVideo ${Math.round(seconds)} saniye. En fazla ${words} kelimelik, tek paragraf bir seslendirme yaz.${agency ? ` Son cümlede "${agency}" adını an.` : ''}`,
    maxTokens: 400,
  }).catch(() => null);
  let text = r && r.ok ? r.value.text.replace(/["“”*#]/g, '').replace(/\s+/g, ' ').trim() : '';
  if (!text || findBannedPhrases(text).length > 0) text = fallback;
  // Çok uzunsa cümle sınırında kısaltılır.
  const parts = text.split(/(?<=[.!?…])\s+/);
  let out = '';
  for (const p of parts) {
    const next = out ? `${out} ${p}` : p;
    if (next.split(/\s+/).length > words * 1.15 && out) break;
    out = next;
  }
  return out || fallback;
}

/**
 * Galerideki videoya seslendirme ekler ve sesli hâlini yeni bir galeri kaydı olarak kaydeder (asıl video kalır).
 * 3D sahne videoları seslendirmeyle yeniden çizilir (duraklar cümle bitene kadar bekler); diğer videolarda konuya
 * uygun kısa bir metin yazılıp videonun üstüne okunur.
 */
export async function addVoiceToGalleryVideo(db: SQLiteDatabase, item: GalleryItem, onStatus: (s: string) => void): Promise<{ id: number | null; note: string | null }> {
  if (item.kind !== 'video') throw new Error('Ses yalnızca videolara eklenir.');
  const setting = parseVoice(await getSetting(db, VOICE_SETTING).catch(() => null));
  const voice: Exclude<VoiceChoice, 'kapali'> = setting === 'erkek' ? 'erkek' : 'kadin';
  const key = await geminiKey();
  if (!key) throw new Error('Seslendirme için Gemini anahtarı gerekli: Ayarlar > Yapay zekâ modelleri > Gemini.');
  const topic = (item.topic ?? '').trim() || 'Sigortanız hakkında kısa bilgi';

  const scene = item.prompt?.startsWith(SCENE_MARK) ? sceneByKey(item.prompt.slice(SCENE_MARK.length)) : null;
  if (scene) {
    const r = await render3d(db, scene, onStatus, voice);
    if (!r.voiced) throw new Error(r.note ?? 'Seslendirme yapılamadı.');
    const id = await saveToGallery(db, { fileName: r.fileName, kind: 'video', thumbFile: r.thumbFile, origin: 'generated', topic: `${topic} (sesli)`, providerName: '3D video', prompt: item.prompt });
    return { id, note: r.note };
  }

  const profile = await getProfile(db).catch(() => null);
  onStatus('Seslendirme metni yazılıyor…');
  const seconds = await videoDuration(mediaUri(item.fileName));
  // Süre okunamazsa (sonsuz/0) metin ve ses boşa üretilmesin; yeniden kodlama da bu videoda yapılamaz.
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('Video süresi okunamadı; bu videoya ses eklenemiyor.');
  const text = await narrationFor(db, topic, seconds, (profile?.title ?? '').trim());
  onStatus('Seslendirme hazırlanıyor…');
  const { samples, rate } = await speak(text, VOICE_NAMES[voice], key);
  // Ses yarım saniye sonra başlar.
  const lead = Math.round(rate * 0.4);
  const track = new Float32Array(lead + samples.length);
  track.set(samples, lead);
  onStatus('Ses videoya ekleniyor (video kare kare okunuyor; bu ekranda kalın)…');
  const out = newMediaFile('vid', 'mp4');
  let note = null as string | null;
  await dubVideo(mediaUri(item.fileName), { samples: track, rate }, out.uri, (ok, codec) => {
    if (!ok) note = 'Bu tarayıcı sesi videoya ekleyemedi.';
    else if (codec === 'opus') note = 'Bu tarayıcı sesi Opus biçiminde yazdı; Instagram bu videoyu kabul etmeyebilir. Sorun olursa iPhone\'da Safari\'den ya da Windows/Mac\'te Chrome\'dan yeniden deneyin.';
  });
  if (note?.startsWith('Bu tarayıcı sesi videoya')) throw new Error(note);
  const thumbFile = item.thumbFile ?? (await makeVideoThumb(out.name, 1).catch(() => null));
  const id = await saveToGallery(db, { fileName: out.name, kind: 'video', thumbFile, origin: 'generated', topic: `${topic} (sesli)`, providerName: item.providerName });
  return { id, note };
}
