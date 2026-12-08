/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { captionKey, findOnInstagram, imagesOf, parseMirrorConfig, pickMirrorCandidates, serializeMirrorConfig, type FbPagePost } from '../src/lib/social/igMirror';

const now = new Date('2026-12-08T12:00:00Z');
const at = (min: number) => new Date(now.getTime() - min * 60000).toISOString().replace('Z', '+0000');
const photo = (id: string) => ({ data: [{ type: 'photo', target: { id } }] });

describe('Instagram aktarımı', () => {
  it('gizli değer gidip gelir', () => {
    const c = { pageId: '1', igId: '2', token: 'T', appId: '9' };
    assert.deepEqual(parseMirrorConfig(serializeMirrorConfig(c)), c);
    assert.equal(parseMirrorConfig('{"pageId":"1"}'), null);
    assert.equal(parseMirrorConfig('bozuk'), null);
  });
  it('aday seçimi: uygulama, yaş, görsel, daha önce aktarılmamış', () => {
    const posts: FbPagePost[] = [
      { id: 'a', message: 'Metin a uzun', created_time: at(30), application: { id: 'APP' }, attachments: photo('1') },
      { id: 'b', message: 'Metin b', created_time: at(30), application: { id: 'X' }, attachments: photo('2') },
      { id: 'c', message: 'Metin c', created_time: at(3), application: { id: 'APP' }, attachments: photo('3') },
      { id: 'd', message: 'Metin d', created_time: at(60 * 8), application: { id: 'APP' }, attachments: photo('4') },
      { id: 'e', message: 'Metin e', created_time: at(30), application: { id: 'APP' }, attachments: { data: [{ type: 'video_inline' }] } },
      { id: 'f', message: '', created_time: at(30), application: { id: 'APP' }, attachments: photo('6') },
      { id: 'g', message: 'Metin g', created_time: at(40), application: { id: 'APP' }, attachments: photo('7') },
    ];
    assert.deepEqual(pickMirrorCandidates(posts, { appId: 'APP', done: new Set(['g']), now }).map((p) => p.id), ['a']);
    assert.deepEqual(pickMirrorCandidates(posts, { appId: null, done: new Set(), now }).map((p) => p.id), ['g', 'a', 'b']);
  });
  it('karusel görselleri ve video', () => {
    assert.deepEqual(imagesOf({ id: 'x', attachments: { data: [{ type: 'album', subattachments: { data: [{ type: 'photo', target: { id: '1' } }, { type: 'photo', target: { id: '2' } }] } }] } })?.map((i) => i.photoId), ['1', '2']);
    assert.equal(imagesOf({ id: 'y', attachments: { data: [{ type: 'video_autoplay' }] } }), null);
  });
  it('Instagram eşleşmesi: hashtag ve boşluk farkı yok sayılır, eski gönderi sayılmaz', () => {
    assert.equal(captionKey('Kış  lastiği! #kasko'), captionKey('kış lastiği #sigorta'));
    const media = [
      { id: '1', caption: 'Kış lastiği zamanı geldi #kasko', timestamp: at(60) },
      { id: '2', caption: 'Eski paylaşım metni burada', timestamp: at(60 * 24 * 400) },
    ];
    assert.equal(findOnInstagram('Kış lastiği zamanı geldi #sigorta #ankara', media, now)?.id, '1');
    assert.equal(findOnInstagram('Eski paylaşım metni burada', media, now), null);
  });
});
