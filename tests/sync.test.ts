import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentHash, decideSync, decodeSnapshot, encodeSnapshot, syncTables } from '../src/lib/sync';

test('syncTables: cihaza özel ayarlar çıkar, tablolar sıralanır', () => {
  const t = syncTables({ posts: [{ id: 1 }], app_settings: [{ key: 'sync_version', value: '3' }, { key: 'tone', value: 'x' }, { key: 'social_meta', value: '{}' }] });
  assert.deepEqual(Object.keys(t), ['app_settings', 'posts']);
  assert.deepEqual(t.app_settings, [{ key: 'tone', value: 'x' }]);
});

test('contentHash: aynı metin aynı, farklı metin farklı', () => {
  assert.equal(contentHash('abc'), contentHash('abc'));
  assert.notEqual(contentHash('abc'), contentHash('abd'));
  assert.equal(contentHash('').length, 16);
});

test('encode/decode gidiş-dönüş', () => {
  const b = { app: 'agently-yedek' as const, format: 2, schema: 5, createdAt: 'x', tables: { a: [{ k: 'ş' }] }, media: {} };
  assert.deepEqual(decodeSnapshot(encodeSnapshot(b)), b);
});

test('decideSync', () => {
  assert.equal(decideSync({ localVersion: 2, serverVersion: 2, dirty: false }), 'none');
  assert.equal(decideSync({ localVersion: 2, serverVersion: 2, dirty: true }), 'push');
  assert.equal(decideSync({ localVersion: 1, serverVersion: 2, dirty: false }), 'pull');
  assert.equal(decideSync({ localVersion: 1, serverVersion: 2, dirty: true }), 'conflict');
  assert.equal(decideSync({ localVersion: 0, serverVersion: 0, dirty: true }), 'push');
});

test('hashInput: önbellekler değişiklik sayılmaz', async () => {
  const { hashInput } = await import('../src/lib/sync');
  const a = hashInput({ app_settings: [{ key: 'fx_usd_try', value: '1' }, { key: 'tone', value: 'a' }], trends: [{ id: 1 }] });
  const b = hashInput({ app_settings: [{ key: 'fx_usd_try', value: '2' }, { key: 'tone', value: 'a' }], trends: [{ id: 2 }] });
  const c = hashInput({ app_settings: [{ key: 'fx_usd_try', value: '2' }, { key: 'tone', value: 'b' }], trends: [{ id: 2 }] });
  assert.equal(a, b);
  assert.notEqual(b, c);
});
