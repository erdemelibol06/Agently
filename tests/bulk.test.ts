/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bulkStatus, bulkWindow, defaultSelection, type BulkInput } from '../src/lib/pool/bulk';

const row = (p: Partial<BulkInput>): BulkInput => ({ key: 'k', start: '2026-12-10', hasPost: false, itemCount: 3, hasText: true, bannedCount: 0, sourceIssueCount: 0, done: true, ...p });

describe('toplu hazırlama', () => {
  it('gün durumları', () => {
    assert.equal(bulkStatus(row({})), 'ready');
    assert.equal(bulkStatus(row({ hasText: false })), 'needs-text');
    assert.equal(bulkStatus(row({ bannedCount: 1 })), 'banned');
    assert.equal(bulkStatus(row({ sourceIssueCount: 2 })), 'source');
    assert.equal(bulkStatus(row({ itemCount: 0, done: false })), 'waiting');
    assert.equal(bulkStatus(row({ itemCount: 0, done: true })), 'no-image');
    assert.equal(bulkStatus(row({ itemCount: 0, hasText: false })), 'no-image', 'görsel yoksa metin durumuna bakılmaz');
  });

  it('pencere: 14 gün, onaylananlar ve geçmiş hariç, tarih sırasıyla', () => {
    const list = [
      row({ key: 'c', start: '2026-12-19' }),
      row({ key: 'gecmis', start: '2026-12-05' }),
      row({ key: 'a', start: '2026-12-06' }),
      row({ key: 'onayli', start: '2026-12-07', hasPost: true }),
      row({ key: 'uzak', start: '2026-12-20' }),
      row({ key: 'b', start: '2026-12-08' }),
    ];
    assert.deepEqual(bulkWindow(list, '2026-12-06').map((r) => r.key), ['a', 'b', 'c']);
    assert.deepEqual(bulkWindow(list, '2026-12-06', 3).map((r) => r.key), ['a', 'b']);
  });

  it('varsayılan seçim yalnızca onaylanabilir günler', () => {
    const sel = defaultSelection([row({ key: 'a' }), row({ key: 'b', hasText: false }), row({ key: 'c', bannedCount: 1 }), row({ key: 'd', itemCount: 0, done: false })]);
    assert.deepEqual([...sel].sort(), ['a', 'b']);
  });
});
