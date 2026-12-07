import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { quickTemplates } from '../src/lib/templates/quick';

const enabled = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

describe('quickTemplates', () => {
  it('şu anki şablon ilk sırada, sonra en çok kullanılanlar', () => {
    const r = quickTemplates({ enabled, current: 'g', defaults: ['a'], used: ['c', 'c', 'e', null, 'c', 'e', 'f'] });
    assert.deepEqual(r.top, ['g', 'c', 'e', 'f', 'a']);
    assert.deepEqual(r.rest, ['b', 'd']);
  });

  it('kullanım yoksa varsayılan, ağırlık, sonra ayar sırası', () => {
    const r = quickTemplates({ enabled, current: 'a', defaults: ['d'], used: [], weights: { f: 2 }, count: 4 });
    assert.deepEqual(r.top, ['a', 'd', 'f', 'b']);
    assert.equal(r.top.length + r.rest.length, enabled.length);
  });

  it('kapalı ama seçili şablon da listede yer alır', () => {
    const r = quickTemplates({ enabled: ['a', 'b'], current: 'z', defaults: [], used: [] });
    assert.deepEqual(r.top, ['z', 'a', 'b']);
    assert.deepEqual(r.rest, []);
  });
});
