/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRelevanceRequest, isAccepted, MIN_RELEVANCE_SCORE, parseVerdict } from '../src/lib/ai/relevance';

describe('görsel denetimi', () => {
  it('istek konuyu, sahneyi ve günün kurallarını içerir', () => {
    const r = buildRelevanceRequest({ name: 'Zorunlu Trafik Sigortası · Hasar anında ne yapmalı?', category: 'urun', scene: 'a driver photographing car damage' });
    assert.match(r.user, /Trafik/);
    assert.match(r.user, /car damage/);
    assert.match(r.user, /insurance information post/);
    assert.match(r.user, /flag/);
    const dini = buildRelevanceRequest({ name: 'Regaip Kandili', category: 'dini' });
    assert.doesNotMatch(dini.user, /religious buildings/);
    const anma = buildRelevanceRequest({ name: '10 Kasım', category: 'anma', solemn: true });
    assert.match(anma.user, /festive/);
  });

  it('sözlük terimlerinde sembolik sahne kabul edilir, gerçek olay şartı aranmaz', () => {
    const r = buildRelevanceRequest({ name: 'Sigorta Sözlüğü · Muafiyet', category: 'sozluk', scene: 'a magnifying glass over a policy document' });
    assert.match(r.user, /symbolic or conceptual/);
    assert.doesNotMatch(r.user, /insurance information post/);
    assert.match(r.user, /magnifying glass/);
  });

  it('yanıt okunur; bozuk yanıt null (görsel kabul edilmez)', () => {
    const v = parseVerdict('```json\n{"score": 8.6, "fits": true, "problems": [], "reason": "Kaza sonrası hasar tespiti açıkça görülüyor."}\n```')!;
    assert.equal(v.score, 9);
    assert.equal(v.fits, true);
    assert.equal(parseVerdict('uygun'), null);
    assert.equal(parseVerdict('{"fits": true}'), null);
  });

  it('kabul: uygun, yeterli puan, engelleyici sorun yok', () => {
    assert.equal(isAccepted({ fits: true, score: MIN_RELEVANCE_SCORE, problems: [], reason: '' }), true);
    assert.equal(isAccepted({ fits: true, score: MIN_RELEVANCE_SCORE - 1, problems: [], reason: '' }), false);
    assert.equal(isAccepted({ fits: false, score: 9, problems: [], reason: '' }), false);
    assert.equal(isAccepted({ fits: true, score: 9, problems: ['prominent_text'], reason: '' }), false);
    assert.equal(isAccepted({ fits: true, score: 9, problems: ['Prominent text'], reason: '' }), false);
    assert.equal(isAccepted({ fits: true, score: 9, problems: ['unrelated'], reason: '' }), false);
    assert.equal(isAccepted({ fits: true, score: 9, problems: ['Watermark'], reason: '' }), false);
    assert.equal(isAccepted({ fits: true, score: 9, problems: ['slightly dark'], reason: '' }), true);
    // Küçük/bulanık yazı (plaka, belge) ve serbest notlar görseli elemez.
    assert.equal(isAccepted({ fits: true, score: 8, problems: ['minor_text'], reason: '' }), true);
    assert.equal(isAccepted({ fits: true, score: 8, problems: ['no text'], reason: '' }), true);
  });
});

describe('görsel istemi: yazı taşıyan nesneler', () => {
  it('belge/takvim içeren sahnede okunur yazı olmaması istenir', async () => {
    const { briefFromVisual } = await import('../src/lib/ai/prompts');
    const doc = briefFromVisual({ name: 'Sigorta Sözlüğü · Vade', dateText: '', category: 'sozluk', visual: { scene: 'a desk calendar with start and end dates circled', stock: 'calendar' } }, 0)!;
    assert.match(doc.imagePrompt, /no legible writing/);
    const car = briefFromVisual({ name: 'Kasko', dateText: '', category: 'urun', visual: { scene: 'a shiny car in a garage', stock: 'car' } }, 0)!;
    assert.doesNotMatch(car.imagePrompt, /no legible writing/);
  });
});
