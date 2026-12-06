/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextMondayAt, weekOf, weeklyText } from '../src/lib/weekly';

describe('haftalık özet', () => {
  it('bir sonraki pazartesi 09.00', () => {
    const sun = new Date(2026, 11, 6, 15, 0); // 6 Aralık 2026 pazar
    assert.equal(nextMondayAt(sun).toString(), new Date(2026, 11, 7, 9, 0).toString());
    const monEarly = new Date(2026, 11, 7, 8, 0);
    assert.equal(nextMondayAt(monEarly).toString(), new Date(2026, 11, 7, 9, 0).toString());
    const monLate = new Date(2026, 11, 7, 10, 0);
    assert.equal(nextMondayAt(monLate).toString(), new Date(2026, 11, 14, 9, 0).toString());
    const wed = new Date(2026, 11, 30, 12, 0);
    assert.equal(nextMondayAt(wed).toString(), new Date(2027, 0, 4, 9, 0).toString());
  });

  it('hafta aralığı ay sınırını geçer', () => {
    assert.deepEqual(weekOf(new Date(2026, 11, 28, 9)), { from: '2026-12-28', to: '2027-01-03' });
  });

  it('metinler', () => {
    assert.equal(weeklyText({ planned: 0, pending: 0 }).title, 'Bu hafta sakin');
    const a = weeklyText({ planned: 3, pending: 1, firstName: 'Kasko nedir?' });
    assert.equal(a.body, 'Bu hafta 3 paylaşım planlı, 1 içerik onay bekliyor. İlki: Kasko nedir? Dokunun, birlikte hazırlayalım.');
    assert.equal(a.url, '/toplu-hazirla');
    assert.equal(weeklyText({ planned: 2, pending: 0 }).url, '/takvim');
    assert.equal(weeklyText({ planned: 1, pending: 0, firstName: 'Yılbaşı' }).body, 'Bu hafta 1 paylaşım planlı. İlki: Yılbaşı.');
  });
});
