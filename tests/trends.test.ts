/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inCity, classifyTrend, dedupeStories, DEFAULT_TREND_PREFS, isQuietHour, mentionsCity, parseNewsRss, parseTraffic, parseTrendPrefs, parseFeed, parseTrendsRss, pickNewsAlerts, serializeTrendPrefs, pickNotable, relevance, topicsOf, trafficLabel, trendNote, trendSections, kindGroups, type TrendTopic } from '../src/lib/trends';

const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel>
<item><title>Fenerbahçe</title><ht:approx_traffic>200K+</ht:approx_traffic>
<ht:news_item><ht:news_item_title><![CDATA[Fenerbahçe Şampiyonlar Ligi&#39;nde 3-1 kazandı]]></ht:news_item_title><ht:news_item_source>Spor Haber</ht:news_item_source></ht:news_item></item>
<item><title>deprem</title><ht:approx_traffic>50K+</ht:approx_traffic>
<ht:news_item><ht:news_item_title>Ege&apos;de 4,8 büyüklüğünde deprem</ht:news_item_title><ht:news_item_source>Haber</ht:news_item_source></ht:news_item></item>
<item><title>Bakan açıklaması</title><ht:approx_traffic>100K+</ht:approx_traffic></item>
<item><title>Fenerbahçe</title><ht:approx_traffic>10K+</ht:approx_traffic></item>
<item><title>Kar tatili</title><ht:approx_traffic>5K+</ht:approx_traffic></item>
</channel></rss>`;

describe('gündem', () => {
  it('RSS ayrıştırma, tekrar eden konu tek kez', () => {
    const list = parseTrendsRss(RSS);
    assert.deepEqual(list.map((t) => t.title), ['Fenerbahçe', 'Bakan açıklaması', 'deprem', 'Kar tatili']);
    assert.equal(list[0].traffic, 200000);
    assert.equal(list[0].newsTitle, "Fenerbahçe Şampiyonlar Ligi'nde 3-1 kazandı");
    assert.equal(list[0].kind, 'spor');
    assert.equal(list[2].kind, 'afet');
    assert.equal(list[1].sensitive, true);
  });

  it('bildirime değer olanlar: hassas, düşük ve görülmüş konular elenir', () => {
    const list = parseTrendsRss(RSS);
    assert.deepEqual(pickNotable(list, new Set()).map((t) => t.title), ['Fenerbahçe', 'deprem']);
    assert.deepEqual(pickNotable(list, new Set(['fenerbahçe'])).map((t) => t.title), ['deprem']);
  });

  it('yardımcılar', () => {
    assert.equal(parseTraffic('2M+'), 2000000);
    assert.equal(parseTraffic('500+'), 500);
    assert.equal(trafficLabel(200000), '200 bin+ arama');
    assert.equal(classifyTrend('A Milli Takım İspanya karşısında').kind, 'spor');
    assert.equal(classifyTrend('İstanbul sel').kind, 'afet');
    assert.equal(classifyTrend('Selin Şekerci').kind, 'genel');
    assert.equal(classifyTrend('Cumhurbaşkanı').sensitive, true);
    assert.ok(isQuietHour(new Date('2026-12-05T21:00:00Z'))); // 00:00 TR
    assert.ok(!isQuietHour(new Date('2026-12-05T09:00:00Z'))); // 12:00 TR
    assert.match(trendNote({ title: 'Milli maç', newsTitle: '', kind: 'spor' }, 'kutlama'), /tebrik/);
  });
});

const NEWS = (items: [string, string, string][]) =>
  `<?xml version="1.0"?><rss version="2.0"><channel>${items
    .map(([title, source, date]) => `<item><title>${title} - ${source}</title><link>https://news.google.com/rss/articles/x</link><pubDate>${date}</pubDate><source url="https://x">${source}</source></item>`)
    .join('')}</channel></rss>`;

describe('kişisel gündem', () => {
  const now = new Date('2026-12-07T09:00:00Z');
  const fresh = 'Mon, 07 Dec 2026 05:00:00 GMT';

  it('şehit ve tatil haberleri sınıflanır; şehit hassas sayılmaz', () => {
    assert.deepEqual(classifyTrend('Pençe-Kilit bölgesinde 2 asker şehit oldu'), { kind: 'sehit', sensitive: false });
    assert.equal(classifyTrend("Ankara'da okullar yarın tatil mi? Valilik açıkladı").kind, 'tatil');
    assert.equal(classifyTrend('Ankara Valiliği: kar nedeniyle eğitime 1 gün ara verildi').kind, 'tatil');
  });

  it('haber RSS: kaynak ayrılır, şehir şartı, eski haber atlanır', () => {
    const xml = NEWS([
      ["Ankara'da kar tatili: okullar tatil edildi", 'Hürriyet', fresh],
      ["İstanbul'da okullar tatil edildi", 'Sabah', fresh],
      ["Ankara'da kar tatili ilan edildi", 'NTV', 'Mon, 01 Dec 2026 05:00:00 GMT'],
    ]);
    const list = parseNewsRss(xml, { needCity: true, needKind: ['tatil'] }, 'Ankara', now);
    assert.equal(list.length, 1);
    assert.equal(list[0].title, "Ankara'da kar tatili: okullar tatil edildi");
    assert.equal(list[0].newsSource, 'Hürriyet');
    assert.ok(list[0].link);
  });

  it('konu ve önem sırası, şehir eşleşmesi', () => {
    assert.ok(mentionsCity("Ankara'da yoğun kar", 'Ankara'));
    assert.ok(!mentionsCity('Kankara köyü', 'Ankara'));
    const tatil = { title: "Ankara'da okullar tatil edildi", newsTitle: '', kind: 'tatil' as const, traffic: 0 };
    const sehit = { title: '2 asker şehit oldu', newsTitle: '', kind: 'sehit' as const, traffic: 0 };
    const genel = { title: 'Asgari ücret açıklandı', newsTitle: '', kind: 'genel' as const, traffic: 500000 };
    assert.deepEqual(topicsOf(tatil, 'Ankara'), ['tatil', 'sehir']);
    assert.deepEqual(topicsOf(genel, 'Ankara'), ['ulke']);
    assert.ok(relevance(tatil, 'Ankara') > relevance(sehit, 'Ankara'));
    assert.ok(relevance(sehit, 'Ankara') > relevance(genel, 'Ankara'));
  });

  it('aynı olayın farklı haberleri tek konu', () => {
    const list = dedupeStories([{ title: "Ankara'da okullar yarın tatil edildi" }, { title: "Ankara'da okullar yarın tatil" }, { title: '2 asker şehit oldu' }]);
    assert.equal(list.length, 2);
  });

  it('bildirim: tür başına günde bir, şehir dışı tatil bildirilmez', () => {
    const news = parseNewsRss(
      NEWS([
        ["Ankara'da okullar tatil edildi", 'A', fresh],
        ["Ankara'da kar tatili uzatıldı", 'B', fresh],
        ["İzmir'de okullar tatil", 'C', fresh],
        ['2 asker şehit oldu', 'D', fresh],
      ]),
      {},
      'Ankara',
      now,
    );
    const a = pickNewsAlerts(news, DEFAULT_TREND_PREFS, new Set(), now);
    assert.deepEqual(a.map((x) => x.key), ['tatil:2026-12-07', 'sehit:2026-12-07']);
    assert.equal(pickNewsAlerts(news, DEFAULT_TREND_PREFS, new Set(['tatil:2026-12-07']), now).length, 1);
    assert.equal(pickNewsAlerts(news, { city: 'Ankara', topics: ['ulke'], breakingSource: 'trt' }, new Set(), now).length, 0);
    assert.ok(!isQuietHour(new Date('2026-12-07T03:30:00Z'), 'tatil')); // 06:30 TR
    assert.ok(isQuietHour(new Date('2026-12-07T03:30:00Z')));
    // Eski kayıt (yeni konular yokken): yeni konular açık gelir.
    assert.deepEqual(parseTrendPrefs('{"city":"İzmir","topics":["sehit","x"]}'), { city: 'İzmir', topics: ['sehit', 'sondakika', 'trafik', 'ekonomi', 'sigorta', 'kultur'], breakingSource: 'trt' });
    // Yeni biçimde kaydedilmişse kullanıcının kapattığı konu kapalı kalır.
    const saved = serializeTrendPrefs({ city: 'İzmir', topics: ['sehit'], breakingSource: 'aa' });
    assert.deepEqual(parseTrendPrefs(saved), { city: 'İzmir', topics: ['sehit'], breakingSource: 'aa' });
    assert.deepEqual(parseTrendPrefs('bozuk'), DEFAULT_TREND_PREFS);
  });
});

describe('son dakika akışı', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  it('RSS ve Atom akışlarını okur, eskileri atlar, en yeniyi öne alır', () => {
    const rss = `<rss><channel>
<item><title><![CDATA[SON DAKİKA: Ankara'da kar yağışı nedeniyle bazı yollar trafiğe kapatıldı]]></title><link>https://ornek.com/a</link><pubDate>Tue, 08 Dec 2026 11:30:00 +0300</pubDate><description><![CDATA[<p>Ankara'da kar yağışı nedeniyle bazı yollar trafiğe kapatıldı. Ekipler çalışıyor.</p>]]></description></item>
<item><title>Akaryakıta indirim geldi</title><link>https://ornek.com/b</link><pubDate>Tue, 08 Dec 2026 11:50:00 +0300</pubDate></item>
<item><title>Eski haber</title><pubDate>Mon, 07 Dec 2026 08:00:00 +0300</pubDate></item>
</channel></rss>`;
    const list = parseFeed(rss, 'TRT Haber', now);
    assert.deepEqual(list.map((x) => x.title), ['Akaryakıta indirim geldi', "Ankara'da kar yağışı nedeniyle bazı yollar trafiğe kapatıldı"]);
    assert.equal(list[1].newsTitle, 'Ekipler çalışıyor.');
    assert.equal(list[1].feed, 'sondakika');
    assert.equal(list[0].kind, 'ekonomi');
    const atom = `<feed><entry><title>Deprem oldu</title><link href="https://ornek.com/c"/><published>2026-12-08T11:00:00Z</published><summary>Kandilli açıkladı</summary></entry></feed>`;
    const a = parseFeed(atom, 'NTV', now);
    assert.equal(a[0].link, 'https://ornek.com/c');
    assert.equal(a[0].kind, 'afet');
    assert.deepEqual(topicsOf(a[0], 'Ankara'), ['sondakika', 'hava']);
  });
  it('yeni konular sınıflanır', () => {
    assert.equal(classifyTrend('Trafik sigortası primlerine yeni düzenleme').kind, 'sigorta');
    assert.equal(classifyTrend('Köprü bakım nedeniyle trafiğe kapatılacak').kind, 'trafik');
    assert.equal(classifyTrend('Asgari ücret açıklandı').kind, 'ekonomi');
  });
});

import { isExpiredPop, pickPopAlerts, POP_RULE } from '../src/lib/trends';
import { angleNote, buildAngleRequest, fallbackAngles, parseAngles } from '../src/lib/trendAngles';
import { newsFallbackScenes } from '../src/lib/newsVisual';
import { findBannedPhrases } from '../src/lib/ai/prompts';

describe('popüler kültür gündemi', () => {
  it('oyun, film, dizi, konser konuları ayrı tür; ülke geneline girmez', () => {
    assert.equal(classifyTrend('GTA 6', 'GTA 6 çıkış tarihi ve fragman').kind, 'kultur');
    assert.equal(classifyTrend('Yeni sezon', 'Netflix dizisinin yeni sezonu yayında').kind, 'kultur');
    assert.equal(classifyTrend('Fenerbahçe maçı').kind, 'spor');
    assert.equal(classifyTrend('Deprem', 'Konser sırasında deprem').kind, 'afet');
    const tp = topicsOf({ title: 'GTA 6', newsTitle: '', kind: 'kultur' }, 'Ankara');
    assert.deepEqual(tp, ['kultur']);
    assert.match(trendNote({ title: 'GTA 6', newsTitle: '', kind: 'kultur' }, 'bilgi'), /logosu, karakteri/);
  });

  it('eski ayarlara popüler kültür açık eklenir; kapattıysa kapalı kalır', () => {
    const old = JSON.stringify({ city: 'Ankara', topics: ['sehit'], breakingSource: 'trt', known: ['sondakika', 'ulke', 'sehir', 'sehit', 'tatil', 'hava', 'trafik', 'ekonomi', 'sigorta', 'spor'] });
    assert.deepEqual(parseTrendPrefs(old).topics, ['sehit', 'kultur']);
    assert.deepEqual(parseTrendPrefs(serializeTrendPrefs({ city: 'Ankara', topics: ['sehit'], breakingSource: 'trt' })).topics, ['sehit']);
  });

  it('48 saat içinde kullanılmayan öneri arşivlenir', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    assert.equal(isExpiredPop({ kind: 'kultur', firstSeen: '2026-12-06T11:00:00Z', status: 'new' }, now), true);
    assert.equal(isExpiredPop({ kind: 'kultur', firstSeen: '2026-12-06T11:00:00Z', status: 'used' }, now), false);
    assert.equal(isExpiredPop({ kind: 'kultur', firstSeen: '2026-12-07T11:00:00Z' }, now), false);
    assert.equal(isExpiredPop({ kind: 'genel', firstSeen: '2026-12-01T11:00:00Z' }, now), false);
  });

  it('bildirim: hassas olmayan, çok aranan, bir kez', () => {
    const base = { newsTitle: '', newsSource: '', kind: 'kultur' as const, sensitive: false };
    const list = [
      { ...base, id: 'gta 6', title: 'GTA 6', traffic: 200000 },
      { ...base, id: 'x', title: 'X', traffic: 500 },
      { ...base, id: 'y', title: 'Y', traffic: 90000, sensitive: true },
    ];
    assert.deepEqual(pickPopAlerts(list, new Set()).map((t) => t.id), ['gta 6']);
    assert.equal(pickPopAlerts(list, new Set(['kultur:gta 6'])).length, 0);
  });

  it('fikirler: istem kuralları, ayrıştırma, hazır fikirler kurallara uyar', () => {
    const r = buildAngleRequest({ title: 'GTA 6', newsTitle: '' });
    assert.ok(r.system.includes(POP_RULE) && /esprili/.test(r.system) && /garanti/.test(r.system));
    const parsed = parseAngles('{"fikirler":[{"ton":"Esprili","baslik":"Kayıt noktası","fikir":"Oyunda var, hayatta yok.","kanca":"Hayatta yeniden başla tuşu yok.","urun":"kasko"},{"ton":"ciddi","baslik":"Garanti ödeme","fikir":"x","kanca":"y"}]}');
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].tone, 'esprili');
    assert.deepEqual(parseAngles('bozuk'), []);
    const fb = fallbackAngles({ title: 'GTA 6' });
    assert.deepEqual(fb.map((a) => a.tone), ['esprili', 'bilgilendirici', 'ciddi']);
    for (const a of fb) assert.deepEqual(findBannedPhrases(`${a.title} ${a.idea} ${a.hook}`), []);
    assert.match(angleNote(fb[0]), /Esprili/);
    assert.equal(newsFallbackScenes({ title: 'GTA 6', newsTitle: '', kind: 'kultur' }).length, 3);
  });
});

describe('Şehir eki', () => {
  it('ses uyumu', () => {
    assert.equal(inCity('Ankara'), "Ankara'da");
    assert.equal(inCity('İzmir'), "İzmir'de");
    assert.equal(inCity('Sivas'), "Sivas'ta");
    assert.equal(inCity('Kocaeli'), "Kocaeli'de");
    assert.equal(inCity('Bursa'), "Bursa'da");
    assert.equal(inCity('Tokat'), "Tokat'ta");
  });
});

describe('Gündem bölümleri', () => {
  const a = { id: 'a', topics: ['sondakika', 'sehir'] as TrendTopic[], kind: 'genel' as const };
  const b = { id: 'b', topics: ['sehir'] as TrendTopic[], kind: 'spor' as const };
  const c = { id: 'c', topics: ['sehir', 'trafik'] as TrendTopic[], kind: 'trafik' as const };
  it('Tümü: haber yalnızca ilk konusunda, boş konu atlanır', () => {
    const r = trendSections(['sondakika', 'sehir', 'trafik', 'spor'], [a], [a, b, c], true);
    assert.deepEqual(r.map((s) => [s.topic, s.items.map((x) => x.id)]), [
      ['sondakika', ['a']],
      ['sehir', ['b', 'c']],
    ]);
  });
  it('tek konu filtresinde tekrar elenmez', () => {
    assert.deepEqual(trendSections(['sehir'], [a], [a, b, c], false)[0].items.map((x) => x.id), ['a', 'b', 'c']);
  });
  it('alt başlıklar türe göre ve sıralı', () => {
    assert.deepEqual(kindGroups([a, b, c]).map((g) => [g.label, g.items.length]), [
      ['Trafik', 1],
      ['Spor', 1],
      ['Genel', 1],
    ]);
  });
});
