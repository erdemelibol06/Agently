/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  containerState,
  explainGraphError,
  fbWindow,
  formBody,
  largestImageUrl,
  limitCaption,
  parseAccounts,
  parseMetaConfig,
  postSignature,
  readGraphError,
} from '../src/lib/social/meta';

describe('Meta otomatik paylaşım', () => {
  it('Sayfalar ve bağlı Instagram hesabı okunur', () => {
    const pages = parseAccounts({
      data: [
        { id: '1', name: 'Acente', access_token: 'tok1', instagram_business_account: { id: '17', username: 'acente' } },
        { id: '2', name: 'Diğer', access_token: 'tok2' },
        { id: '3', name: 'Anahtarsız' },
      ],
    });
    assert.equal(pages.length, 2);
    assert.deepEqual(pages[0].ig, { id: '17', username: 'acente' });
    assert.equal(pages[1].ig, null);
    assert.deepEqual(parseAccounts({ error: {} }), []);
  });

  it('Facebook zaman penceresi', () => {
    const now = new Date('2026-12-05T10:00:00Z');
    const at = (min: number) => new Date(now.getTime() + min * 60_000);
    assert.equal(fbWindow(at(-1), now), 'past');
    assert.equal(fbWindow(at(5), now), 'now');
    assert.equal(fbWindow(at(10), now), 'schedule');
    assert.equal(fbWindow(at(29 * 24 * 60), now), 'schedule');
    assert.equal(fbWindow(at(31 * 24 * 60), now), 'later');
  });

  it('imza saat, metin ya da dosya değişince değişir', () => {
    const base = { scheduledAt: '2026-12-10T10:00', caption: 'Metin', files: ['a.jpg'] };
    const s = postSignature(base);
    assert.equal(postSignature({ ...base }), s);
    assert.notEqual(postSignature({ ...base, scheduledAt: '2026-12-10T11:00' }), s);
    assert.notEqual(postSignature({ ...base, caption: 'Metin.' }), s);
    assert.notEqual(postSignature({ ...base, files: ['b.jpg'] }), s);
  });

  it('Instagram açıklaması 30 etiket ve 2200 karakterle sınırlanır', () => {
    const tags = Array.from({ length: 35 }, (_, i) => `#etiket${i}`).join(' ');
    const out = limitCaption(`Merhaba\n\n${tags}`);
    assert.equal((out.match(/#/g) ?? []).length, 30);
    assert.ok(out.startsWith('Merhaba\n\n#etiket0'));
    assert.ok(!out.includes('#etiket30'));
    assert.equal(limitCaption('a'.repeat(3000)).length, 2200);
    assert.equal(limitCaption('Sigorta #Güvence #İş'), 'Sigorta #Güvence #İş');
  });

  it('en büyük görsel adresi ve kapsayıcı durumu', () => {
    assert.equal(largestImageUrl({ images: [{ source: 'k', width: 320 }, { source: 'b', width: 1080 }] }), 'b');
    assert.equal(largestImageUrl({}), null);
    assert.equal(containerState({ status_code: 'FINISHED' }), 'ready');
    assert.equal(containerState({ status_code: 'ERROR' }), 'error');
    assert.equal(containerState({ status_code: 'IN_PROGRESS' }), 'wait');
  });

  it('hata metinleri Türkçe', () => {
    const e = readGraphError({ error: { code: 190, message: 'Error validating access token' } })!;
    assert.match(explainGraphError(e), /yeniden bağlanın/);
    assert.match(explainGraphError({ code: 200, subcode: null, message: 'x' }), /İzin eksik/);
    assert.equal(readGraphError({ id: '1' }), null);
  });

  it('ayar ve form gövdesi', () => {
    assert.equal(parseMetaConfig(null), null);
    assert.equal(parseMetaConfig('bozuk'), null);
    const c = parseMetaConfig(JSON.stringify({ pageId: '1', pageName: 'A' }))!;
    assert.equal(c.autoFacebook, true);
    assert.equal(c.autoInstagram, true);
    assert.equal(c.igStory, false);
    assert.equal(c.igId, null);
    assert.equal(formBody({ a: 'x y', b: undefined, c: 1 }), 'a=x%20y&c=1');
  });
});
