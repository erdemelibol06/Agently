import type { SQLiteDatabase } from 'expo-sqlite';

/** Paylaşım metni (gün bazında; üç alternatif aynı metni kullanır). */
export interface PoolText {
  dayId: string;
  occStart: string;
  body: string;
  hashtags: string;
  /** Görsel başlığı; null ise günün varsayılan başlığı. */
  title: string | null;
  subtitle: string | null;
  providerName: string | null;
  edited: boolean;
  /** Bilgi kartı içeriği (JSON: soru, cevap, maddeler). undefined: mevcut değer korunur. */
  extras?: string | null;
}

interface TextRow {
  day_id: string;
  occ_start: string;
  body: string;
  hashtags: string;
  title: string | null;
  subtitle: string | null;
  provider_name: string | null;
  edited: number;
  extras?: string | null;
}

const toText = (r: TextRow): PoolText => ({
  dayId: r.day_id,
  occStart: r.occ_start,
  body: r.body,
  hashtags: r.hashtags,
  title: r.title,
  subtitle: r.subtitle,
  providerName: r.provider_name,
  edited: r.edited === 1,
  extras: r.extras ?? null,
});

export async function getAllPoolTexts(db: SQLiteDatabase): Promise<PoolText[]> {
  return (await db.getAllAsync<TextRow>('SELECT * FROM pool_texts')).map(toText);
}

export async function getPoolText(db: SQLiteDatabase, dayId: string, occStart: string): Promise<PoolText | null> {
  const r = await db.getFirstAsync<TextRow>('SELECT * FROM pool_texts WHERE day_id = ? AND occ_start = ?', dayId, occStart);
  return r ? toText(r) : null;
}

export async function savePoolText(db: SQLiteDatabase, t: PoolText): Promise<void> {
  await db.runAsync(
    `INSERT INTO pool_texts (day_id, occ_start, body, hashtags, title, subtitle, provider_name, edited, extras, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(day_id, occ_start) DO UPDATE SET body = excluded.body, hashtags = excluded.hashtags, title = excluded.title,
       subtitle = excluded.subtitle, provider_name = excluded.provider_name, edited = excluded.edited,
       extras = CASE WHEN ? THEN excluded.extras ELSE pool_texts.extras END, updated_at = excluded.updated_at`,
    t.dayId,
    t.occStart,
    t.body,
    t.hashtags,
    t.title,
    t.subtitle,
    t.providerName,
    t.edited ? 1 : 0,
    t.extras ?? null,
    t.extras !== undefined ? 1 : 0,
  );
}

export async function deletePoolText(db: SQLiteDatabase, dayId: string, occStart: string): Promise<void> {
  await db.runAsync('DELETE FROM pool_texts WHERE day_id = ? AND occ_start = ?', dayId, occStart);
}

/* ---------- Paylaşıma hazır içerikler ---------- */

export type PostStatus = 'ready' | 'shared';

export interface Post {
  id: number;
  dayId: string;
  occStart: string;
  occEnd: string;
  name: string;
  fileName: string;
  body: string;
  hashtags: string;
  /** Yerel saatle "YYYY-MM-DDTHH:MM". */
  scheduledAt: string;
  status: PostStatus;
  notificationId: string | null;
  sharedAt: string | null;
  /** Hikâye (9:16) çıktısı; eski içeriklerde yok. */
  storyFile: string | null;
  /** Paylaşımdan bir gün önce eklenen gündem etiketleri. */
  agendaTags: string;
  /** 'video': hazır video olduğu gibi paylaşılır. */
  kind: 'image' | 'video';
  /** Videonun küçük resmi (listelerde gösterilir). */
  thumbFile: string | null;
  /** Karusel gönderinin sayfaları (kapak dâhil, sırayla). */
  slides: string[];
  /** Facebook Sayfası: planlı/yayınlanan gönderi kimliği ve durumu. */
  fbPostId: string | null;
  fbStatus: SocialStatus | null;
  fbError: string | null;
  /** Planlı Facebook gönderisinin kurulduğu içerik imzası (değişince yeniden kurulur). */
  fbSig: string | null;
  /** Instagram: yayınlanan gönderi kimliği, durumu ve bağlantısı. */
  igMediaId: string | null;
  igStatus: SocialStatus | null;
  igError: string | null;
  igPermalink: string | null;
  /** LinkedIn: tek dokunuşla yayın durumu, hata ve gönderi bağlantısı. */
  liStatus: SocialStatus | null;
  liError: string | null;
  liUrl: string | null;
  /** Her hesapta yayınlanma zamanı (ISO; eski içeriklerde yok). */
  fbAt: string | null;
  igAt: string | null;
  liAt: string | null;
  /** Gönderide kullanılan şablon ve içerik türü (performans özeti için; eski içeriklerde yok). */
  template: string | null;
  category: string | null;
  /** Paylaşım kanalları ("fb,fbs,ig,igs"); NULL = hepsi açık. `parseChannels` ile okunur. */
  channels: string | null;
}

export type SocialStatus = 'scheduled' | 'published' | 'error' | 'publishing';

interface PostRow {
  id: number;
  day_id: string;
  occ_start: string;
  occ_end: string;
  name: string;
  file_name: string;
  body: string;
  hashtags: string;
  scheduled_at: string;
  status: PostStatus;
  notification_id: string | null;
  shared_at: string | null;
  story_file: string | null;
  agenda_tags: string | null;
  kind: string | null;
  thumb_file: string | null;
  slides?: string | null;
  fb_post_id?: string | null;
  fb_status?: string | null;
  fb_error?: string | null;
  fb_sig?: string | null;
  ig_media_id?: string | null;
  ig_status?: string | null;
  ig_error?: string | null;
  ig_permalink?: string | null;
  li_status?: string | null;
  li_error?: string | null;
  li_url?: string | null;
  fb_at?: string | null;
  ig_at?: string | null;
  li_at?: string | null;
  channels?: string | null;
  template?: string | null;
  category?: string | null;
}

const socialStatus = (s: string | null | undefined): SocialStatus | null =>
  s === 'scheduled' || s === 'published' || s === 'error' || s === 'publishing' ? s : null;

const parseSlides = (s: string | null | undefined): string[] => {
  try {
    const v = s ? JSON.parse(s) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const toPost = (r: PostRow): Post => ({
  id: r.id,
  dayId: r.day_id,
  occStart: r.occ_start,
  occEnd: r.occ_end,
  name: r.name,
  fileName: r.file_name,
  body: r.body,
  hashtags: r.hashtags,
  scheduledAt: r.scheduled_at,
  status: r.status,
  notificationId: r.notification_id,
  sharedAt: r.shared_at,
  storyFile: r.story_file ?? null,
  agendaTags: r.agenda_tags ?? '',
  kind: r.kind === 'video' ? 'video' : 'image',
  thumbFile: r.thumb_file ?? null,
  slides: parseSlides(r.slides),
  fbPostId: r.fb_post_id ?? null,
  fbStatus: socialStatus(r.fb_status),
  fbError: r.fb_error ?? null,
  fbSig: r.fb_sig ?? null,
  igMediaId: r.ig_media_id ?? null,
  igStatus: socialStatus(r.ig_status),
  igError: r.ig_error ?? null,
  igPermalink: r.ig_permalink ?? null,
  liStatus: socialStatus(r.li_status),
  liError: r.li_error ?? null,
  liUrl: r.li_url ?? null,
  fbAt: r.fb_at ?? null,
  igAt: r.ig_at ?? null,
  liAt: r.li_at ?? null,
  template: r.template ?? null,
  category: r.category ?? null,
  channels: r.channels ?? null,
});

export async function getPosts(db: SQLiteDatabase): Promise<Post[]> {
  return (await db.getAllAsync<PostRow>('SELECT * FROM posts ORDER BY scheduled_at, id')).map(toPost);
}

export async function getPost(db: SQLiteDatabase, id: number): Promise<Post | null> {
  const r = await db.getFirstAsync<PostRow>('SELECT * FROM posts WHERE id = ?', id);
  return r ? toPost(r) : null;
}

export async function addPost(
  db: SQLiteDatabase,
  p: Omit<Post, 'id' | 'status' | 'notificationId' | 'sharedAt' | 'agendaTags' | 'kind' | 'thumbFile' | 'slides' | 'template' | 'category' | 'channels' | SocialKeys> & {
    channels?: string | null;
    kind?: 'image' | 'video';
    thumbFile?: string | null;
    slides?: string[];
    template?: string | null;
    category?: string | null;
  },
): Promise<number> {
  const r = await db.runAsync(
    'INSERT INTO posts (day_id, occ_start, occ_end, name, file_name, body, hashtags, scheduled_at, story_file, kind, thumb_file, slides, template, category, channels) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    p.dayId,
    p.occStart,
    p.occEnd,
    p.name,
    p.fileName,
    p.body,
    p.hashtags,
    p.scheduledAt,
    p.storyFile,
    p.kind ?? 'image',
    p.thumbFile ?? null,
    p.slides?.length ? JSON.stringify(p.slides) : null,
    p.template ?? null,
    p.category ?? null,
    p.channels ?? null,
  );
  return r.lastInsertRowId;
}

type SocialKeys = 'fbPostId' | 'fbStatus' | 'fbError' | 'fbSig' | 'igMediaId' | 'igStatus' | 'igError' | 'igPermalink' | 'liStatus' | 'liError' | 'liUrl' | 'fbAt' | 'igAt' | 'liAt';

export async function updatePost(
  db: SQLiteDatabase,
  id: number,
  patch: Partial<Pick<Post, 'body' | 'hashtags' | 'scheduledAt' | 'status' | 'notificationId' | 'sharedAt' | 'agendaTags' | 'storyFile' | 'channels' | SocialKeys>>,
): Promise<void> {
  const cols: Record<string, string> = {
    body: 'body',
    hashtags: 'hashtags',
    scheduledAt: 'scheduled_at',
    status: 'status',
    notificationId: 'notification_id',
    sharedAt: 'shared_at',
    agendaTags: 'agenda_tags',
    storyFile: 'story_file',
    fbPostId: 'fb_post_id',
    fbStatus: 'fb_status',
    fbError: 'fb_error',
    fbSig: 'fb_sig',
    igMediaId: 'ig_media_id',
    igStatus: 'ig_status',
    igError: 'ig_error',
    igPermalink: 'ig_permalink',
    liStatus: 'li_status',
    liError: 'li_error',
    liUrl: 'li_url',
    fbAt: 'fb_at',
    igAt: 'ig_at',
    liAt: 'li_at',
    channels: 'channels',
  };
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (keys.length === 0) return;
  const sql = `UPDATE posts SET ${keys.map((k) => `${cols[k]} = ?`).join(', ')} WHERE id = ?`;
  await db.runAsync(sql, ...keys.map((k) => (patch[k] ?? null) as string | null), id);
}

export async function deletePost(db: SQLiteDatabase, id: number): Promise<Post | null> {
  const p = await getPost(db, id);
  await db.runAsync('DELETE FROM posts WHERE id = ?', id);
  await db.runAsync('DELETE FROM post_stats WHERE post_id = ?', id);
  return p;
}
