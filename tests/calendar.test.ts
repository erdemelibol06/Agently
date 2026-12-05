/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  addDays,
  diffDays,
  formatRange,
  isLeapYear,
  nthWeekdayOfMonth,
  relativeLabel,
  spansForYear,
  upcomingOccurrences,
  weekdayOf,
  type DayDefinition,
} from '../src/lib/calendar/engine';

const config = JSON.parse(readFileSync(new URL('../src/config/ozelGunler.json', import.meta.url), 'utf8')) as {
  days: DayDefinition[];
};

describe('tarih yardımcıları', () => {
  it('yıl geçişinde gün ekler', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(addDays('2027-01-02', -3), '2026-12-30');
  });

  it('artık yılı doğru hesaplar', () => {
    assert.equal(isLeapYear(2028), true);
    assert.equal(isLeapYear(2027), false);
    assert.equal(isLeapYear(2100), false);
    assert.equal(isLeapYear(2000), true);
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  });

  it('gün farkını hesaplar', () => {
    assert.equal(diffDays('2026-12-04', '2027-01-03'), 30);
    assert.equal(diffDays('2026-12-04', '2026-12-04'), 0);
  });

  it('haftanın gününü bulur', () => {
    assert.equal(weekdayOf('2026-12-04'), 5); // Cuma
    assert.equal(weekdayOf('2027-01-03'), 0); // Pazar
  });
});

describe('ayın n. günü', () => {
  it("Anneler Günü: Mayıs'ın 2. pazarı", () => {
    assert.equal(nthWeekdayOfMonth(2027, 5, 0, 2), '2027-05-09');
    assert.equal(nthWeekdayOfMonth(2028, 5, 0, 2), '2028-05-14');
  });

  it("Babalar Günü: Haziran'ın 3. pazarı", () => {
    assert.equal(nthWeekdayOfMonth(2027, 6, 0, 3), '2027-06-20');
  });

  it('ayın son günü kuralı', () => {
    assert.equal(nthWeekdayOfMonth(2027, 5, 1, -1), '2027-05-31');
  });

  it('olmayan 5. hafta null döner', () => {
    assert.equal(nthWeekdayOfMonth(2027, 2, 0, 5), null);
  });
});

describe('kurallar', () => {
  it('sabit 29 Şubat artık olmayan yılda 28 Şubat olur', () => {
    assert.deepEqual(spansForYear({ type: 'fixed', month: 2, day: 29 }, 2027), [
      { start: '2027-02-28', end: '2027-02-28', estimated: false },
    ]);
  });

  it('yılı aşan dönem', () => {
    const [s] = spansForYear({ type: 'range', start: { month: 12, day: 28 }, end: { month: 1, day: 3 } }, 2026);
    assert.deepEqual(s, { start: '2026-12-28', end: '2027-01-03', estimated: false });
  });

  it("Trafik Haftası Mayıs'ın ilk cumartesisinden başlar", () => {
    const def = config.days.find((d) => d.id === 'trafik-haftasi')!;
    assert.deepEqual(spansForYear(def.rule, 2027), [{ start: '2027-05-01', end: '2027-05-07', estimated: false }]);
  });

  it('Sigorta Haftası: tablodaki yıl kesin, diğer yıllar tahmini', () => {
    const def = config.days.find((d) => d.id === 'sigorta-haftasi')!;
    assert.deepEqual(spansForYear(def.rule, 2026), [{ start: '2026-10-05', end: '2026-10-11', estimated: false }]);
    const [y2027] = spansForYear(def.rule, 2027);
    assert.equal(y2027.estimated, true);
    assert.equal(weekdayOf(y2027.start), 1);
    assert.equal(y2027.start, '2027-10-04');
    assert.equal(y2027.end, '2027-10-10');
  });

  it('tabloda olmayan dini gün o yıl hiç görünmez', () => {
    const def = config.days.find((d) => d.id === 'ramazan-bayrami')!;
    assert.deepEqual(spansForYear(def.rule, 2030), []);
  });
});

describe('yaklaşan günler', () => {
  it('pencereye düşen günleri sıralı verir (4 Aralık 2026, 30 gün)', () => {
    const list = upcomingOccurrences(config.days, { from: '2026-12-04', days: 30 });
    const ids = list.map((o) => o.dayId);
    assert.deepEqual(ids, [
      'kadin-haklari-gunu', // 5 Ara
      'regaip-kandili', // 10 Ara
      'yerli-mali-haftasi', // 12 Ara
      'kurtulus-gaziantep', // 25 Ara
      'ataturk-ankarada', // 27 Ara
      'yilbasi', // 1 Oca 2027
      'kurtulus-mersin', // 3 Oca 2027
    ]);
  });

  it('7 günlük pencere', () => {
    // 4 Aralık + 7 gün = 11 Aralık'a kadar (dahil)
    const ids = upcomingOccurrences(config.days, { from: '2026-12-04', days: 7 }).map((o) => o.dayId);
    assert.deepEqual(ids, ['kadin-haklari-gunu', 'regaip-kandili']);
  });

  it('devam eden haftayı da gösterir', () => {
    const list = upcomingOccurrences(config.days, { from: '2026-12-15', days: 7 });
    const week = list.find((o) => o.dayId === 'yerli-mali-haftasi');
    assert.ok(week);
    assert.equal(relativeLabel(week!, '2026-12-15'), 'Devam ediyor');
  });

  it('kapatılan gün listelenmez', () => {
    const ids = upcomingOccurrences(config.days, {
      from: '2026-12-04',
      days: 30,
      disabled: new Set(['regaip-kandili']),
    }).map((o) => o.dayId);
    assert.equal(ids.includes('regaip-kandili'), false);
  });

  it('yıl başını aşan pencerede yeni yılın günlerini bulur', () => {
    const ids = upcomingOccurrences(config.days, { from: '2026-12-28', days: 30 }).map((o) => o.dayId);
    assert.deepEqual(ids, ['yilbasi', 'kurtulus-mersin', 'mirac-kandili', 'kurtulus-adana', 'calisan-gazeteciler', 'berat-kandili']);
  });
});

describe('Türkçe biçimler', () => {
  it('tarih aralığı', () => {
    assert.equal(formatRange('2026-12-12', '2026-12-18'), '12–18 Aralık 2026');
    assert.equal(formatRange('2026-09-25', '2026-10-01'), '25 Eylül – 1 Ekim 2026');
    assert.equal(formatRange('2026-12-05', '2026-12-05'), '5 Aralık 2026');
  });

  it('göreli etiket', () => {
    assert.equal(relativeLabel({ start: '2026-12-04', end: '2026-12-04' }, '2026-12-04'), 'Bugün');
    assert.equal(relativeLabel({ start: '2026-12-05', end: '2026-12-05' }, '2026-12-04'), 'Yarın');
    assert.equal(relativeLabel({ start: '2026-12-10', end: '2026-12-10' }, '2026-12-04'), '6 gün sonra');
  });
});

describe('yapılandırma dosyası', () => {
  it('kimlikler benzersiz ve tüm tablo tarihleri geçerli', () => {
    const ids = new Set<string>();
    for (const d of config.days) {
      assert.equal(ids.has(d.id), false, `tekrarlanan kimlik: ${d.id}`);
      ids.add(d.id);
      for (let y = 2026; y <= 2030; y++) {
        for (const s of spansForYear(d.rule, y)) assert.ok(s.start <= s.end, `${d.id} ${y}: başlangıç bitişten sonra`);
      }
    }
  });
});
