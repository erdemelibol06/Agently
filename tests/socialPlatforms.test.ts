import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, expiryText, normalizeHandle } from '../src/lib/social/platforms';

describe('sosyal hesaplar', () => {
  it('kullanıcı adlarını tek biçime getirir', () => {
    assert.equal(normalizeHandle('instagram', 'https://www.instagram.com/testsigorta/'), '@testsigorta');
    assert.equal(normalizeHandle('x', '@@test_sigorta'), '@test_sigorta');
    assert.equal(normalizeHandle('tiktok', 'tiktok.com/@acente.tr'), '@acente.tr');
    assert.equal(normalizeHandle('facebook', 'https://www.facebook.com/testsigorta'), 'facebook.com/testsigorta');
    assert.equal(normalizeHandle('x', '  '), '');
  });

  it('kalan gün', () => {
    const now = new Date('2026-12-07T12:00:00');
    assert.equal(daysLeft('2026-12-07T10:00:00', 60, now), 59);
    assert.equal(daysLeft('2026-10-01T10:00:00', 60, now), -8);
    assert.match(expiryText(-1), /doldu/);
  });
});
