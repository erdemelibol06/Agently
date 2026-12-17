import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueLiJobs, liJobRef, parseLiQueue } from '../src/lib/social/linkedinQueue';

const job = (o: Record<string, unknown> = {}) => ({ postId: 1, at: 1000, commentary: 'Merhaba', alt: 'x', files: ['img-a.jpg'], ...o });

test('LinkedIn sırası doğrulanır', () => {
  const q = parseLiQueue({ token: 't', sub: 'abc_1', jobs: [job(), job({ postId: 'x' }), job({ files: ['../etc.jpg'] }), job({ commentary: ' ' })] });
  assert.equal(q?.jobs.length, 1);
  assert.equal(parseLiQueue({ token: 't', sub: 'bad sub', jobs: [] }), null);
  assert.equal(parseLiQueue(null), null);
});

test('saati gelen işler: 6 saat içinde ve yapılmamış', () => {
  const H = 3600_000;
  const jobs = [job({ postId: 1, at: 10 * H }), job({ postId: 2, at: 2 * H }), job({ postId: 3, at: 13 * H }), job({ postId: 4, at: 9 * H })];
  const done = new Set([liJobRef({ postId: 4, at: 9 * H })]);
  assert.deepEqual(dueLiJobs(jobs, 12 * H, done).map((j) => j.postId), [1]);
});
