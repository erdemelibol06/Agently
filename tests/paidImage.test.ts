/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { generateImage } from '../src/lib/ai/adapters';

type Call = { url: string; init: any };
const realFetch = globalThis.fetch;
let calls: Call[] = [];

function mockFetch(responses: unknown[]) {
  calls = [];
  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url: String(url), init });
    const body = responses.shift();
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

const req = { prompt: 'a calm living room', stockQuery: 'living room' };

describe('ücretli görsel sağlayıcıları', () => {
  it('OpenAI: önerilen model, dikey boyut, base64 yanıt', async () => {
    mockFetch([{ data: [{ b64_json: 'iVBORabc' }] }]);
    const r = await generateImage('openai-image', 'gpt-image-2.6', { apiKey: 'k' }, req);
    assert.equal(calls[0].url, 'https://api.openai.com/v1/images/generations');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.model, 'gpt-image-2.6');
    assert.equal(body.size, '1024x1536');
    assert.deepEqual(r.image, { type: 'base64', data: 'iVBORabc', mimeType: 'image/png' });
  });

  it('kullanıcının yazdığı model adı önerilenin yerine geçer', async () => {
    mockFetch([{ data: [{ url: 'https://x/y.png' }] }]);
    await generateImage('xai-image', 'grok-imagine-image-2.0', { apiKey: 'k', model: ' grok-new ' }, req);
    assert.equal(JSON.parse(calls[0].init.body).model, 'grok-new');
  });

  it('Black Forest Labs: kuyruk ve sonuç sorgusu', async () => {
    mockFetch([{ id: 'j1', polling_url: 'https://api.bfl.ai/v1/get_result?id=j1' }, { status: 'Ready', result: { sample: 'https://cdn/x.jpg' } }]);
    const r = await generateImage('bfl', 'flux-2-pro', { apiKey: 'k' }, req);
    assert.equal(calls[0].url, 'https://api.bfl.ai/v1/flux-2-pro');
    assert.equal(calls[0].init.headers['x-key'], 'k');
    assert.equal(calls[1].url, 'https://api.bfl.ai/v1/get_result?id=j1');
    assert.deepEqual(r.image, { type: 'url', url: 'https://cdn/x.jpg' });
  });

  it('Zhipu CogView (ücretsiz): uç, model ve dikey boy', async () => {
    mockFetch([{ data: [{ url: 'https://cdn/z.png' }] }]);
    const r = await generateImage('zhipu-cogview', 'cogview-3-flash', { apiKey: 'k' }, req);
    assert.equal(calls[0].url, 'https://open.bigmodel.cn/api/paas/v4/images/generations');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer k');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.model, 'cogview-3-flash');
    assert.equal(body.size, '864x1152');
    assert.deepEqual(r.image, { type: 'url', url: 'https://cdn/z.png' });
  });

  it('Stability: form verisi, 4:5, base64 yanıt', async () => {
    mockFetch([{ image: '/9j/abc' }]);
    const r = await generateImage('stability', 'ultra', { apiKey: 'k' }, req);
    assert.equal(calls[0].url, 'https://api.stability.ai/v2beta/stable-image/generate/ultra');
    assert.ok(calls[0].init.body instanceof FormData);
    assert.equal((calls[0].init.body as FormData).get('aspect_ratio'), '4:5');
    assert.equal(r.image.type, 'base64');
  });

  it('Ideogram ve fal.ai: adres yanıtı', async () => {
    mockFetch([{ data: [{ url: 'https://ideo/x.png' }] }]);
    const a = await generateImage('ideogram', 'ideogram-v3', { apiKey: 'k' }, req);
    assert.equal(calls[0].init.headers['Api-Key'], 'k');
    assert.deepEqual(a.image, { type: 'url', url: 'https://ideo/x.png' });
    mockFetch([{ images: [{ url: 'https://fal/x.jpg' }] }]);
    const b = await generateImage('fal', 'fal-ai/flux-2-pro', { apiKey: 'k' }, req);
    assert.equal(calls[0].url, 'https://fal.run/fal-ai/flux-2-pro');
    assert.equal(calls[0].init.headers.Authorization, 'Key k');
    assert.deepEqual(b.image, { type: 'url', url: 'https://fal/x.jpg' });
  });
});

import { analyzeImage } from '../src/lib/ai/adapters';

describe('görsel denetimi istekleri', () => {
  const v = { system: 's', user: 'u', imageBase64: 'QUJD', mimeType: 'image/jpeg' };
  it('Gemini: görsel satır içi gönderilir, JSON istenir', async () => {
    mockFetch([{ candidates: [{ content: { parts: [{ text: '{"score":8,"fits":true}' }] } }] }]);
    const text = await analyzeImage('gemini', 'gemini-flash-lite-latest', { apiKey: 'k' }, v);
    assert.match(calls[0].url, /gemini-flash-lite-latest:generateContent$/);
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.contents[0].parts[0].inlineData.data, 'QUJD');
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.match(text, /fits/);
  });
  it('OpenRouter: OpenAI biçimi, görsel data adresi olarak', async () => {
    mockFetch([{ choices: [{ message: { content: '{"score":3,"fits":false}' } }] }]);
    await analyzeImage('openrouter', 'google/gemma-3-27b-it:free', { apiKey: 'k' }, v);
    const body = JSON.parse(calls[0].init.body);
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(body.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,QUJD');
    assert.equal(body.response_format, undefined);
  });
});
