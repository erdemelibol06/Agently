import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CHANNELS, anyChannel, channelsLabel, parseChannels, serializeChannels } from '../src/lib/social/channels';
import { igFeedOffFbIds, storyCandidates, storyOnlyCandidates } from '../server/src/stories';

test('kanallar: okuma ve yazma', () => {
  assert.deepEqual(parseChannels(null), ALL_CHANNELS);
  assert.equal(serializeChannels(ALL_CHANNELS), null);
  const c = { fbFeed: false, fbStory: true, igFeed: true, igStory: false };
  assert.equal(serializeChannels(c), 'fbs,ig');
  assert.deepEqual(parseChannels('fbs,ig'), c);
  assert.deepEqual(parseChannels(''), { fbFeed: false, fbStory: false, igFeed: false, igStory: false });
  assert.equal(anyChannel(parseChannels('')), false);
  assert.equal(channelsLabel(c), 'Facebook hikâye · Instagram gönderi');
  assert.equal(channelsLabel(ALL_CHANNELS), 'Facebook gönderi + hikâye · Instagram gönderi + hikâye');
});

const NOW = Date.parse('2026-12-22T10:00:00+03:00');
const row = (o: Record<string, unknown>) => ({
  id: 1,
  kind: 'image',
  status: 'ready',
  day_id: 'urun-kasko',
  file_name: 'a.jpg',
  story_file: 'story-a.jpg',
  scheduled_at: '2026-12-22T09:00',
  body: 'Kasko hakkında bilgi.',
  hashtags: '#kasko',
  ...o,
});
const snapOf = (posts: Record<string, unknown>[]) => ({
  tables: { posts, app_settings: [], profile: [{ id: 1, phone: '0555 000 00 00', website: 'ornek.com' }] },
});

test('sunucu: Facebook gönderisi kapalı içerik doğrudan paylaşılır', () => {
  const snap = snapOf([
    row({ channels: 'fbs,ig,igs' }),
    row({ id: 2 }), // hepsi açık: Facebook takvimi üzerinden gider
    row({ id: 3, channels: 'ig', slides: '["k1.jpg","k2.jpg"]' }),
    row({ id: 4, channels: 'igs', story_file: null }), // hikâye görseli yok, gönderi kapalı: atlanır
    row({ id: 5, channels: 'ig', body: 'En ucuz kasko burada' }), // yasaklı ifade: gönderi yapılmaz
  ]);
  const c = storyOnlyCandidates(snap, NOW);
  assert.deepEqual(c.map((x) => x.postId), [1, 3]);
  assert.deepEqual([c[0].fbStory, c[0].igStory, c[0].igFeed], [true, true, true]);
  assert.match(c[0].caption, /#kasko/);
  assert.match(c[0].caption, /0555/);
  assert.deepEqual(c[1].files, ['k1.jpg', 'k2.jpg']);
  assert.deepEqual([c[1].fbStory, c[1].igStory, c[1].igFeed], [false, false, true]);
});

test('sunucu: Facebook planlı içerikte hikâye kutucukları', () => {
  const base = { fb_post_id: '123', fb_status: 'scheduled' };
  const snap = snapOf([row({ ...base }), row({ id: 2, ...base, channels: 'fb,ig' }), row({ id: 3, ...base, channels: 'fb,fbs' })]);
  const c = storyCandidates(snap, NOW);
  assert.deepEqual(c.map((x) => x.postId), [1, 3]);
  assert.deepEqual([c[1].fbStory, c[1].igStory, c[1].igFeed], [true, false, false]);
  assert.deepEqual(igFeedOffFbIds(snap), ['123']);
});
