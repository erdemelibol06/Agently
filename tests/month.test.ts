/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crowdedDays, daysInMonth, emptyDays, monthGrid, monthMarks, shiftMonth } from '../src/lib/calendar/month';

describe('aylık takvim', () => {
  it('ızgara pazartesi başlar', () => {
    const g = monthGrid(2026, 12); // 1 Aralık 2026 salı
    assert.deepEqual(g[0].slice(0, 2), [null, '2026-12-01']);
    assert.equal(g.flat().filter(Boolean).length, 31);
    assert.ok(g.every((w) => w.length === 7));
    assert.equal(monthGrid(2026, 2)[0][6], '2026-02-01'); // 1 Şubat 2026 pazar
    assert.equal(daysInMonth(2028, 2), 29);
  });

  it('ay kaydırma yıl sınırını geçer', () => {
    assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
    assert.deepEqual(shiftMonth(2026, 1, -1), { year: 2025, month: 12 });
  });

  it('işaretler: paylaşım planlandığı güne, özel gün başlangıcına; Hazır olan özel gün tekrar gösterilmez', () => {
    const marks = monthMarks(
      [
        { dayId: 'a', name: 'A', start: '2026-12-10', end: '2026-12-10' },
        { dayId: 'b', name: 'B', start: '2026-12-12', end: '2026-12-12' },
      ],
      [
        { id: 1, name: 'A', scheduledAt: '2026-12-09T10:00', status: 'ready' },
        { id: 2, name: 'X', scheduledAt: '2026-12-09T15:00', status: 'shared' },
      ],
      new Set(['a@2026-12-10']),
    );
    assert.equal(marks.get('2026-12-09')!.planned.length, 1);
    assert.equal(marks.get('2026-12-09')!.shared.length, 1);
    assert.equal(marks.get('2026-12-10'), undefined);
    assert.equal(marks.get('2026-12-12')!.days[0].name, 'B');
    assert.deepEqual(crowdedDays(marks), ['2026-12-09']);
    assert.equal(emptyDays(2026, 12, marks, '2026-12-06'), 26 - 2);
  });
});
