/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { briefFromVisual, briefViolations, findBannedPhrases } from '../src/lib/ai/prompts';
import { weekdayOf } from '../src/lib/calendar/engine';
import { assignTerms, forwardSlot, shiftTerms, glossaryPostText, glossarySlots, parseGlossaryPrefs, type GlossaryTerm } from '../src/lib/glossary';

const TERMS: GlossaryTerm[] = JSON.parse(readFileSync(new URL('../src/config/sigortaSozlugu.json', import.meta.url), 'utf8')).terms;

describe('Sigorta Sözlüğü', () => {
  it('50-150 terim, benzersiz, seri planlanan sırayla başlar', () => {
    assert.ok(TERMS.length >= 50 && TERMS.length <= 150, String(TERMS.length));
    assert.equal(new Set(TERMS.map((t) => t.id)).size, TERMS.length);
    assert.deepEqual(TERMS.slice(0, 4).map((t) => t.term), ['Muafiyet', 'Teminat', 'Tenzili muafiyet', 'Koasürans']);
  });

  it('açıklamalarda yasaklı ifade yok, her terimin kaynağı ve görsel sahnesi var', () => {
    for (const t of TERMS) {
      assert.deepEqual(findBannedPhrases(t.explanation), [], t.id);
      assert.ok(t.source.length > 5, t.id);
      assert.ok(t.explanation.length > 40, t.id);
      const ctx = { name: t.term, dateText: '', category: 'sozluk', visual: t.visual };
      const b = briefFromVisual(ctx)!;
      assert.deepEqual(briefViolations(b, ctx), [], t.id);
      assert.doesNotMatch(b.imagePrompt, /turkey|turkish|istanbul/i, t.id);
    }
  });

  it('paylaşım metni kaynak satırı içermez', () => {
    const text = glossaryPostText(TERMS[0], 'Örnek Sigorta');
    assert.match(text, /^Muafiyet nedir\?/);
    assert.doesNotMatch(text, /Kaynak:/);
    assert.match(text, /Örnek Sigorta/);
  });

  it('seçilen hafta gününe yerleşir', () => {
    const slots = glossarySlots({ enabled: true, weekday: 3, everyWeeks: 1, anchor: null }, '2026-12-04', 30);
    assert.equal(slots.length, 4);
    assert.ok(slots.every((d) => weekdayOf(d) === 3));
    assert.equal(slots[0], '2026-12-09');
  });

  it('iki haftada bir çapaya göre hizalanır', () => {
    const p = { enabled: true, weekday: 3, everyWeeks: 2 as const, anchor: '2026-12-16' };
    assert.deepEqual(glossarySlots(p, '2026-12-04', 30), ['2026-12-16', '2026-12-30']);
  });

  it('kapalıysa tarih yok', () => {
    assert.deepEqual(glossarySlots({ enabled: false, weekday: 3, everyWeeks: 1, anchor: null }, '2026-12-04', 30), []);
  });

  it('atamalar korunur, yeni tarihlere sıradaki kullanılmamış terim', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const prev = new Map([['2026-12-02', 'a'], ['2026-12-09', 'b']]);
    const r = assignTerms(['2026-12-09', '2026-12-16', '2026-12-23'], prev, ids);
    assert.deepEqual([...r.entries()], [['2026-12-09', 'b'], ['2026-12-16', 'c'], ['2026-12-23', 'd']]);
    const done = assignTerms(['2027-01-06'], new Map([['x', 'a'], ['y', 'b'], ['z', 'c'], ['w', 'd']]), ids);
    assert.equal(done.size, 0);
  });

  it('bozuk ayar varsayılana döner', () => {
    const p = parseGlossaryPrefs('{bozuk');
    assert.equal(p.enabled, true);
    assert.equal(p.weekday, 3);
  });
});

import { cleanTerm, DEFAULT_TERM_VISUAL, mergeTerms, newTermId, termProblems } from '../src/lib/glossary';

describe('sözlük terim yönetimi', () => {
  it('düzenlenen, eklenen ve çıkarılan terimler', () => {
    const custom = cleanTerm({ id: newTermId('Rücu', 1_700_000_000_000), term: ' Rücu ', explanation: 'Sigorta şirketinin ödediği tazminatı sorumlu kişiden geri istemesidir.', source: '', visual: { scene: '', stock: '' } });
    assert.match(custom.id, /^ozel-rucu-[a-z0-9]{4}$/);
    assert.deepEqual(custom.visual, DEFAULT_TERM_VISUAL);
    const edited = { ...TERMS[1], explanation: 'Yeni açıklama metni burada yer alıyor.' };
    const list = mergeTerms(TERMS, [edited, custom], new Set([TERMS[0].id]));
    assert.equal(list.length, TERMS.length + 1);
    assert.ok(list[0].hidden);
    assert.equal(list[1].origin, 'edited');
    assert.equal(list[list.length - 1].origin, 'custom');
    assert.equal(termProblems({ ...custom, explanation: 'kısa' }).length, 1);
  });
});

describe('Terimi öne alma (forwardSlot)', () => {
  const dates = ['2026-12-09', '2026-12-16', '2026-12-23'];
  const assigned = new Map([
    ['2026-12-09', 'a'],
    ['2026-12-16', 'b'],
    ['2026-12-23', 'c'],
  ]);
  it('terim yakın tarihte zaten varsa o tarih, kimse kaymaz', () => {
    assert.deepEqual(forwardSlot(dates, assigned, 'b', new Set()), { date: '2026-12-16', replaced: null });
  });
  it('görseli olan tarihler atlanır, ilk boş tarihin terimi kayar', () => {
    assert.deepEqual(forwardSlot(dates, assigned, 'x', new Set(['2026-12-09'])), { date: '2026-12-16', replaced: 'b' });
  });
  it('hepsi doluysa ya da seri kapalıysa null', () => {
    assert.equal(forwardSlot(dates, assigned, 'x', new Set(dates)), null);
    assert.equal(forwardSlot([], assigned, 'x', new Set()), null);
  });
});

describe('Terimi öne alınca seri kayması (shiftTerms)', () => {
  const slots = [
    { date: '2026-12-16', termId: 'b' },
    { date: '2026-12-23', termId: 'c' },
    { date: '2026-12-30', termId: 'x' },
    { date: '2027-01-06', termId: 'd' },
  ];
  it('terimin eski yeri varsa kayma orada biter, sonrası değişmez', () => {
    assert.deepEqual([...shiftTerms(slots, 'x')], [
      ['2026-12-16', 'x'],
      ['2026-12-23', 'b'],
      ['2026-12-30', 'c'],
      ['2027-01-06', 'd'],
    ]);
  });
  it('tarihsiz terimde herkes birer tarih kayar, son terim tarihsiz kalır', () => {
    const m = shiftTerms(slots, 'y');
    assert.deepEqual([...m.values()], ['y', 'b', 'c', 'x']);
  });
});
