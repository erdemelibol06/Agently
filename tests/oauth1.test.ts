import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { hmacSha1, oauth1Header, percentEncode, toBase64 } from '../src/lib/social/oauth1';

describe('oauth1', () => {
  it('HMAC-SHA1 node:crypto ile aynı', () => {
    for (const [k, d] of [['key', 'The quick brown fox jumps over the lazy dog'], ['', ''], ['ş'.repeat(70), 'çğü'.repeat(50)]]) {
      assert.equal(toBase64(hmacSha1(k, d)), createHmac('sha1', k).update(d).digest('base64'));
    }
  });

  it('RFC 3986 kodlaması', () => {
    assert.equal(percentEncode("Ladies + Gentlemen!*'()"), 'Ladies%20%2B%20Gentlemen%21%2A%27%28%29');
  });

  it('X belgelerindeki örnek imza', () => {
    const h = oauth1Header(
      'POST',
      'https://api.twitter.com/1.1/statuses/update.json',
      { status: 'Hello Ladies + Gentlemen, a signed OAuth request!', include_entities: 'true' },
      {
        consumerKey: 'xvz1evFS4wEEPTGEFPHBog',
        consumerSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
        token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
        tokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
      },
      'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg',
      1318622958,
    );
    assert.match(h, /oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"/);
  });
});
