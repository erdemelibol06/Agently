/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyTrend, isQuietHour, parseTraffic, parseTrendsRss, pickNotable, trafficLabel, trendNote } from '../src/lib/trends';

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
