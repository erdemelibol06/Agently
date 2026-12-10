/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BACKUP_APP, backupFileName, isCompressibleImage, checkBackup, daysSince, formatBytes, mediaRefs, orphanMedia, rowsForTable, summarize } from '../src/lib/backup';

const good = { app: BACKUP_APP, format: 1, schema: 21, createdAt: '2026-12-01T10:00:00.000Z', tables: { posts: [{ id: 1 }], albums: [] }, media: { 'logo-abc-def.png': 'AAAA' } };

describe('yedekleme', () => {
  it('geçerli yedek kabul edilir, medya yoksa boş sayılır', () => {
    const r = checkBackup(good, 21);
    assert.ok(r.ok);
    const r2 = checkBackup({ ...good, media: undefined }, 21);
    assert.ok(r2.ok && Object.keys(r2.backup.media).length === 0);
  });

  it('yabancı, bozuk ya da daha yeni sürüm yedekler reddedilir', () => {
    assert.equal(checkBackup(null, 21).ok, false);
    assert.equal(checkBackup({ ...good, app: 'baska' }, 21).ok, false);
    assert.equal(checkBackup({ ...good, schema: 22 }, 21).ok, false);
    assert.equal(checkBackup({ ...good, format: 9 }, 21).ok, false);
    assert.equal(checkBackup({ ...good, tables: { 'x; DROP': [] } }, 21).ok, false);
    assert.equal(checkBackup({ ...good, media: { '../etc': 'x' } }, 21).ok, false);
    assert.equal(checkBackup({ ...good, media: { 'a/b.png': 'x' } }, 21).ok, false);
  });

  it('yalnızca veri tabanında adı geçen medya dosyaları yedeğe girer (JSON içindekiler dâhil)', () => {
    const tables = { profile: [{ logo_file: 'logo-a1.png' }], posts: [{ files: '["post-b2.jpg","post-c3.jpg"]', n: 3 }] };
    assert.deepEqual(mediaRefs(tables, ['post-c3.jpg', 'logo-a1.png', 'eski-z9.jpg', 'post-b2.jpg']), ['logo-a1.png', 'post-b2.jpg', 'post-c3.jpg']);
  });

  it('satırlar mevcut sütunlara göre süzülür, cihaza bağlı ayarlar geri yüklenmez', () => {
    const r = rowsForTable([{ id: 1, name: 'a', eski: 'x' }, { id: 2, name: 'b' }], ['id', 'name', 'yeni'], 'albums');
    assert.deepEqual(r.cols, ['id', 'name']);
    assert.deepEqual(r.values, [[1, 'a'], [2, 'b']]);
    const s = rowsForTable([{ key: 'social_meta', value: '{}' }, { key: 'template_prefs', value: '{}' }], ['key', 'value'], 'app_settings');
    assert.deepEqual(s.values, [['template_prefs', '{}']]);
  });

  it('özet, dosya adı, boyut ve gün hesabı', () => {
    assert.deepEqual(summarize(good as never), { posts: 1, products: 0, albums: 0, photos: 0, media: 1 });
    assert.equal(backupFileName(new Date(2026, 0, 5)), 'agently-yedek-2026-01-05.zip');
    assert.equal(backupFileName(new Date(2026, 0, 5), 'json'), 'agently-yedek-2026-01-05.json');
    assert.equal(formatBytes(2048), '2 KB');
    assert.equal(formatBytes(5.5 * 1024 * 1024), '5,5 MB');
    assert.equal(daysSince(null, new Date()), null);
    assert.equal(daysSince('2026-12-01T10:00:00Z', new Date('2026-12-06T11:00:00Z')), 5);
  });
});

it('yedekte sıkıştırılacak görseller: logo ve video hariç', () => {
  assert.ok(isCompressibleImage('ai-gemini-abc.png'));
  assert.ok(isCompressibleImage('post-x1.jpg'));
  assert.ok(isCompressibleImage('album-1.HEIC'));
  assert.ok(!isCompressibleImage('logo-abc.png'));
  assert.ok(!isCompressibleImage('sablon-abc.png'));
  assert.ok(!isCompressibleImage('video-1.mp4'));
});

it('orphanMedia: kayda bağlı olmayan görsel/videoları bulur, küçük resim/logo/şablonu atlar', () => {
  const all = ['ai-a.jpg', 'gecmis-b.jpg', 'thumb-c.jpg', 'galthumb-d.jpg', 'logo-e.png', 'sablon-f.png', 'vid-g.mp4', 'post-h.jpg', 'x.txt'];
  assert.deepEqual(orphanMedia(all, ['post-h.jpg']), ['ai-a.jpg', 'gecmis-b.jpg', 'vid-g.mp4']);
});
