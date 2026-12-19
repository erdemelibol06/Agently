import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPublished, storyCandidates } from '../server/src/stories';
import { parseMirrorConfig, serializeMirrorConfig } from '../src/lib/social/igMirror';

const NOW = Date.parse('2026-12-20T12:00:00+03:00');
const row = (o: Record<string, unknown>) => ({ id: 1, kind: 'image', fb_status: 'scheduled', fb_post_id: '111_222', story_file: 'story-a.jpg', scheduled_at: '2026-12-20T10:00', ...o });

test('hikâye adayları: son 6 saatte planlı, hikâye görselli', () => {
  const snap = { tables: { posts: [row({}), row({ id: 2, kind: 'video' }), row({ id: 3, story_file: null }), row({ id: 4, scheduled_at: '2026-12-20T05:00' }), row({ id: 5, scheduled_at: '2026-12-20T13:00' }), row({ id: 6, fb_status: null }), row({ id: 7, story_file: '../x.jpg' })] } };
  assert.deepEqual(storyCandidates(snap, NOW).map((c) => c.postId), [1]);
  assert.deepEqual(storyCandidates(null, NOW), []);
});

test('yayınlanan gönderi: gönderi ya da fotoğraf kimliğiyle bulunur', () => {
  const posts = [{ id: '111_999', attachments: { data: [{ target: { id: '555' } }] } }, { id: '111_222' }];
  assert.equal(findPublished(posts, '111_222')?.id, '111_222');
  assert.equal(findPublished(posts, '555')?.id, '111_999');
  assert.equal(findPublished(posts, '777'), null);
});

test('aktarım ayarı hikâye seçeneklerini taşır', () => {
  const c = parseMirrorConfig(serializeMirrorConfig({ pageId: 'p', igId: 'i', token: 't', appId: null, fbStory: true, igStory: false }));
  assert.equal(c?.fbStory, true);
  assert.equal(c?.igStory, false);
  assert.equal(parseMirrorConfig('{"pageId":"p","igId":"i","token":"t"}')?.igStory, false);
});

import { glossaryReviewOf } from '../server/src/reminders';
test('sunucu: sözlük tur kontrolü bildirimi için kimlik', () => {
  assert.equal(glossaryReviewOf({ tables: { app_settings: [] } }), null);
  assert.equal(glossaryReviewOf({ tables: { app_settings: [{ key: 'glossary_review', value: '{"at":"2027-01-30","nextStart":"2027-02-10","missed":[{},{}]}' }] } }), '2027-01-30|2');
});
