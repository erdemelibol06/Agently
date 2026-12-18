import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyOnlyCandidates, storyOnlyTargets, storyCandidates } from '../server/src/stories';
import { DEFAULT_STORY_PREFS, isStoryDay, parseStoryPrefs, storyOccurrences, storySeriesOf } from '../src/lib/weeklyStories';
import { briefFromVisual } from '../src/lib/ai/prompts';
import { weekdayOf } from '../src/lib/calendar/engine';

test('haftalık hikâye günleri: yalnızca pazartesi ve cuma', () => {
  const on = { ...DEFAULT_STORY_PREFS, enabled: true };
  const occ = storyOccurrences(on, '2026-12-18', 120);
  assert.ok(occ.length >= 33 && occ.length <= 36, String(occ.length));
  for (const o of occ) {
    const wd = weekdayOf(o.start);
    assert.equal(o.dayId, wd === 1 ? 'hikaye-pazartesi' : 'hikaye-cuma');
    assert.equal(o.headline, wd === 1 ? 'Mutlu haftalar' : 'Hayırlı cumalar');
  }
  assert.equal(occ[0].start, '2026-12-18');
  assert.deepEqual(storyOccurrences(DEFAULT_STORY_PREFS, '2026-12-18', 120), []);
  assert.ok(storyOccurrences({ ...on, friday: false }, '2026-12-18', 30).every((o) => o.dayId === 'hikaye-pazartesi'));
});

test('ayar okuma ve gün kimliği', () => {
  assert.deepEqual(parseStoryPrefs(null), DEFAULT_STORY_PREFS);
  assert.equal(parseStoryPrefs('{"enabled":true,"time":"25:00"}').time, '07:00');
  assert.equal(parseStoryPrefs('bozuk').enabled, false);
  assert.equal(isStoryDay('hikaye-cuma'), true);
  assert.equal(isStoryDay('sozluk-x'), false);
  assert.equal(storySeriesOf('hikaye-pazartesi'), 'pazartesi');
  assert.equal(storySeriesOf('hikaye-x'), null);
});

test('haftadan haftaya farklı sahne, cuma için cami serbest', () => {
  const on = { ...DEFAULT_STORY_PREFS, enabled: true };
  const fridays = storyOccurrences({ ...on, monday: false }, '2026-12-18', 60);
  const scenes = new Set(fridays.map((o) => briefFromVisual({ name: o.name, dateText: o.start, category: o.category, visual: o.visual } as never, 0)?.scene));
  assert.ok(scenes.size > 1);
});

const NOW = Date.parse('2026-12-21T08:00:00+03:00');
const row = (o: Record<string, unknown>) => ({ id: 1, kind: 'image', status: 'ready', day_id: 'hikaye-pazartesi', story_file: 'story-a.jpg', scheduled_at: '2026-12-21T07:00', ...o });

test('sunucu: yalnızca hikâye adayları', () => {
  const snap = {
    tables: {
      posts: [row({}), row({ id: 2, status: 'shared' }), row({ id: 3, day_id: 'yilbasi' }), row({ id: 4, scheduled_at: '2026-12-21T09:00' }), row({ id: 5, story_file: null }), row({ id: 6, scheduled_at: '2026-12-20T07:00' })],
      app_settings: [{ key: 'weekly_stories', value: '{"enabled":true,"fb":true,"ig":false}' }],
    },
  };
  assert.deepEqual(storyOnlyCandidates(snap, NOW).map((c) => c.postId), [1]);
  assert.deepEqual(storyOnlyTargets(snap), { fb: true, ig: false });
  assert.deepEqual(storyOnlyTargets({}), { fb: true, ig: true });
  // Normal hikâye akışına girmez (Facebook gönderisi yok).
  assert.deepEqual(storyCandidates(snap, NOW), []);
});
