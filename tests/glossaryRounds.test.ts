import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignTerms, missedLabel, missedTerms, parseRound, roundOrder, usedInRound, FIRST_ROUND } from '../src/lib/glossary';

test('tur ayarı okunur, bozuksa ilk tur', () => {
  assert.deepEqual(parseRound(null), FIRST_ROUND);
  assert.deepEqual(parseRound('bozuk'), FIRST_ROUND);
  assert.deepEqual(parseRound('{"start":"2027-03-03","order":["b"],"n":2}'), { start: '2027-03-03', order: ['b'], n: 2 });
});

test('yeni tur: eski turdaki terimler yeniden atanır, başa alınan önce gelir', () => {
  const assigned = new Map([
    ['2027-01-06', 'a'],
    ['2027-01-13', 'b'],
    ['2027-01-20', 'c'],
  ]);
  const ids = ['a', 'b', 'c'];
  // İlk tur bitti: yeni tarihe terim kalmadı.
  assert.equal(assignTerms(['2027-01-27'], assigned, ids, usedInRound(assigned, '')).size, 0);
  // Yeni tur 27 Ocak'ta, "b" başa alındı.
  const round = { start: '2027-01-27', order: ['b'], n: 2 };
  const r = assignTerms(['2027-01-27', '2027-02-03', '2027-02-10', '2027-02-17'], assigned, roundOrder(round, ids), usedInRound(assigned, round.start));
  assert.deepEqual([...r.values()], ['b', 'a', 'c']);
  assert.equal(r.has('2027-02-17'), false);
  // Seride olmayan başa alınmaz.
  assert.deepEqual(roundOrder({ start: '', order: ['x', 'c'], n: 2 }, ids), ['c', 'a', 'b']);
});

test('tur sonu kontrolü: paylaşılmayan, onaylanıp paylaşılmayan ve çıkarılan terimler', () => {
  const assigned = new Map([
    ['2026-12-02', 'eski'], // önceki tur
    ['2027-01-06', 'a'],
    ['2027-01-13', 'b'],
    ['2027-01-20', 'c'],
    ['2027-01-27', 'd'],
    ['2027-02-03', 'e'], // gelecekte, henüz kaçmadı
  ]);
  const m = missedTerms({
    assigned,
    start: '2027-01-01',
    today: '2027-01-30',
    posts: [
      { termId: 'a', occStart: '2027-01-06', shared: true },
      { termId: 'c', occStart: '2027-01-20', shared: false },
      { termId: 'h1', occStart: '2026-11-01', shared: true }, // önceki turda paylaşılmış, bu tur sayılmaz
    ],
    hiddenIds: ['h1', 'b'],
  });
  assert.deepEqual(
    m.map((x) => [x.termId, x.reason]),
    [
      ['b', 'not-shared'],
      ['c', 'approved-not-shared'],
      ['d', 'not-shared'],
      ['h1', 'hidden'],
    ],
  );
  assert.equal(missedLabel(m[1]), 'Onaylanmıştı ama paylaşılmadı');
  assert.equal(missedLabel(m[3]), 'Seriden çıkarmıştınız');
});
