/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pickSamples, progressText, showStartCard, startSteps, type StartState } from '../src/lib/onboarding';

const base: StartState = { hasProfile: true, hasLogo: false, hasChecker: false, producing: false, hasPoolItems: false, postCount: 0, socialConnected: false, backedUp: false };

describe('ilk kullanım', () => {
  it('adımlar durumdan hesaplanır', () => {
    const s = startSteps(base);
    assert.equal(s.length, 6);
    assert.equal(s.find((x) => x.id === 'profil')!.done, false, 'logo yoksa eksik');
    assert.equal(progressText(s), '0/6 adım tamam');
    const later = startSteps({ ...base, hasLogo: true, hasChecker: true, postCount: 2 });
    assert.deepEqual(later.filter((x) => x.done).map((x) => x.id), ['profil', 'anahtar', 'uretim', 'onay']);
  });

  it('kart hepsi bitince ya da kapatılınca görünmez', () => {
    const all = startSteps({ hasProfile: true, hasLogo: true, hasChecker: true, producing: true, hasPoolItems: true, postCount: 1, socialConnected: true, backedUp: true });
    assert.equal(showStartCard(all, false), false);
    assert.equal(showStartCard(startSteps(base), true), false);
    assert.equal(showStartCard(startSteps(base), false), true);
  });

  it('örnekler farklı türlerden seçilir', () => {
    const list = [
      { dayId: 'a', category: 'milli' },
      { dayId: 'urun-kasko.nedir', category: 'urun' },
      { dayId: 'b', category: 'genel' },
      { dayId: 'sozluk-muafiyet', category: 'sozluk' },
      { dayId: 'urun-tss.nedir', category: 'urun', campaign: { id: 'x' } },
    ];
    const isG = (id: string) => id.startsWith('sozluk-');
    assert.deepEqual(pickSamples(list, isG).map((x) => x.dayId), ['a', 'urun-kasko.nedir', 'sozluk-muafiyet', 'urun-tss.nedir']);
    assert.deepEqual(pickSamples(list.slice(0, 3), isG).map((x) => x.dayId), ['a', 'urun-kasko.nedir', 'b']);
    assert.deepEqual(pickSamples([], isG), []);
  });
});
