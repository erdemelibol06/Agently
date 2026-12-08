/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildNewsSceneRequest, newsFallbackScenes, newsGroup, parseNewsScenes } from '../src/lib/newsVisual';

const t = (title: string, kind: 'genel' | 'afet' | 'sehit' = 'genel') => ({ title, newsTitle: '', kind });

describe('haber görsel sahnesi', () => {
  it('habere göre grup seçer', () => {
    assert.equal(newsGroup(t('Ankara’da kar yağışı etkili oldu')), 'kar');
    assert.equal(newsGroup(t('Ege’de 4,8 büyüklüğünde deprem', 'afet')), 'deprem');
    assert.equal(newsGroup(t('Benzine zam geldi')), 'akaryakit');
    assert.equal(newsGroup(t('Şehidimiz toprağa verildi', 'sehit')), 'sehit');
    assert.equal(newsGroup(t('Yeni müze açıldı')), 'genel');
    assert.equal(newsFallbackScenes(t('Deprem')).length, 3);
  });
  it('istek habere ve tona göre hazırlanır', () => {
    const r = buildNewsSceneRequest(t('Deprem'), 'gecmis');
    assert.match(r.user, /Headline \(Turkish\): Deprem/);
    assert.match(r.user, /never showing damage/);
    assert.match(r.system, /NOT the incident itself/);
  });
  it('yanıtı okur, uygunsuz sahneyi atar', () => {
    const text = '```json\n{"scenes":["A family packing an emergency kit at a kitchen table, no text or logos","Collapsed rubble after the earthquake with injured people","A calm living room with a bookcase fixed to the wall at dusk"]}\n```';
    assert.deepEqual(parseNewsScenes(text), ['A family packing an emergency kit at a kitchen table, no text or logos', 'A calm living room with a bookcase fixed to the wall at dusk']);
    assert.deepEqual(parseNewsScenes('bozuk'), []);
  });
});
