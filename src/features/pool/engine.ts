import type { SQLiteDatabase } from 'expo-sqlite';
import {
  addPoolItem,
  getAllPoolItems,
  getPoolDays,
  getRejectedUrls,
  purgePast,
  markChecked,
  rejectUrl,
  setPoolDayStatus,
} from '@/db/poolRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { getAllPoolTexts } from '@/db/contentRepository';
import { generateImage, loadAiState } from '@/features/ai/aiService';
import { ensureText } from '@/features/content/contentService';
import { recordImageVerdict } from '@/db/aiRepository';
import { topicGroupOf } from '@/lib/ai/smartOrder';
import { backfillGallery, saveToGallery } from '@/features/gallery/galleryService';
import { dayContextOf, prepareImageBrief } from '@/features/ai/samples';
import { checkRelevance, visionCheckers } from '@/features/ai/vision';
import { loadOccurrences } from '@/features/calendar/occurrences';
import { stockAvoidTerms } from '@/lib/ai/prompts';
import { getAlbumPhotos, getAlbums } from '@/db/repositories';
import { deleteMedia, importFile, mediaUri } from '@/lib/media';

const STOCK_PROVIDERS = ['pexels', 'pixabay'];
const foldName = (s: string) =>
  s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c] ?? c);
import { todayIso, type Occurrence } from '@/lib/calendar/engine';
import { ALTERNATIVES, keyOf, planJobs, PRODUCTION_DAYS } from '@/lib/pool/plan';

/** Bir alternatif için en fazla kaç görsel denenir (denetimden geçemeyenler elenir). */
const TRIES_PER_ALTERNATIVE = 3;
/** Bir gün için en fazla kaç görsel denetlenir; hepsi elenirse o gün görselsiz kalır. */
const MAX_CHECKS_PER_DAY = 7;
/** Denetleyiciye ulaşılamazsa bekleme süresi. */
const CHECK_RETRY_MS = 20 * 60_000;

/**
 * Görsel üretim kuyruğu. Uygulama açıkken önümüzdeki 30 günün özel günleri için sırayla
 * 3'er alternatif üretir. Kota biterse durur, kota yenilenince kendiliğinden devam eder.
 */

export type EnginePhase = 'idle' | 'running' | 'quota' | 'no-keys' | 'error' | 'paused';

export interface EngineState {
  phase: EnginePhase;
  /** Kullanıcı üretimi başlattı mı (kalıcı). */
  auto: boolean;
  /** Şu an üretilen gün anahtarı (dayId@start). */
  currentKey: string | null;
  /** Bu turda tamamlanan / toplam gün. */
  done: number;
  total: number;
  /** Önümüzdeki 30 günde üretim bekleyen gün sayısı. */
  remaining: number;
  /** Kota/hata sonrası yeniden deneme zamanı (ISO). */
  resumeAt: string | null;
  message: string | null;
  /** Havuz her değiştiğinde artar; ekranlar buna göre yeniden yükler. */
  version: number;
}

const AUTO_KEY = 'pool_auto';
const ERROR_RETRY_MS = 5 * 60_000;

export class PoolEngine {
  private state: EngineState = {
    phase: 'idle',
    auto: false,
    currentKey: null,
    done: 0,
    total: 0,
    remaining: 0,
    resumeAt: null,
    message: null,
    version: 0,
  };
  private listeners = new Set<() => void>();
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private priority: string | null = null;
  /** Aynı gün için üst üste "hiçbiri yanıt veremedi" sayısı. */
  private failures = new Map<string, number>();

  constructor(private db: SQLiteDatabase) {}

  getState = () => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private set(patch: Partial<EngineState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Havuz dışarıdan değiştiğinde (seçim, kaldırma, dışarıdan ekleme) ekranları tazeler. */
  touch() {
    this.set({ version: this.state.version + 1 });
    this.refreshRemaining();
  }

  async init() {
    const auto = (await getSetting(this.db, AUTO_KEY)) === 'on';
    this.set({ auto });
    await this.refreshRemaining();
    if (auto) this.run();
  }

  async start(priorityKey?: string) {
    if (priorityKey) this.priority = priorityKey;
    await setSetting(this.db, AUTO_KEY, 'on');
    this.set({ auto: true });
    this.clearTimer();
    this.run();
  }

  async pause() {
    await setSetting(this.db, AUTO_KEY, 'off');
    this.clearTimer();
    this.set({ auto: false, phase: this.running ? this.state.phase : 'paused', resumeAt: null });
  }

  /** Uygulama öne geldiğinde: bekleme süresi dolduysa devam et. */
  resumeIfDue() {
    if (!this.state.auto || this.running) return;
    const due = !this.state.resumeAt || new Date(this.state.resumeAt).getTime() <= Date.now();
    if (due) this.run();
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(at: Date) {
    this.clearTimer();
    const ms = Math.max(30_000, at.getTime() - Date.now());
    // Uzun beklemelerde de en geç 30 dakikada bir kontrol edilir.
    this.timer = setTimeout(() => this.resumeIfDue(), Math.min(ms, 30 * 60_000));
  }

  private async occurrences(): Promise<Occurrence[]> {
    return loadOccurrences(this.db, todayIso(), PRODUCTION_DAYS);
  }

  private async jobs() {
    const [occ, days, items] = await Promise.all([this.occurrences(), getPoolDays(this.db), getAllPoolItems(this.db)]);
    return planJobs(occ, days, items, this.priority);
  }

  async refreshRemaining() {
    const jobs = await this.jobs();
    this.set({ remaining: jobs.length });
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    this.clearTimer();
    try {
      // Galeri öncesinden kalan Havuz görselleri, silinmeden önce bir kez Galeri'ye aktarılır.
      await backfillGallery(this.db).catch(() => {});
      (await purgePast(this.db, todayIso())).forEach(deleteMedia);
      const agencyName = (await getProfile(this.db).catch(() => null))?.title || undefined;
      let jobs = await this.jobs();
      this.set({ phase: 'running', done: 0, total: jobs.length, remaining: jobs.length, resumeAt: null, message: null });

      while (this.state.auto && jobs.length > 0) {
        const job = jobs[0];
        const o = job.occurrence;
        const key = keyOf(o.dayId, o.start);
        this.set({ currentKey: key });
        const ctx = dayContextOf(o, agencyName);
        let skipped = false;
        let noBrief = false;
        let rejectedCount = 0;
        let checks = 0;
        // Sizin sıranız korunur: bir model ancak aynı günde iki görseli elenirse o gün için sona alınır.
        const rejectionsBy = new Map<string, number>();
        let demoted: string | null = null;
        const topic = { name: o.name, description: ctx.description, category: ctx.category, solemn: ctx.solemn };

        // Görsel denetimi yapılamıyorsa hiç görsel üretilmez: denetlenmemiş (olası alakasız) görsel Havuz'a girmez.
        const checkers = await visionCheckers(this.db);
        if (checkers.length === 0) {
          this.set({ phase: 'no-keys', currentKey: null, message: 'Görseller konuyla uyumu denetlenerek ekleniyor. Bunun için Ayarlar > Yapay zekâ modelleri bölümünde Google Gemini anahtarı girin.' });
          return;
        }

        for (const style of job.styles) {
          if (!this.state.auto) break;
          const [items, rejected] = await Promise.all([getAllPoolItems(this.db), getRejectedUrls(this.db)]);
          const used = items.map((i) => i.sourceUrl).filter((u): u is string => !!u);
          // Atatürk ve milli günlerde ilk alternatif, varsa acentenin kendi albümünden gerçek fotoğraftır.
          if (style === job.styles[0] && ctx.visual?.album && (await this.addAlbumPhoto(o, ctx.visual.album, [...used, ...rejected]))) {
            this.set({ version: this.state.version + 1 });
            continue;
          }

          // Her alternatif için en fazla TRIES_PER_ALTERNATIVE deneme; her denemede farklı sahne ve elenen sağlayıcı sona.
          for (let attempt = 0; attempt < TRIES_PER_ALTERNATIVE && checks < MAX_CHECKS_PER_DAY; attempt++) {
            if (!this.state.auto) break;
            const variant = style + attempt * ALTERNATIVES;
            const brief = await prepareImageBrief(this.db, ctx, variant, true);
            if (!brief) {
              noBrief = true;
              break;
            }
            const excluded = [...used, ...(await getRejectedUrls(this.db))];
            const r = await generateImage(this.db, {
              prompt: brief.imagePrompt,
              stockQuery: brief.stockQuery,
              avoid: stockAvoidTerms(ctx),
              excludeUrls: excluded,
            }, { demote: demoted ?? job.avoidProvider, topicGroup: topicGroupOf(o.category) });
            if (!r.ok) {
              // Aynı gün iki kez hiçbir hizmetten görsel alamazsa (ör. içerik filtresi) atlanır; kuyruk takılmaz.
              const n = (this.failures.get(key) ?? 0) + 1;
              this.failures.set(key, n);
              if (r.reason === 'all-failed' && n >= 2) {
                skipped = true;
                break;
              }
              await this.stopFor(r.reason);
              return;
            }
            this.failures.delete(key);
            const provider = r.used;
            const isStock = STOCK_PROVIDERS.includes(provider.providerId);
            const sourceUrl = r.value.attribution?.sourceUrl ?? null;

            checks++;
            const verdict = await checkRelevance(this.db, r.value.fileName, { ...topic, scene: brief.scene }, checkers);
            if (verdict.status === 'unavailable') {
              deleteMedia(r.value.fileName);
              const at = new Date(Date.now() + CHECK_RETRY_MS);
              this.set({ phase: 'error', currentKey: null, resumeAt: at.toISOString(), message: `${verdict.message} Bir süre sonra yeniden denenecek.` });
              this.schedule(at);
              return;
            }
            await recordImageVerdict(this.db, provider.providerId, topicGroupOf(o.category), verdict.status === 'accepted').catch(() => {});
            if (verdict.status === 'rejected') {
              // Ücret/kota harcanmış görsel kaybolmasın: Galeri'ye "konuya uymadı" notuyla kaydedilir, başka konuda kullanılabilir.
              await saveToGallery(this.db, {
                fileName: r.value.fileName,
                origin: 'generated',
                topic: o.name,
                providerName: provider.providerName,
                author: r.value.attribution?.author ?? null,
                sourceUrl,
                note: verdict.verdict.reason || 'Konuya uymadı',
                prompt: isStock ? `Stok araması: ${brief.stockQuery}` : brief.imagePrompt,
              });
              deleteMedia(r.value.fileName);
              if (sourceUrl) await rejectUrl(this.db, sourceUrl);
              const nRej = (rejectionsBy.get(provider.providerId) ?? 0) + 1;
              rejectionsBy.set(provider.providerId, nRej);
              if (nRej >= 2) demoted = provider.providerId;
              rejectedCount++;
              continue;
            }
            const newId = await addPoolItem(this.db, {
              dayId: o.dayId,
              occStart: o.start,
              fileName: r.value.fileName,
              source: isStock ? 'stock' : 'ai',
              providerId: provider.providerId,
              providerName: provider.providerName,
              style: isStock ? null : style,
              author: r.value.attribution?.author ?? null,
              sourceUrl,
            });
            await markChecked(this.db, newId);
            await saveToGallery(this.db, {
              fileName: r.value.fileName,
              origin: 'generated',
              topic: o.name,
              providerName: provider.providerName,
              author: r.value.attribution?.author ?? null,
              sourceUrl,
              ref: `pool:${newId}`,
              prompt: isStock ? `Stok araması: ${brief.stockQuery}` : brief.imagePrompt,
            });
            this.set({ version: this.state.version + 1 });
            break;
          }
          if (skipped || noBrief || checks >= MAX_CHECKS_PER_DAY) break;
        }
        if (!this.state.auto) break;
        if (skipped) this.failures.delete(key);
        await this.safeText(o);

        const hasImage = (await getAllPoolItems(this.db)).some((i) => i.dayId === o.dayId && i.occStart === o.start);
        const imageNote = hasImage ? null : noBrief ? 'no-brief' : skipped ? 'failed' : `no-match:${rejectedCount}`;
        await setPoolDayStatus(this.db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'done', imageNote });
        if (this.priority === key) this.priority = null;
        jobs = await this.jobs();
        this.set({ done: this.state.done + 1, remaining: jobs.length, total: Math.max(this.state.total, this.state.done + 1 + jobs.length), version: this.state.version + 1 });
      }

      if (this.state.auto) await this.backfillTexts();
      this.set({ phase: this.state.auto ? 'idle' : 'paused', currentKey: null });
    } catch (e) {
      this.set({ phase: 'error', currentKey: null, message: e instanceof Error ? e.message : String(e) });
      this.schedule(new Date(Date.now() + ERROR_RETRY_MS));
    } finally {
      this.running = false;
    }
  }

  /** Adı albüm anahtarını içeren albümden (ör. "Atatürk ve Milli Günler") henüz kullanılmamış bir fotoğraf ekler. */
  private async addAlbumPhoto(o: Occurrence, key: string, exclude: string[]): Promise<boolean> {
    const album = (await getAlbums(this.db)).find((a) => foldName(a.name).includes(key));
    if (!album) return false;
    const photos = (await getAlbumPhotos(this.db, album.id)).filter((p) => !exclude.includes(`album:${p.id}`));
    if (photos.length === 0) return false;
    const p = photos[Math.floor(Math.random() * photos.length)];
    const ext = p.fileName.includes('.') ? p.fileName.slice(p.fileName.lastIndexOf('.') + 1) : 'jpg';
    const fileName = await importFile(mediaUri(p.fileName), 'alb', ext);
    await addPoolItem(this.db, {
      dayId: o.dayId,
      occStart: o.start,
      fileName,
      source: 'album',
      providerId: null,
      providerName: album.name,
      style: null,
      author: null,
      sourceUrl: `album:${p.id}`,
    });
    return true;
  }

  /** Metin hizmeti yoksa ya da hata verirse görsel üretimi durmaz. */
  private async safeText(o: Occurrence) {
    try {
      await ensureText(this.db, o);
      this.set({ version: this.state.version + 1 });
    } catch {
      // Metin sonra Havuz'dan "Metni üret" ile yazılabilir.
    }
  }

  /** Görseli olup metni olmayan günler (ör. önceki sürümde üretilenler) için metin yazar. */
  private async backfillTexts() {
    const [occ, items, texts] = await Promise.all([this.occurrences(), getAllPoolItems(this.db), getAllPoolTexts(this.db)]);
    const hasText = new Set(texts.map((t) => keyOf(t.dayId, t.occStart)));
    for (const o of occ) {
      if (!this.state.auto) return;
      const k = keyOf(o.dayId, o.start);
      if (hasText.has(k) || !items.some((i) => i.dayId === o.dayId && i.occStart === o.start)) continue;
      await this.safeText(o);
    }
  }

  private async stopFor(reason: 'no-provider' | 'all-exhausted' | 'all-failed') {
    if (reason === 'no-provider') {
      this.set({ phase: 'no-keys', currentKey: null, message: 'Açık ve anahtarı girilmiş bir görsel hizmeti yok.' });
      return;
    }
    if (reason === 'all-failed') {
      const at = new Date(Date.now() + ERROR_RETRY_MS);
      this.set({ phase: 'error', currentKey: null, resumeAt: at.toISOString(), message: 'Görsel hizmetlerine ulaşılamadı. Birkaç dakika sonra yeniden denenecek.' });
      this.schedule(at);
      return;
    }
    // Kota: en erken yenilenen hizmetin saatine kadar bekle.
    const ai = await loadAiState(this.db);
    let earliest: number | null = null;
    for (const id of ai.prefs.order.image) {
      const s = ai.providers[id];
      if (!s?.enabled || !s.configured) continue;
      for (const m of s.models) {
        if (m.model.kind === 'image' && m.availability.status !== 'ok') {
          const t = new Date(m.availability.until).getTime();
          if (earliest === null || t < earliest) earliest = t;
        }
      }
    }
    const at = new Date(earliest ?? Date.now() + 60 * 60_000);
    this.set({ phase: 'quota', currentKey: null, resumeAt: at.toISOString(), message: null });
    this.schedule(at);
  }
}
