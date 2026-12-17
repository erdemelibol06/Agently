import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasRequired, orderFor, parseProdPlan, prodJobRef } from '../src/lib/pool/serverPlan';

const c = (id: string) => ({ providerId: id, providerName: id, modelId: 'm', keyNames: { apiKey: `ai_key_${id}` }, required: ['apiKey'], cost: 0 });

test('üretim planı doğrulanır: anahtar adı yalnızca ai_key_', () => {
  const p = parseProdPlan({
    image: [c('a'), { ...c('b'), keyNames: { apiKey: 'secret_meta_page_token' } }],
    text: [],
    checkers: [{ providerId: 'gemini', providerName: 'G', models: ['x'], keyNames: { apiKey: 'ai_key_gemini' } }],
    jobs: [{ key: 'k@1', dayId: 'k', occStart: '1', day: { name: 'Gün', dateText: '' }, styles: [0, 1] }, { key: 'bad' }],
    excludeUrls: [],
  });
  assert.equal(p?.jobs.length, 1);
  assert.deepEqual(p?.image[1].keyNames, {});
  assert.equal(parseProdPlan({}), null);
});

test('sıra, iş kimliği ve zorunlu anahtar', () => {
  assert.deepEqual(orderFor([c('a'), c('b'), c('c')], 'a').map((x) => x.providerId), ['b', 'c', 'a']);
  assert.equal(prodJobRef({ key: 'k@1', styles: [1, 2] }), 'k@1|1,2');
  assert.equal(hasRequired(c('a'), {}), false);
  assert.equal(hasRequired(c('a'), { apiKey: 'x' }), true);
});
