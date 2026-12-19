import type { SQLiteDatabase } from 'expo-sqlite';
import { exclusiveTx } from '@/db/tx';

/**
 * Veri tabanı şeması. Her eleman bir sürümdür; sıra asla değiştirilmez,
 * yeni değişiklik dizinin sonuna eklenir.
 *
 * Gizlilik kuralı: Bu veri tabanında müşteri kişisel verisi için alan YOKTUR.
 * Yalnızca acentenin kendi kurumsal bilgileri tutulur.
 */
const MIGRATIONS: string[] = [
  // v1 — profil, şubeler, sosyal hesaplar, albümler, uygulama ayarları
  `
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    logo_file TEXT,
    primary_color TEXT NOT NULL DEFAULT '#13233F',
    secondary_color TEXT NOT NULL DEFAULT '#2B59C3',
    font_style TEXT NOT NULL DEFAULT 'modern',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT OR IGNORE INTO profile (id) VALUES (1);

  CREATE TABLE IF NOT EXISTS branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS social_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    value TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS album_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_album_photos_album ON album_photos(album_id);
  `,
  // v2 — önemli gün tercihleri ve acenteye özel günler
  `
  CREATE TABLE IF NOT EXISTS day_prefs (
    day_id TEXT PRIMARY KEY NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS custom_days (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    yearly INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  // v3 — yapay zekâ kullanım sayacı (kota göstergesi için)
  `
  CREATE TABLE IF NOT EXISTS ai_usage (
    provider_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    period TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    hour TEXT NOT NULL DEFAULT '',
    hour_count INTEGER NOT NULL DEFAULT 0,
    blocked_until TEXT,
    last_error TEXT,
    last_used_at TEXT,
    PRIMARY KEY (provider_id, model_id)
  );
  `,
  // v4 — İçerik Havuzu: her özel gün (tarihiyle) için alternatif görseller
  `
  CREATE TABLE IF NOT EXISTS pool_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day_id TEXT NOT NULL,
    occ_start TEXT NOT NULL,
    file_name TEXT NOT NULL,
    source TEXT NOT NULL,
    provider_id TEXT,
    provider_name TEXT,
    style INTEGER,
    author TEXT,
    source_url TEXT,
    selected INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS pool_items_day ON pool_items (day_id, occ_start);
  CREATE TABLE IF NOT EXISTS pool_days (
    day_id TEXT NOT NULL,
    occ_start TEXT NOT NULL,
    occ_end TEXT NOT NULL,
    status TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (day_id, occ_start)
  );
  CREATE TABLE IF NOT EXISTS pool_rejected (
    source_url TEXT PRIMARY KEY
  );
  `,
  // v5 — görsel bazında şablon seçimi (boşsa varsayılan şablon)
  `
  ALTER TABLE pool_items ADD COLUMN template TEXT;
  `,
  // v6 — paylaşım metinleri ve onaylanan (paylaşıma hazır) içerikler
  `
  CREATE TABLE IF NOT EXISTS pool_texts (
    day_id TEXT NOT NULL,
    occ_start TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '',
    title TEXT,
    subtitle TEXT,
    provider_name TEXT,
    edited INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (day_id, occ_start)
  );
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day_id TEXT NOT NULL,
    occ_start TEXT NOT NULL,
    occ_end TEXT NOT NULL,
    name TEXT NOT NULL,
    file_name TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ready',
    notification_id TEXT,
    shared_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  // v7 — Sigorta Sözlüğü: hangi tarihte hangi terim
  `
  CREATE TABLE IF NOT EXISTS glossary_slots (
    date TEXT PRIMARY KEY,
    term_id TEXT NOT NULL
  );
  `,
  // v8 — kaynak güncelleme (TSB, SEDDK): bulunan belgeler ve tarama durumu
  `
  CREATE TABLE IF NOT EXISTS source_items (
    url TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    title TEXT NOT NULL,
    first_seen TEXT NOT NULL,
    is_new INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS source_scans (
    source_id TEXT PRIMARY KEY,
    scanned_at TEXT NOT NULL,
    ok INTEGER NOT NULL,
    item_count INTEGER NOT NULL DEFAULT 0,
    new_count INTEGER NOT NULL DEFAULT 0,
    error TEXT
  );
  `,
  // v9: Intro kütüphanesi (9:16 marka kartları ya da galeriden seçilen kısa videolar).
  `
  CREATE TABLE IF NOT EXISTS intros (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
    file_name TEXT NOT NULL,
    source_file TEXT,
    layout TEXT,
    provider_name TEXT,
    duration_ms INTEGER,
    is_main INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  `,
  // v10: kaldırılan görselin yerine başka sağlayıcıyla üretim, hikâye (9:16) çıktısı, gündem etiketleri.
  `
  ALTER TABLE pool_days ADD COLUMN avoid_provider TEXT;
  ALTER TABLE posts ADD COLUMN story_file TEXT;
  ALTER TABLE posts ADD COLUMN agenda_tags TEXT NOT NULL DEFAULT '';
  `,
  // v11: hazır videolar (havuz ve paylaşım), gündem (viral konu) kayıtları.
  `
  ALTER TABLE pool_items ADD COLUMN kind TEXT NOT NULL DEFAULT 'image';
  ALTER TABLE pool_items ADD COLUMN thumb_file TEXT;
  ALTER TABLE posts ADD COLUMN kind TEXT NOT NULL DEFAULT 'image';
  ALTER TABLE posts ADD COLUMN thumb_file TEXT;
  CREATE TABLE IF NOT EXISTS trends (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    traffic INTEGER NOT NULL DEFAULT 0,
    news_title TEXT NOT NULL DEFAULT '',
    news_source TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL
  );
  INSERT INTO albums (name) SELECT 'Atatürk ve Milli Günler' WHERE NOT EXISTS (SELECT 1 FROM albums WHERE name LIKE '%Atat%');
  `,
  // v12: sigorta ürünleri içerikleri (elle planlanan ve haftalık seri).
  `
  CREATE TABLE IF NOT EXISTS product_slots (
    date TEXT NOT NULL,
    day_id TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'manual',
    skipped INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (date, day_id)
  );
  `,
  // v13: kullanıcının eklediği / düzenlediği sigorta ürünleri; zorunlu koltuk sigortası başlangıçta paylaşım dışı.
  `
  CREATE TABLE IF NOT EXISTS user_products (
    id TEXT PRIMARY KEY NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT OR IGNORE INTO app_settings (key, value) VALUES ('product_hidden', '["koltuk"]');
  `,
  // v14: kullanıcının eklediği / düzenlediği Sigorta Sözlüğü terimleri.
  `
  CREATE TABLE IF NOT EXISTS user_terms (
    id TEXT PRIMARY KEY NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  // v15: bilgi kartı içeriği (soru, cevap, maddeler) ve karusel sayfaları.
  `
  ALTER TABLE pool_texts ADD COLUMN extras TEXT;
  ALTER TABLE posts ADD COLUMN slides TEXT;
  `,
  // v16: Havuz'da seçilen paylaşım saati ("HH:MM"; boşsa 10.00).
  `
  ALTER TABLE pool_days ADD COLUMN share_time TEXT;
  `,
  // v17: görsel denetimi sonucu (uygun görsel bulunamadıysa "no-match:<elenen sayısı>" gibi bir not).
  `
  ALTER TABLE pool_days ADD COLUMN image_note TEXT;
  ALTER TABLE pool_items ADD COLUMN checked INTEGER NOT NULL DEFAULT 0;
  `,
  // v18: Galeri — yüklenen ve üretilen görseller/videolar, sonradan başka konularda kullanılmak üzere saklanır.
  `
  CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    thumb_file TEXT,
    kind TEXT NOT NULL DEFAULT 'image',
    origin TEXT NOT NULL,
    topic TEXT,
    provider_name TEXT,
    author TEXT,
    source_url TEXT,
    note TEXT,
    ref TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS gallery_origin ON gallery (origin, id);
  `,
  // v19: Galeri'de görselin hangi istemle (ya da stok aramasıyla) üretildiği; incelemek için.
  `
  ALTER TABLE gallery ADD COLUMN prompt TEXT;
  `,
  // v20: görsel denetimi istatistikleri (akıllı sıra: hangi model hangi konu türünde ne sıklıkla uygun görsel üretiyor).
  `
  CREATE TABLE IF NOT EXISTS image_stats (
    provider_id TEXT NOT NULL,
    topic_group TEXT NOT NULL,
    accepted INTEGER NOT NULL DEFAULT 0,
    rejected INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (provider_id, topic_group)
  );
  `,
  // v21: otomatik paylaşım (Facebook Sayfası planlı gönderi, Instagram tek dokunuşla yayın) durumu.
  `
  ALTER TABLE posts ADD COLUMN fb_post_id TEXT;
  ALTER TABLE posts ADD COLUMN fb_status TEXT;
  ALTER TABLE posts ADD COLUMN fb_error TEXT;
  ALTER TABLE posts ADD COLUMN fb_sig TEXT;
  ALTER TABLE posts ADD COLUMN ig_media_id TEXT;
  ALTER TABLE posts ADD COLUMN ig_status TEXT;
  ALTER TABLE posts ADD COLUMN ig_error TEXT;
  ALTER TABLE posts ADD COLUMN ig_permalink TEXT;
  `,
  // v22 — paylaşım performansı: gönderinin şablonu ve içerik türü, Facebook/Instagram istatistikleri
  `
  ALTER TABLE posts ADD COLUMN template TEXT;
  ALTER TABLE posts ADD COLUMN category TEXT;
  CREATE TABLE IF NOT EXISTS post_stats (
    post_id INTEGER PRIMARY KEY NOT NULL,
    fb_reactions INTEGER,
    fb_comments INTEGER,
    fb_shares INTEGER,
    fb_reach INTEGER,
    ig_likes INTEGER,
    ig_comments INTEGER,
    ig_reach INTEGER,
    fetched_at TEXT NOT NULL
  );
  `,
  // v23 — yapay zekâ harcaması: model başına ay ay istek sayısı ve tahmini maliyet (USD).
  `
  CREATE TABLE IF NOT EXISTS ai_spend (
    provider_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    month TEXT NOT NULL,
    kind TEXT NOT NULL,
    ok INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    cost REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (provider_id, model_id, month, kind)
  );
  `,
  // v24 — paylaşım tarihi: özel gün ve sözlük içeriklerinde hatırlatmanın geleceği gün (boşsa günün kendisi).
  `
  ALTER TABLE pool_days ADD COLUMN share_date TEXT;
  `,
  // v25 — LinkedIn tek dokunuşla yayın: durum, hata ve gönderi bağlantısı.
  `
  ALTER TABLE posts ADD COLUMN li_status TEXT;
  ALTER TABLE posts ADD COLUMN li_error TEXT;
  ALTER TABLE posts ADD COLUMN li_url TEXT;
  `,
  // v26 — Reklamlar (tanıtım görselleri): tasarım JSON olarak saklanır; müşteri verisi içermez.
  `
  CREATE TABLE IF NOT EXISTS ads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data TEXT NOT NULL,
    preview_file TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  // v27 — Geçmiş paylaşımlar: Facebook Sayfası ve Instagram'daki kendi gönderileri (görsel, metin, hashtag). Yorum/kişi verisi yok.
  `
  CREATE TABLE IF NOT EXISTS past_posts (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    created_at TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '',
    permalink TEXT,
    is_video INTEGER NOT NULL DEFAULT 0,
    files TEXT NOT NULL DEFAULT '[]',
    fetched_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_past_posts_created ON past_posts(created_at DESC);
  `,
  // v28 — Kişisel gündem: Google Haberler kaynaklı konuların bağlantısı ve zamanı.
  `
  ALTER TABLE trends ADD COLUMN link TEXT;
  ALTER TABLE trends ADD COLUMN published_at TEXT;
  `,
  // v29 — Paylaşım sonucu: her hesapta yayınlanma zamanı (ISO).
  `
  ALTER TABLE posts ADD COLUMN fb_at TEXT;
  ALTER TABLE posts ADD COLUMN ig_at TEXT;
  ALTER TABLE posts ADD COLUMN li_at TEXT;
  `,
  // v30 — Gündem: konunun geldiği akış (ör. "sondakika").
  `
  ALTER TABLE trends ADD COLUMN feed TEXT;
  `,
  // v31 — Ürün görselleri teminattan kopuktu (genel yaşam sahneleri): "Neleri kapsar" ve "Hasar anında" dışındaki
  // ürün günlerinin seçilmemiş görselleri silinir, gün yeniden üretime açılır (dosyalar yedekte yetim olarak temizlenir).
  `
  DELETE FROM pool_items WHERE day_id LIKE 'urun-%' AND day_id NOT LIKE '%.kapsam' AND day_id NOT LIKE '%.hasar' AND selected = 0;
  UPDATE pool_days SET status = 'pending', updated_at = datetime('now')
    WHERE day_id LIKE 'urun-%' AND day_id NOT LIKE '%.kapsam' AND day_id NOT LIKE '%.hasar'
      AND NOT EXISTS (SELECT 1 FROM pool_items i WHERE i.day_id = pool_days.day_id AND i.occ_start = pool_days.occ_start);
  `,
  // v32 — Paylaşım kanalları (Facebook/Instagram gönderi ve hikâye); NULL = hepsi açık.
  `
  ALTER TABLE posts ADD COLUMN channels TEXT;
  `,
];

export const DATABASE_NAME = 'agently.db';

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;

  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    const next = version + 1;
    await exclusiveTx(db, async (txn) => {
      await txn.execAsync(sql);
      await txn.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
