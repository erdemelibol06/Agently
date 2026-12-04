/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPostTextRequest, cleanPostText } from '../src/lib/ai/prompts';
import { defaultScheduleFor, fromLocalStamp, toLocalStamp } from '../src/lib/schedule';

describe('paylaşım zamanı', () => {
  it('gelecekteki gün için saat 10.00', () => {
    assert.equal(defaultScheduleFor('2026-12-24', new Date(2026, 11, 4, 22, 0)), '2026-12-24T10:00');
  });
  it('saat geçtiyse 15 dk sonrası, 5 dakikaya yuvarlanır', () => {
    assert.equal(defaultScheduleFor('2026-12-04', new Date(2026, 11, 4, 14, 2)), '2026-12-04T14:20');
    assert.equal(defaultScheduleFor('2026-12-01', new Date(2026, 11, 4, 23, 50)), '2026-12-05T00:05');
  });
  it('yerel zaman damgası gidiş-dönüş', () => {
    const d = new Date(2027, 0, 9, 8, 5);
    assert.equal(toLocalStamp(d), '2027-01-09T08:05');
    assert.equal(fromLocalStamp('2027-01-09T08:05').getTime(), d.getTime());
  });
});

describe('metin', () => {
  it('model çıktısı temizlenir', () => {
    assert.equal(cleanPostText('Metin: "Öğretmenlerimizin gününü kutlarız. #ÖğretmenlerGünü"'), 'Öğretmenlerimizin gününü kutlarız.');
  });
  it('dini ve milli günlerde satış yasağı komutta', () => {
    assert.match(buildPostTextRequest({ name: 'Kurban Bayramı', dateText: '', category: 'dini' }).user, /satış ifadesi KULLANMA/);
    assert.match(buildPostTextRequest({ name: 'Cumhuriyet Bayramı', dateText: '', category: 'milli' }).user, /satış ifadesi KULLANMA/);
  });
  it('yenilemede önceki metin verilir', () => {
    assert.match(buildPostTextRequest({ name: 'X', dateText: '' }, 'eski metin').user, /eski metin/);
  });
});
