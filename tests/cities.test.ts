/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addressesMention, effectiveDisabled } from '../src/lib/calendar/cities';
import type { DayDefinition } from '../src/lib/calendar/engine';

const DAYS: DayDefinition[] = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')).days;

describe('şehir günleri', () => {
  it('adreste şehir adı Türkçe karakterden bağımsız bulunur', () => {
    assert.ok(addressesMention('İzmir', ['Alsancak Mah. Konak/IZMIR']));
    assert.ok(addressesMention('Şanlıurfa', ['Haliliye / sanliurfa']));
    assert.ok(!addressesMention('Kars', ['Karşıyaka / İzmir']));
    assert.ok(addressesMention('Ankara', ['Kızılay Mah., Çankaya/Ankara']));
  });

  it('acentenin şehri dışındaki kurtuluş günleri varsayılan kapalı, tercih korunur', () => {
    const off = effectiveDisabled(DAYS, new Map([['kurtulus-bursa', true], ['yilbasi', false]]), ['Çankaya / Ankara']);
    assert.ok(!off.has('ataturk-ankarada'));
    assert.ok(off.has('kurtulus-izmir'));
    assert.ok(!off.has('kurtulus-bursa'));
    assert.ok(off.has('yilbasi'));
    assert.ok(!off.has('10-kasim'));
  });

  it('gün listesi tutarlı: benzersiz kimlik, şehir günlerinde şehir bilgisi', () => {
    const ids = new Set<string>();
    for (const d of DAYS) {
      assert.ok(!ids.has(d.id), d.id);
      ids.add(d.id);
      if (d.category === 'yerel') assert.ok(d.city, d.id);
    }
    assert.ok(DAYS.length >= 90);
    for (const id of ['istanbulun-fethi', 'polis-haftasi', 'avukatlar-gunu', 'tip-bayrami', 'hemsireler-gunu', 'muhtarlar-gunu']) assert.ok(ids.has(id), id);
  });
});
