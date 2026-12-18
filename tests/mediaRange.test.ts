import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRange } from '../server/src/range';

test('bayt aralığı (iPhone video oynatma)', () => {
  assert.equal(parseRange(null, 100), null);
  assert.deepEqual(parseRange('bytes=0-1', 100), { start: 0, end: 1 });
  assert.deepEqual(parseRange('bytes=50-', 100), { start: 50, end: 99 });
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange('bytes=10-500', 100), { start: 10, end: 99 });
  assert.equal(parseRange('bytes=200-300', 100), 'bad');
  assert.equal(parseRange('bytes=0-1,5-6', 100), null);
});
