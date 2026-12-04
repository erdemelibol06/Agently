/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodeEntities, extractLinks, filterSourceLinks, findListingLink, newLinks, resolveUrl, type SourceDef } from '../src/lib/sources';

const SOURCES: SourceDef[] = JSON.parse(readFileSync(new URL('../src/config/kaynaklar.json', import.meta.url), 'utf8')).sources;

const HTML = `
<nav><a href="/">Ana Sayfa</a><a href="/iletisim">İletişim</a><a href="/tr/mevzuat/genelgeler/">Genelgeler</a></nav>
<ul class="list">
  <li><a href="/tr/mevzuat/genelgeler/2026-12-sigortacilikta-uzaktan-satis-genelgesi" class="item"><span>Sigortacılıkta Uzaktan Satış Hakkında Genelge (2026/12)</span></a> <time>01.12.2026</time></li>
  <li><a href='../dosyalar/genelge-2026-11.pdf' title="Hasar Süreçleri Genelgesi">  </a></li>
  <li><a href="https://www.seddk.gov.tr/tr/mevzuat/genelgeler/2026-10-kasko-genelgesi">Kasko Sigortası Tarifesi Hakkında Genelge &amp; Ekleri</a></li>
  <li><a href="https://baska-site.com/genelge-x">Başka sitedeki genelge bağlantısı</a></li>
  <li><a href="#top">Yukarı</a><a href="javascript:void(0)">Genelge yazdır</a></li>
</ul>
<footer><a href="/tr/mevzuat/genelgeler/?page=2">2</a></footer>`;

describe('kaynak tarama', () => {
  const base = 'https://www.seddk.gov.tr/tr/mevzuat/genelgeler/';
  const src = SOURCES.find((s) => s.id === 'seddk-genelge')!;

  it('adres çözümleme', () => {
    assert.equal(resolveUrl('/a/b', base), 'https://www.seddk.gov.tr/a/b');
    assert.equal(resolveUrl('../x.pdf', base), 'https://www.seddk.gov.tr/tr/mevzuat/x.pdf');
    assert.equal(resolveUrl('y#bolum', base), 'https://www.seddk.gov.tr/tr/mevzuat/genelgeler/y');
    assert.equal(resolveUrl('//cdn.seddk.gov.tr/f.pdf', base), 'https://cdn.seddk.gov.tr/f.pdf');
    assert.equal(resolveUrl('mailto:a@b.c', base), null);
  });

  it('karakter varlıkları çözülür', () => {
    assert.equal(decodeEntities('A &amp; B &#252; &#x15F;'), 'A & B ü ş');
  });

  it('içerik bağlantıları süzülür, menü ve başka siteler elenir', () => {
    const items = filterSourceLinks(extractLinks(HTML, base), src);
    assert.deepEqual(
      items.map((i) => i.title),
      ['Sigortacılıkta Uzaktan Satış Hakkında Genelge (2026/12)', 'Hasar Süreçleri Genelgesi', 'Kasko Sigortası Tarifesi Hakkında Genelge & Ekleri'],
    );
    assert.equal(items[1].url, 'https://www.seddk.gov.tr/tr/mevzuat/dosyalar/genelge-2026-11.pdf');
  });

  it('ana sayfada liste bağlantısı bulunur', () => {
    assert.equal(findListingLink(extractLinks(HTML, 'https://www.seddk.gov.tr/'), 'Genelge'), 'https://www.seddk.gov.tr/tr/mevzuat/genelgeler/');
  });

  it('yeni bağlantılar ayrılır', () => {
    const items = filterSourceLinks(extractLinks(HTML, base), src);
    assert.equal(newLinks(items, new Set([items[0].url])).length, 2);
  });

  it('kaynak listesi geçerli', () => {
    assert.ok(SOURCES.length >= 4);
    for (const s of SOURCES) {
      assert.match(s.url, /^https:\/\//);
      assert.doesNotThrow(() => new RegExp(s.include, 'i'));
    }
  });
});
