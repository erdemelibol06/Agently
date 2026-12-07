import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseOneTap, reminderContent } from '../src/lib/social/reminder';

describe('paylaşım bildirimi', () => {
  it('tek dokunuş yoksa içerik açılır', () => {
    const r = reminderContent({ id: 3, name: 'Deprem Haftası', oneTap: [] });
    assert.equal(r.url, '/hazir/3');
    assert.equal(r.title, 'Paylaşım zamanı');
  });
  it('Instagram ve LinkedIn birlikte', () => {
    const r = reminderContent({ id: 3, name: 'Deprem Haftası', oneTap: ['ig', 'li'], facebookAuto: true });
    assert.equal(r.title, "Instagram ve LinkedIn'de yayınla");
    assert.equal(r.url, '/hazir/3?publish=ig,li');
    assert.match(r.body, /Facebook'ta kendiliğinden/);
  });
  it('yer eki', () => {
    assert.equal(reminderContent({ id: 1, name: 'A', oneTap: ['ig'] }).title, "Instagram'da yayınla");
    assert.equal(reminderContent({ id: 1, name: 'A', oneTap: ['li'] }).title, "LinkedIn'de yayınla");
  });
  it('parametre', () => {
    assert.deepEqual(parseOneTap('ig'), ['ig']);
    assert.deepEqual(parseOneTap('li,ig'), ['ig', 'li']);
    assert.deepEqual(parseOneTap(undefined), []);
  });
});
