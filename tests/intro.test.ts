import { test } from 'node:test';
import assert from 'node:assert/strict';
import { introBrief, introSequence, nextMainId, parseIntroPrefs, INTRO_BATCH } from '../src/lib/intro';
import { findBannedPhrases } from '../src/lib/ai/prompts';

test('intro tarifleri yazı ve kişi içermez, ardışık üretimler farklıdır', () => {
  const briefs = Array.from({ length: INTRO_BATCH }, (_, i) => introBrief(i));
  for (const b of briefs) {
    assert.match(b.prompt, /no text/);
    assert.match(b.prompt, /no people/);
    assert.match(b.prompt, /9:16/);
  }
  assert.equal(new Set(briefs.map((b) => b.prompt)).size, INTRO_BATCH);
  assert.equal(new Set(briefs.map((b) => b.layout)).size, INTRO_BATCH);
  assert.deepEqual(introBrief(-1).layout, introBrief(5).layout);
});

test('sıralama: başa, sona, ikisi', () => {
  assert.deepEqual(introSequence('basa'), ['intro', 'video']);
  assert.deepEqual(introSequence('sona'), ['video', 'intro']);
  assert.deepEqual(introSequence('ikisi'), ['intro', 'video', 'intro']);
});

test('intro ayarları bozuk veride varsayılana döner', () => {
  assert.deepEqual(parseIntroPrefs(null), { position: 'basa', slogan: 'Güvenceniz yanınızda' });
  assert.deepEqual(parseIntroPrefs('{bozuk'), parseIntroPrefs(null));
  assert.equal(parseIntroPrefs('{"position":"ikisi","slogan":"Merhaba"}').position, 'ikisi');
  assert.equal(parseIntroPrefs('{"position":"x"}').position, 'basa');
  assert.equal(findBannedPhrases(parseIntroPrefs(null).slogan).length, 0);
});

test('ana intro silinince en yeni intro ana olur', () => {
  const items = [
    { id: 1, isMain: true },
    { id: 2, isMain: false },
    { id: 3, isMain: false },
  ];
  assert.equal(nextMainId(items, 1), 3);
  assert.equal(nextMainId(items, 2), 1);
  assert.equal(nextMainId([{ id: 1, isMain: true }], 1), null);
});
