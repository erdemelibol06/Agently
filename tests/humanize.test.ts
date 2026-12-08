import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { feedHints, feedPreview, humanizeText } from '../src/lib/ai/humanize';

describe('metin doğallaştırma', () => {
  it('görünmez karakter, uzun tire, kıvrık tırnak temizlenir', () => {
    assert.equal(humanizeText('Kasko​ önemli — özellikle kışın.'), 'Kasko önemli, özellikle kışın.');
    assert.equal(humanizeText('Ankara’da “DASK” yenileyin!!'), 'Ankara\'da "DASK" yenileyin!');
  });
  it('baştaki selamlama ve kalıp ifadeler atılır', () => {
    assert.equal(humanizeText('Merhaba! Kış lastiği için son hafta yaklaşıyor, hazır mısınız?'), 'Kış lastiği için son hafta yaklaşıyor, hazır mısınız?');
    assert.equal(humanizeText('Kış geldi. Unutmayın ki, lastik değişimi önemli.'), 'Kış geldi. Lastik değişimi önemli.');
    assert.equal(humanizeText('Günümüz dünyasında sigorta şart.'), 'Sigorta şart.');
    // Kısa metinde selamlama tek başına kalmasın diye dokunulmaz.
    assert.equal(humanizeText('Merhaba! Nasılsınız?'), 'Merhaba! Nasılsınız?');
  });
  it('akışta görünen kısım', () => {
    assert.deepEqual(feedPreview('Kısa ilk satır.\nDevamı burada.'), { text: 'Kısa ilk satır.', cut: true });
    const long = 'Kış lastiği takmak yalnızca yasal bir zorunluluk değil, aynı zamanda karlı ve buzlu yollarda sizin ve sevdiklerinizin güvenliği için önemli bir adımdır.';
    const p = feedPreview(long);
    assert.ok(p.cut && p.text.length <= 125 && !p.text.endsWith(' '));
    assert.deepEqual(feedPreview('Tek satır.'), { text: 'Tek satır.', cut: false });
  });
  it('akış ipuçları', () => {
    assert.equal(feedHints('Değerli takipçilerimiz, bugün...').length, 1);
    assert.equal(feedHints('Kış lastiği zamanı geldi. Hazır mısınız?').length, 0);
    assert.ok(feedHints('a'.repeat(150) + '.')[0].includes('151 karakter'));
  });
});
