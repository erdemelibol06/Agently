import type { SQLiteDatabase } from 'expo-sqlite';
import type { Occurrence } from '@/lib/calendar/engine';
import { VIDEO_MODELS } from '@/lib/videoModels';
import { generateModelVideo, vendorReady } from './videoGenService';
import { addVideoToDay, isVideoRenderAvailable, makeAiVideo, writeVideoScript } from './videoService';
import { has3dVideo, make3dVideo } from './video3d';

/**
 * "Video üret" tek dokunuş: ekran değiştirmeden, ücretsiz yolla video üretip Havuz'da o güne alternatif olarak ekler.
 * Sıra: ürünün 3D sahnesi (web) → senaryo + ücretsiz video modeli (Zhipu anahtarı varsa) → senaryo + ücretsiz
 * görsellerden video. Ücretli modeller burada hiç kullanılmaz (Video hazırla ekranında, ücret sorularak).
 */
/** Dönen metin: video hazırlandı ama kullanıcının bilmesi gereken bir durum var (ör. seslendirme yapılamadı). */
export async function quickVideo(db: SQLiteDatabase, o: Occurrence, onStatus: (s: string) => void): Promise<string | null> {
  if (has3dVideo(o)) return (await make3dVideo(db, o, onStatus)).note;
  onStatus('Senaryo yazılıyor…');
  const { script } = await writeVideoScript(db, o);
  const ready = await vendorReady();
  const free = VIDEO_MODELS.find((m) => m.pricePerSec === 0 && ready[m.vendor]);
  let freeError: string | null = null;
  if (free) {
    onStatus(`Video ücretsiz modelle (${free.name}) üretiliyor; birkaç dakika sürebilir…`);
    try {
      const r = await generateModelVideo(db, free, script, (st) => {
        if (st.phase === 'part' && st.total > 1) onStatus(`Video üretiliyor: sahne ${st.index + 1}/${st.total}…`);
      });
      await addVideoToDay(db, o, r.fileName, r.thumbFile, false, 'generated');
      return null;
    } catch (e) {
      // Ücretsiz modelin kotası/hatası: görsellerden ücretsiz videoya geçilir (yapılabiliyorsa).
      if (!isVideoRenderAvailable()) throw e;
      freeError = (e as Error).message;
    }
  }
  if (!isVideoRenderAvailable()) {
    throw new Error('Bu cihazda ücretsiz video yapılamıyor. Web sürümünde deneyin ya da Ayarlar > Yapay zekâ modellerinden ücretsiz Zhipu anahtarı ekleyin.');
  }
  const made = await makeAiVideo(db, script, (st) =>
    onStatus(st.phase === 'image' ? `Sahne görselleri üretiliyor (${st.index}/${st.total})…` : 'Video birleştiriliyor…'),
  );
  await addVideoToDay(db, o, made.fileName, made.thumbFile, false, 'generated');
  return freeError ? `Ücretsiz video modeli kullanılamadı (${freeError}); video görsellerden hazırlandı.` : null;
}
