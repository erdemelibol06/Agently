/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatTry, isStale, parseOpenEr, parseTcmb } from '../src/lib/fx';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="05.12.2026" Date="12/05/2026" Bulten_No="2026/230">
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD">
    <Unit>1</Unit>
    <Isim>ABD DOLARI</Isim>
    <CurrencyName>US DOLLAR</CurrencyName>
    <ForexBuying>41.1234</ForexBuying>
    <ForexSelling>41.2000</ForexSelling>
    <BanknoteBuying>41.0946</BanknoteBuying>
    <BanknoteSelling>41.2618</BanknoteSelling>
  </Currency>
  <Currency CrossOrder="1" Kod="JPY" CurrencyCode="JPY">
    <Unit>100</Unit>
    <ForexSelling>27.5</ForexSelling>
  </Currency>
</Tarih_Date>`;

describe('dolar kuru', () => {
  it('TCMB döviz satış kuru okunur', () => {
    const fx = parseTcmb(XML)!;
    assert.equal(fx.rate, 41.2);
    assert.equal(fx.date, '05.12.2026');
    assert.equal(fx.source, 'TCMB');
    assert.equal(parseTcmb('<Tarih_Date></Tarih_Date>'), null);
  });

  it('yedek kaynak okunur; bozuk yanıt null', () => {
    const fx = parseOpenEr({ result: 'success', rates: { TRY: 41.5 }, time_last_update_utc: 'Sat, 05 Dec 2026 00:02:31 +0000' })!;
    assert.equal(fx.rate, 41.5);
    assert.equal(fx.date, '05.12.2026');
    assert.equal(parseOpenEr({ result: 'error' }), null);
    assert.equal(parseOpenEr(null), null);
  });

  it('6 saatten eski kur yenilenir', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    assert.equal(isStale(null, now), true);
    assert.equal(isStale({ rate: 1, date: '', source: 'TCMB', fetchedAt: '2026-12-05T08:00:00Z' }, now), false);
    assert.equal(isStale({ rate: 1, date: '', source: 'TCMB', fetchedAt: '2026-12-05T05:00:00Z' }, now), true);
  });

  it('TL biçimi', () => {
    assert.equal(formatTry(1.6892), '₺1,69');
    assert.equal(formatTry(65.92), '₺65,92');
    assert.equal(formatTry(1234.5), '₺1.235');
  });
});
