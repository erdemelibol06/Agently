/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyTrend, dedupeStories, DEFAULT_TREND_PREFS, isQuietHour, mentionsCity, parseNewsRss, parseTraffic, parseTrendPrefs, parseTrendsRss, pickNewsAlerts, pickNotable, relevance, topicsOf, trafficLabel, trendNote } from '../src/lib/trends';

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
    assert.equal(pickNewsAlerts(news, { city: 'Ankara', topics: ['ulke'] }, new Set(), now).length, 0);
    assert.ok(!isQuietHour(new Date('2026-12-07T03:30:00Z'), 'tatil')); // 06:30 TR
    assert.ok(isQuietHour(new Date('2026-12-07T03:30:00Z')));
    assert.deepEqual(parseTrendPrefs('{"city":"İzmir","topics":["sehit","x"]}'), { city: 'İzmir', topics: ['sehit'] });
    assert.deepEqual(parseTrendPrefs('bozuk'), DEFAULT_TREND_PREFS);
  });
});
