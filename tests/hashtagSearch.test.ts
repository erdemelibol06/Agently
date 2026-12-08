/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canQueryTag, detectFormula, hookOf, isPermissionError, nextFreeAt, normalizeTag, parseTagUsage, parseTopMedia, patternNote, rankSectorPosts, recordTag, remainingTags } from '../src/lib/social/hashtagSearch';

describe('Instagram hashtag araması', () => {
  it('etiket biçimi', () => {
    assert.equal(normalizeTag('#Trafik Sigortası'), 'trafiksigortası');
    assert.equal(normalizeTag('#GTA6'), 'gta6');
    assert.equal(normalizeTag('İzmir'), 'izmir');
  });

  it('7 günde 30 farklı etiket; tekrar sayılmaz; eskiler düşer', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    let u = parseTagUsage(JSON.stringify({ eski: '2026-11-30T12:00:00Z', kasko: '2026-12-05T12:00:00Z' }), now);
    assert.deepEqual(Object.keys(u), ['kasko']);
    for (let i = 0; i < 29; i++) u = recordTag(u, `t${i}`, now);
    assert.equal(remainingTags(u), 0);
    assert.equal(canQueryTag(u, 'kasko'), true);
    assert.equal(canQueryTag(u, 'yeni'), false);
    assert.equal(recordTag(u, 'kasko', now).kasko, '2026-12-05T12:00:00Z');
    assert.equal(nextFreeAt(u)?.toISOString(), '2026-12-12T12:00:00.000Z');
    assert.deepEqual(parseTagUsage('bozuk'), {});
  });

  it('kanca: ilk satır, hashtag yok, ilk cümle', () => {
    assert.equal(hookOf('#kasko\nKaskonuzda bu madde var mı? Detaylar aşağıda.\n#sigorta'), 'Kaskonuzda bu madde var mı?');
    assert.ok(hookOf('a '.repeat(100)).length <= 126);
    assert.equal(hookOf(''), '');
  });

  it('kalıp tanıma', () => {
    assert.equal(detectFormula('DASK öncesi bilmeniz gereken 3 şey'), 'bilmeniz');
    assert.equal(detectFormula('3 adımda hasar bildirimi'), 'adim');
    assert.equal(detectFormula('Kasko ile trafik sigortası arasındaki fark'), 'fark');
    assert.equal(detectFormula('Poliçeniz ne zaman bitiyor?'), 'soru');
    assert.equal(detectFormula('Yeni ofisimiz açıldı'), '');
  });

  it('top_media ayrıştırma ve sıralama', () => {
    const json = { data: [
      { id: '1', caption: 'Kasko nedir? Kısaca anlatıyoruz #kasko', media_type: 'CAROUSEL_ALBUM', like_count: 10, comments_count: 1, permalink: 'https://instagram.com/p/1' },
      { id: '2', caption: 'Siz de poliçeyi son güne mi bırakıyorsunuz?', media_type: 'VIDEO', like_count: 5, comments_count: 10 },
      { id: '3', media_type: 'IMAGE', like_count: 99 },
    ] };
    const list = parseTopMedia(json, 'kasko');
    assert.equal(list.length, 2);
    assert.equal(list[0].formula, 'nedir');
    assert.equal(list[1].likes, 5);
    const ranked = rankSectorPosts([...list, ...parseTopMedia(json, 'sigorta')]);
    assert.deepEqual(ranked.map((p) => p.id), ['2', '1']);
    assert.deepEqual(parseTopMedia({ error: 1 }, 'x'), []);
  });

  it('kalıp notu kopyalamayı yasaklar; izin hatası tanınır', () => {
    assert.match(patternNote({ hook: 'X?', tag: 'kasko' }, 'Soru sor.'), /KOPYALAMA/);
    assert.ok(isPermissionError('İzin eksik: anahtarı alırken tüm izinleri seçtiğinizden emin olun. Ayrıntı: (#10) Application does not have permission'));
    assert.ok(!isPermissionError('Meta istek sınırına ulaşıldı.'));
  });
});
