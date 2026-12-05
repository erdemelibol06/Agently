/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { passRate, smartOrder, topicGroupOf, type ImageStat } from '../src/lib/ai/smartOrder';

const st = (providerId: string, group: ImageStat['group'], accepted: number, rejected: number): ImageStat => ({ providerId, group, accepted, rejected });

describe('akıllı görsel sırası', () => {
  it('konu türü', () => {
    assert.equal(topicGroupOf('sozluk'), 'sozluk');
    assert.equal(topicGroupOf('urun'), 'urun');
    assert.equal(topicGroupOf('milli'), 'gun');
    assert.equal(topicGroupOf(undefined), 'gun');
  });

  it('geçmişi yoksa kullanıcının sırası aynen korunur', () => {
    assert.deepEqual(smartOrder(['a', 'b', 'c'], [], 'urun'), ['a', 'b', 'c']);
  });

  it('başarılı model öne, başarısız model sona geçer', () => {
    const stats = [st('a', 'urun', 0, 6), st('c', 'urun', 7, 1)];
    assert.deepEqual(smartOrder(['a', 'b', 'c'], stats, 'urun'), ['c', 'b', 'a']);
  });

  it('başka konu türünün geçmişi bu türü etkilemez', () => {
    const stats = [st('c', 'sozluk', 9, 0)];
    assert.deepEqual(smartOrder(['a', 'b', 'c'], stats, 'urun'), ['a', 'b', 'c']);
  });

  it('az örnek (3 altı) sıralamayı değiştirmez', () => {
    assert.deepEqual(smartOrder(['a', 'b'], [st('b', 'gun', 2, 0)], 'gun'), ['a', 'b']);
  });

  it('yakın oranlarda kullanıcının sırası korunur', () => {
    const stats = [st('a', 'gun', 7, 3), st('b', 'gun', 7, 2)];
    assert.equal(Math.round(passRate(stats[0]) * 10), Math.round(passRate(stats[1]) * 10));
    assert.deepEqual(smartOrder(['a', 'b'], stats, 'gun'), ['a', 'b']);
  });
});
