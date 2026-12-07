/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import config from '../src/config/sigortaUrunleri.json';
import { applyPromptGroups, promptCount, promptGroups, promptProblems, samePrompts } from '../src/lib/productPrompts';
import { visualFor, type Product } from '../src/lib/products';

const kasko = (config.products as unknown as Product[]).find((p) => p.id === 'kasko')!;

describe('ürün görsel istemleri', () => {
  it('gruplar ürünün sahnelerini gösterir; değiştirmeden uygulamak ürünü bozmaz', () => {
    const g = promptGroups(kasko);
    assert.ok(g.general.length >= 1 && g.coverages.length >= 2);
    const same = applyPromptGroups(kasko, g);
    assert.equal(same.visual.scene, kasko.visual.scene);
    assert.equal(same.visual.stock, kasko.visual.stock);
    assert.deepEqual(promptGroups(same), g);
    assert.equal(promptCount(kasko), g.general.length + g.hasar.length + g.coverages.length);
  });

  it('ekleme ve çıkarma; yeni sahneye stok kelimesi', () => {
    const g = promptGroups(kasko);
    const edited = { ...g, general: [...g.general.slice(1), '  Yeni bir sahne: gece yağmurda park etmiş araç  ', ''], hasar: [] as string[], coverages: [...g.coverages.slice(0, 2), { name: 'Deprem', scene: 'Depremde hasar gören araç' }] };
    const p = applyPromptGroups(kasko, edited);
    assert.equal(p.visual.scene, g.general[1] ?? 'Yeni bir sahne: gece yağmurda park etmiş araç');
    assert.equal(p.visual.hasarScene, undefined);
    assert.deepEqual(p.visual.hasarScenes, []);
    assert.equal(p.visual.coverages!.length, 3);
    assert.equal(p.visual.coverages![2].stock, 'Depremde hasar gören araç');
    const v = visualFor(p, 'kapsam');
    assert.ok(v.scene.startsWith(p.visual.coverages![0].scene.slice(0, 20)));
    assert.equal(samePrompts(g, promptGroups(p)), false);
    assert.equal(samePrompts(g, { ...g, general: [...g.general, ' '] }), true);
  });

  it('eksik denetimi', () => {
    assert.deepEqual(promptProblems({ general: [' '], hasar: [], coverages: [] }), ['En az bir genel sahne yazın.']);
    assert.equal(promptProblems({ general: ['a'], hasar: [], coverages: [{ name: 'Cam', scene: '' }] }).length, 1);
    assert.equal(promptProblems({ general: ['a'], hasar: [], coverages: [{ name: '', scene: '' }] }).length, 0);
  });
});
