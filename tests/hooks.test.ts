/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyHook, buildHookRequest, fallbackHooks, HOOK_FORMULAS, parseHooks, rankHooks, scoreHook } from '../src/lib/ai/hooks';
import { findBannedPhrases } from '../src/lib/ai/prompts';

describe('kanca puanlama', () => {
  it('iyi kanca yüksek, selamlamalı düşük puan alır', () => {
    const good = scoreHook('Kasko poliçenizde bu madde var mı?', 'post', 'Kasko');
    const bad = scoreHook('Merhaba değerli takipçilerimiz, bugün kasko hakkında konuşalım', 'post', 'Kasko');
    assert.ok(good.score >= 80, String(good.score));
    assert.ok(bad.score < good.score - 30);
    assert.ok(bad.notes.includes('Selamlama ile başlıyor'));
  });

  it('yasaklı ifade kullanılmaz', () => {
    const s = scoreHook('En ucuz kasko burada', 'post');
    assert.equal(s.blocked, true);
    assert.equal(s.score, 0);
    assert.equal(rankHooks([{ formula: 'soru', text: 'Garanti ödeme ister misiniz?' }], 'post').length, 0);
  });

  it('video kancası 60 karakteri geçerse ceza; uydurma oran uyarısı', () => {
    const long = scoreHook('Trafik sigortanızın bitiş tarihini en son ne zaman kontrol ettiniz acaba?', 'video');
    assert.ok(long.notes.some((n) => n.includes('ekranda okunmaz')));
    assert.ok(scoreHook('Sürücülerin %70i bunu bilmiyor', 'post').notes.some((n) => n.includes('Rakam')));
    assert.ok(scoreHook('DASK öncesi bilmeniz gereken 3 şey', 'post').notes.includes('Somut (madde sayısı)'));
  });

  it('sıralama: tekrar atılır, en fazla 3, puan sırasıyla', () => {
    const r = rankHooks(
      [
        { formula: 'a', text: 'Merhaba, kasko' },
        { formula: 'b', text: 'Kasko ile trafik sigortası arasındaki fark ne?' },
        { formula: 'c', text: 'Kasko ile trafik sigortası arasındaki fark ne?' },
        { formula: 'd', text: 'Kaskonuzda bu maddeye bakın.' },
        { formula: 'e', text: 'Kasko yenilemeden önce bilmeniz gereken 3 şey' },
      ],
      'post',
      'Kasko',
    );
    assert.equal(r.length, 3);
    assert.ok(r[0].score >= r[1].score && r[1].score >= r[2].score);
    assert.ok(!r.some((x) => x.text.startsWith('Merhaba')));
  });
});

describe('kanca üretimi', () => {
  it('yanıt ayrıştırılır (farklı biçimler)', () => {
    assert.deepEqual(parseHooks('```json\n{"kancalar":[{"kalip":"soru","metin":"\\"Hazır mısınız?\\""}]}\n```'), [{ formula: 'soru', text: 'Hazır mısınız?' }]);
    assert.deepEqual(parseHooks('["A cümlesi", "B"]').map((x) => x.text), ['A cümlesi', 'B']);
    assert.deepEqual(parseHooks('bozuk'), []);
  });

  it('istem kuralları içerir; gündem kalıpları yalnızca gündemde', () => {
    const r = buildHookRequest({ topic: 'Kasko' }, 'video');
    assert.match(r.system, /en fazla 60 karakter/);
    assert.match(r.system, /garanti/);
    assert.ok(!r.system.includes('gundem:'));
    assert.ok(buildHookRequest({ topic: 'Kasko', trend: 'GTA 6' }, 'post').system.includes('gundem:'));
  });

  it('hazır kalıplar kurallara uyar ve sınırı geçmez', () => {
    for (const f of HOOK_FORMULAS) assert.deepEqual(findBannedPhrases(f.template), [], f.id);
    for (const h of fallbackHooks({ topic: 'Trafik sigortası yenileme dönemi', trend: 'GTA 6' }, 'video')) assert.ok(h.text.length <= 60, h.text);
    assert.equal(fallbackHooks({ topic: 'DASK' }, 'post').length, 4);
  });

  it('seçilen kanca ilk cümlenin yerine geçer', () => {
    assert.equal(applyHook('Merhaba! Kasko önemlidir. Detaylar için bize ulaşın.', 'Kaskonuzda bu madde var mı?'), 'Kaskonuzda bu madde var mı?\n\nKasko önemlidir. Detaylar için bize ulaşın.');
    assert.equal(applyHook('Tek cümle.\n\nİkinci paragraf.', 'Yeni kanca?'), 'Yeni kanca?\n\nİkinci paragraf.');
    assert.equal(applyHook('', 'K'), 'K');
  });
});
