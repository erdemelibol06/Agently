/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { captionKey, findOnInstagram, imagesOf, matchFacebookPost, parseMirrorConfig, pickMirrorCandidates, serializeMirrorConfig, type FbPagePost } from '../src/lib/social/igMirror';

const now = new Date('2026-12-08T12:00:00Z');
const at = (min: number) => new Date(now.getTime() - min * 60000).toISOString().replace('Z', '+0000');
const photo = (id: string) => ({ data: [{ type: 'photo', target: { id } }] });

describe('Instagram aktarımı', () => {
  it('gizli değer gidip gelir', () => {
    const c = { pageId: '1', igId: '2', token: 'T', appId: '9', maxTags: 10, fbStory: false, igStory: false };
    assert.deepEqual(parseMirrorConfig(serializeMirrorConfig(c)), c);
    // Eski anahtar (maxTags yok): Instagram sınırı 5 sayılır.
    assert.equal(parseMirrorConfig('{"pageId":"1","igId":"2","token":"T"}')?.maxTags, 5);
    assert.equal(parseMirrorConfig('{"pageId":"1"}'), null);
    assert.equal(parseMirrorConfig('bozuk'), null);
  });
  it('aday seçimi: uygulama, yaş, görsel, daha önce aktarılmamış', () => {
    const posts: FbPagePost[] = [
      { id: 'a', message: 'Metin a uzun', created_time: at(30), application: { id: 'APP' }, attachments: photo('1') },
      { id: 'b', message: 'Metin b', created_time: at(30), application: { id: 'X' }, attachments: photo('2') },
      { id: 'c', message: 'Metin c', created_time: at(3), application: { id: 'APP' }, attachments: photo('3') },
      { id: 'd', message: 'Metin d', created_time: at(60 * 25), application: { id: 'APP' }, attachments: photo('4') },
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

describe('Facebook yayın eşleşmesi', () => {
  const list: FbPagePost[] = [
    { id: 'PAGE_111', message: 'Trafik sigortası nedir? Zorunlu trafik sigortası... #TrafikSigortasi', created_time: '2026-12-08T07:00:05+0000', attachments: { data: [{ target: { id: '999' } }] } },
    { id: 'PAGE_222', message: 'Kış lastiği zamanı geldi', created_time: '2021-12-08T07:00:00+0000' },
  ];
  const at = new Date('2026-12-08T07:00:00Z');
  it('fotoğraf kimliğiyle eşleşir', () => assert.equal(matchFacebookPost(list, { fbPostId: '999', caption: 'farklı', at })?.id, 'PAGE_111'));
  it('gönderi kimliğiyle eşleşir', () => assert.equal(matchFacebookPost(list, { fbPostId: '111', caption: 'farklı', at })?.id, 'PAGE_111'));
  it('kimlik yoksa metin ve zamanla eşleşir', () =>
    assert.equal(matchFacebookPost(list, { fbPostId: null, caption: 'Trafik sigortası nedir? Zorunlu trafik sigortası... #Sigorta', at })?.id, 'PAGE_111'));
  it('eski aynı metinli gönderi eşleşmez', () => assert.equal(matchFacebookPost(list, { fbPostId: null, caption: 'Kış lastiği zamanı geldi', at }), null));
});
