/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import { keyOf, planJobs } from '../src/lib/pool/plan';

const occ = [
  { dayId: 'a', start: '2026-12-05', end: '2026-12-05' },
  { dayId: 'b', start: '2026-12-12', end: '2026-12-18' },
  { dayId: 'c', start: '2026-12-31', end: '2026-12-31' },
];

describe('üretim kuyruğu', () => {
  it('her gün için 3 tarz planlanır, tarih sırası korunur', () => {
    const jobs = planJobs(occ, [], []);
    assert.deepEqual(jobs.map((j) => j.occurrence.dayId), ['a', 'b', 'c']);
    assert.deepEqual(jobs[0].styles, [0, 1, 2]);
  });

  it('tamamlanan ve seçimi yapılan günler atlanır', () => {
    const jobs = planJobs(
      occ,
      [{ dayId: 'a', occStart: '2026-12-05', status: 'done' }],
      [{ dayId: 'b', occStart: '2026-12-12', style: 1, selected: true }],
    );
    assert.deepEqual(jobs.map((j) => j.occurrence.dayId), ['c']);
  });

  it('yarım kalan günde yalnızca eksik tarzlar üretilir', () => {
    const jobs = planJobs(occ.slice(0, 1), [], [{ dayId: 'a', occStart: '2026-12-05', style: 0, selected: false }]);
    assert.deepEqual(jobs[0].styles, [1, 2]);
  });

  it('stok ve dışarıdan görseller de 3 alternatife sayılır', () => {
    const items = [
      { dayId: 'a', occStart: '2026-12-05', style: null, selected: false },
      { dayId: 'a', occStart: '2026-12-05', style: null, selected: false },
    ];
    assert.deepEqual(planJobs(occ.slice(0, 1), [], items)[0].styles, [0]);
  });

  it('Yenile ile öncelik verilen gün başa alınır', () => {
    const jobs = planJobs(occ, [], [], keyOf('c', '2026-12-31'));
    assert.deepEqual(jobs.map((j) => j.occurrence.dayId), ['c', 'a', 'b']);
  });

  it('farklı yıllardaki aynı gün ayrı tutulur', () => {
    const jobs = planJobs(
      [{ dayId: 'a', start: '2027-12-05', end: '2027-12-05' }],
      [{ dayId: 'a', occStart: '2026-12-05', status: 'done' }],
      [],
    );
    assert.equal(jobs.length, 1);
  });
});

test('kaldırılan görselin yerine eksik alternatif, önceki sağlayıcı sona alınarak üretilir', () => {
  const o = [{ dayId: 'a', start: '2026-12-05', end: '2026-12-05' }];
  const items = [
    { dayId: 'a', occStart: '2026-12-05', style: 0, selected: false },
    { dayId: 'a', occStart: '2026-12-05', style: 2, selected: false },
  ];
  const jobs = planJobs(o, [{ dayId: 'a', occStart: '2026-12-05', status: 'pending', avoidProvider: 'gemini' }], items);
  assert.deepEqual(jobs[0].styles, [1]);
  assert.equal(jobs[0].avoidProvider, 'gemini');
  assert.equal(planJobs(o, [{ dayId: 'a', occStart: '2026-12-05', status: 'done' }], items).length, 0);
});
