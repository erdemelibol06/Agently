import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseFacebookPosts, parseInstagramMedia, splitCaption } from '../src/lib/social/history';

describe('geçmiş paylaşımlar', () => {
  it('metin ve hashtagler ayrılır', () => {
    const r = splitCaption('Yeni yılınız kutlu olsun! #mutluyıllar dileriz.\n\n#sigorta #Ankara #kasko #sigorta');
    assert.equal(r.body, 'Yeni yılınız kutlu olsun! #mutluyıllar dileriz.');
    assert.deepEqual(r.hashtags, ['#mutluyıllar', '#sigorta', '#Ankara', '#kasko']);
    assert.deepEqual(splitCaption('Sadece metin').hashtags, []);
    assert.equal(splitCaption('#a #b').body, '');
  });

  it('Facebook gönderileri: karusel, tek görsel, boş gönderi atlanır', () => {
    const r = parseFacebookPosts({
      data: [
        { id: '1_2', message: 'Merhaba', created_time: '2026-11-01T10:00:00+0000', permalink_url: 'https://fb/1', attachments: { data: [{ media_type: 'album', subattachments: { data: [{ media: { image: { src: 'a.jpg' } } }, { media: { image: { src: 'b.jpg' } } }] } }] } },
        { id: '1_3', message: 'Tek', full_picture: 'c_full.jpg?x=1', attachments: { data: [{ media_type: 'photo', media: { image: { src: 'c.jpg?s=720' } } }] } },
        { id: '1_4' },
        { id: '1_5', message: 'Video', attachments: { data: [{ media_type: 'video', media: { image: { src: 'v.jpg' } } }] } },
      ],
      paging: { cursors: { after: 'XYZ' }, next: 'https://graph/next' },
    });
    assert.equal(r.items.length, 3);
    assert.deepEqual(r.items[0].images, ['a.jpg', 'b.jpg']);
    assert.equal(r.items[0].id, 'facebook:1_2');
    assert.deepEqual(r.items[1].images, ['c.jpg?s=720']);
    assert.deepEqual(parseFacebookPosts({ data: [{ id: '1_6', full_picture: 'only.jpg' }] }).items[0].images, ['only.jpg']);
    assert.equal(r.items[2].isVideo, true);
    assert.equal(r.after, 'XYZ');
    assert.equal(parseFacebookPosts({ data: [], paging: { cursors: { after: 'A' } } }).after, null);
  });

  it('Instagram gönderileri: karusel, video kapağı', () => {
    const r = parseInstagramMedia({
      data: [
        { id: '9', caption: 'K', media_type: 'CAROUSEL_ALBUM', media_url: 'x.jpg', permalink: 'https://ig/9', timestamp: '2026-10-01T00:00:00+0000', children: { data: [{ media_type: 'IMAGE', media_url: 'c1.jpg' }, { media_type: 'VIDEO', media_url: 'v.mp4', thumbnail_url: 't.jpg' }] } },
        { id: '8', media_type: 'VIDEO', media_url: 'v.mp4', thumbnail_url: 'th.jpg' },
        { id: '7', media_type: 'IMAGE', media_url: 'i.jpg', caption: 'Görsel' },
      ],
    });
    assert.deepEqual(r.items[0].images, ['c1.jpg', 't.jpg']);
    assert.deepEqual(r.items[1].images, ['th.jpg']);
    assert.equal(r.items[1].isVideo, true);
    assert.equal(r.items[1].caption, '');
    assert.equal(r.items[2].platform, 'instagram');
    assert.equal(r.after, null);
  });
});

import { onThisDay, pastLocalDay, yearsAgo } from '../src/lib/social/history';
describe('geçmişte bugün', () => {
  const posts = [
    { id: 'a', createdAt: '2025-12-08T09:00:00+0000' },
    { id: 'b', createdAt: '2024-12-08T09:00:00+0000' },
    { id: 'c', createdAt: '2025-12-12T09:00:00+0000' },
    { id: 'd', createdAt: '2026-12-08T09:00:00+0000' },
    { id: 'e', createdAt: '2025-06-01T09:00:00+0000' },
  ];
  it('aynı gün önceki yıllar; bu yıl hariç', () => {
    const r = onThisDay(posts, '2026-12-08');
    assert.deepEqual(r.exact.map((p) => p.id), ['a', 'b']);
    assert.deepEqual(r.near, []);
  });
  it('aynı gün yoksa yakın günler', () => {
    const r = onThisDay(posts, '2026-12-10');
    assert.deepEqual(r.exact, []);
    assert.deepEqual(r.near.map((p) => p.id), ['c', 'a', 'b']);
    assert.deepEqual(onThisDay(posts, '2026-01-02', 7).near.map((p) => p.id), []);
    assert.deepEqual(onThisDay([{ createdAt: '2025-12-30T09:00:00+0000' }], '2026-01-02').near.length, 1);
  });
  it('yerel gün ve yıl farkı', () => {
    assert.equal(pastLocalDay('2025-12-08T09:00:00+0000').length, 10);
    assert.equal(yearsAgo('2024-12-08T09:00:00+0000', '2026-12-08'), '2 yıl önce');
  });
});

import { instagramCrop } from '../src/lib/social/history';
describe('Instagram oranı', () => {
  it('aralıktaysa kırpılmaz, dışındaysa ortadan kırpılır', () => {
    assert.equal(instagramCrop(1080, 1350), null);
    assert.equal(instagramCrop(1320, 1305), null);
    assert.deepEqual(instagramCrop(1080, 1920), { originX: 0, originY: 285, width: 1080, height: 1350 });
    assert.deepEqual(instagramCrop(2000, 500), { originX: 523, originY: 0, width: 955, height: 500 });
  });
});

import { groupPastPosts } from '../src/lib/social/history';

describe('geçmiş paylaşımları birleştirme', () => {
  const mk = (id: string, platform: 'facebook' | 'instagram', createdAt: string, body: string, files: string[] = ['a.jpg']) => ({ id, platform, createdAt, body, files });
  it('aynı metinli Facebook ve Instagram gönderisi tek kartta; Instagram görseli öne çıkar', () => {
    const g = groupPastPosts([
      mk('facebook:1', 'facebook', '2026-12-01T10:00:00+0000', 'Kasko yenileme zamanı yaklaştı!'),
      mk('instagram:1', 'instagram', '2026-12-01T10:12:00+0000', 'kasko yenileme zamanı  yaklaştı'),
      mk('facebook:2', 'facebook', '2026-11-20T10:00:00+0000', 'Başka bir paylaşım metni burada'),
    ]);
    assert.equal(g.length, 2);
    assert.deepEqual(g[0].platforms, ['facebook', 'instagram']);
    assert.equal(g[0].primary.id, 'instagram:1');
    assert.deepEqual(g[1].platforms, ['facebook']);
  });
  it('farklı yıllarda aynı metin, kısa metin ve aynı platform birleşmez', () => {
    const g = groupPastPosts([
      mk('facebook:1', 'facebook', '2026-12-01T10:00:00+0000', 'Yeni yılınız kutlu olsun dostlar'),
      mk('instagram:1', 'instagram', '2025-12-01T10:00:00+0000', 'Yeni yılınız kutlu olsun dostlar'),
      mk('facebook:2', 'facebook', '2026-12-01T09:00:00+0000', 'Yeni yılınız kutlu olsun dostlar'),
      mk('facebook:3', 'facebook', '2026-12-02T10:00:00+0000', 'Merhaba'),
      mk('instagram:3', 'instagram', '2026-12-02T11:00:00+0000', 'Merhaba'),
    ]);
    assert.equal(g.length, 5);
  });
  it('metinsiz paylaşım: birkaç saniye arayla Facebook ve Instagram tek kart; saatler arayla ayrı', () => {
    const g = groupPastPosts([
      mk('facebook:1', 'facebook', '2022-01-09T23:25:30+0000', ''),
      mk('instagram:1', 'instagram', '2022-01-09T23:25:27+0000', ''),
      mk('instagram:2', 'instagram', '2022-01-09T20:00:00+0000', ''),
      mk('facebook:3', 'facebook', '2022-01-09T21:00:00+0000', '#mtv'),
    ]);
    assert.equal(g.length, 3);
    assert.deepEqual(g[0].platforms, ['facebook', 'instagram']);
    assert.equal(g[0].posts.length, 2);
  });
  it('görseli olan kayıt öne çıkar', () => {
    const g = groupPastPosts([
      mk('instagram:1', 'instagram', '2026-12-01T10:00:00+0000', 'Trafik sigortası hatırlatması', []),
      mk('facebook:1', 'facebook', '2026-12-01T10:00:00+0000', 'Trafik sigortası hatırlatması'),
    ]);
    assert.equal(g.length, 1);
    assert.equal(g[0].primary.id, 'facebook:1');
  });
});

import { daysUntilAnniversary, isUpcomingPast, scanPlan, upcomingWindows } from '../src/lib/social/history';

describe('geçmiş yılların yaklaşan günleri', () => {
  it('yıl dönümüne kalan gün', () => {
    assert.equal(daysUntilAnniversary('2025-12-08T12:00:00', '2026-12-08'), 0);
    assert.equal(daysUntilAnniversary('2024-12-10T12:00:00', '2026-12-08'), 2);
    assert.equal(daysUntilAnniversary('2025-01-05T12:00:00', '2026-12-08'), 28);
    assert.equal(daysUntilAnniversary('2025-12-01T12:00:00', '2026-12-08'), 358);
  });
  it('yalnızca önceki yılların önümüzdeki 30 günü', () => {
    assert.equal(isUpcomingPast('2025-12-20T12:00:00', '2026-12-08'), true);
    assert.equal(isUpcomingPast('2026-01-05T12:00:00', '2026-12-08'), true);
    assert.equal(isUpcomingPast('2023-01-06T12:00:00', '2026-12-08'), true);
    assert.equal(isUpcomingPast('2025-11-30T12:00:00', '2026-12-08'), false);
    assert.equal(isUpcomingPast('2026-12-07T12:00:00', '2026-12-08'), false);
    assert.equal(isUpcomingPast('2025-01-08T12:00:00', '2026-12-08'), false);
  });
  it('tarama dönemleri ve kaldığı yerden devam', () => {
    const w = upcomingWindows('2026-12-08', 30, 3);
    assert.deepEqual(w[0], { year: 2025, from: '2025-12-08', to: '2026-01-07' });
    assert.deepEqual(w[2], { year: 2023, from: '2023-12-08', to: '2024-01-07' });
    assert.deepEqual(scanPlan(w[0], null), { fetch: w[0], covered: w[0] });
    const next = upcomingWindows('2026-12-09', 30, 1)[0];
    assert.deepEqual(scanPlan(next, w[0]), { fetch: { from: '2026-01-07', to: '2026-01-08' }, covered: { from: '2025-12-08', to: '2026-01-08' } });
    assert.equal(scanPlan(w[0], w[0]).fetch, null);
    assert.deepEqual(scanPlan(w[0], { from: '2025-10-01', to: '2025-11-01' }).fetch, w[0]);
  });
});

import { upcomingPast } from '../src/lib/social/history';

describe('geçmişte bu hafta', () => {
  it('önümüzdeki 7 gün, en yakın gün önce', () => {
    const list = [
      { id: 'a', createdAt: '2023-12-14T12:00:00' },
      { id: 'b', createdAt: '2021-12-08T12:00:00' },
      { id: 'c', createdAt: '2024-12-08T12:00:00' },
      { id: 'd', createdAt: '2025-12-15T12:00:00' },
      { id: 'e', createdAt: '2025-12-07T12:00:00' },
    ];
    assert.deepEqual(upcomingPast(list, '2026-12-08', 7).map((x) => x.id), ['c', 'b', 'a']);
  });
});
