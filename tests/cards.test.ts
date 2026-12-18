/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findBannedPhrases } from '../src/lib/ai/prompts';
import { journeyDuration, timelineAt, scene3dFor, SCENE_3D_PRODUCTS, GENERAL_3D_SCENES, generalScene, HOLD, MOVE } from '../src/lib/scenes3d/catalog';
import { clip, fallbackExtras, iconFor, parseCardResponse } from '../src/lib/templates/cards';
import { formatPhone, TEMPLATES } from '../src/lib/templates/templates';
import { cleanScene, fallbackVideoScript, imagePromptOf, parseVideoScript, planSeconds, sceneOf, scriptAsText, slidePlan, stockQueryOf } from '../src/lib/video';

describe('telefon biçimi', () => {
  it('sabit, cep ve 444 numaraları boşluklu yazılır', () => {
    assert.equal(formatPhone('03122701111'), '0312 270 11 11');
    assert.equal(formatPhone('0312 2701111'), '0312 270 11 11');
    assert.equal(formatPhone('+90 532 123 45 67'), '0532 123 45 67');
    assert.equal(formatPhone('5321234567'), '0532 123 45 67');
    assert.equal(formatPhone('4441234'), '444 12 34');
    assert.equal(formatPhone('12345'), '12345');
  });
});

describe('bilgi kartları', () => {
  it('yeni şablonlar bilgi grubunda', () => {
    for (const id of ['soru', 'liste', 'ikon', 'karusel', 'biliyor', 'sozlukkart']) assert.equal(TEMPLATES.find((t) => t.id === id)?.group, 'bilgi', id);
  });

  it('yapay zekâ yanıtı kısaltılır, yasaklı ifadeli madde atılır', () => {
    const card = parseCardResponse(
      JSON.stringify({ soru: 'Kaza anında ne yapmalı', cevap: 'Önce güvenliğinizi sağlayın.', maddeler: ['Kaza yerini fotoğraflayın', 'Garanti ödeme alın', 'Tutanak düzenleyin', 'Acentenizi arayın'] }),
    )!;
    assert.equal(card.question, 'Kaza anında ne yapmalı?');
    assert.deepEqual(card.points, ['Kaza yerini fotoğraflayın', 'Tutanak düzenleyin', 'Acentenizi arayın']);
    assert.equal(parseCardResponse('bozuk'), null);
  });

  it('yapay zekâ yoksa bilgilerden kart', () => {
    const c = fallbackExtras({ name: 'Kasko', headline: 'Kasko nedir?', facts: ['Kasko isteğe bağlı bir sigortadır. Aracınızı korur.', 'Hasar anında acentenizi arayın.'] });
    assert.equal(c.question, 'Kasko nedir?');
    assert.match(c.answer, /isteğe bağlı/);
    assert.ok(c.points.length >= 2);
    assert.ok(clip('a'.repeat(10) + ' ' + 'b'.repeat(80), 40).endsWith('…'));
    assert.equal(iconFor('urun', 'arac', 'kasko'), 'car');
    assert.equal(iconFor('sozluk'), 'book');
  });
});

describe('video senaryosu', () => {
  it('senaryo ayrıştırılır, sahne istemlerine video kuralları eklenir', () => {
    const s = parseVideoScript(
      JSON.stringify({
        kanca: 'Kaza sonrası ilk 5 dakika',
        sahneler: [
          { istem: 'a driver seen from behind placing a warning triangle on a highway', yazi: 'Güvenliğinizi sağlayın' },
          { istem: 'a driver photographing car damage with a phone', yazi: 'Hasarı fotoğraflayın' },
          { istem: 'two drivers filling in an accident report on a car hood', yazi: 'Tutanak düzenleyin' },
        ],
        cagri: 'Sorularınız için bize ulaşın',
      }),
    )!;
    assert.equal(s.shots.length, 3);
    assert.match(s.shots[0].prompt, /9:16/);
    assert.match(scriptAsText(s), /Sahne 3/);
    const f = fallbackVideoScript({ name: 'Kasko', headline: 'Kasko nedir?', scenes: ['a car in the rain'] }, 'Örnek Sigorta');
    assert.equal(f.shots.length, 3);
    assert.match(f.cta, /Örnek Sigorta/);
  });

  it('"no text" ve yer adı içeren sahneler atılmaz, temizlenir; kod bloğu ve İngilizce anahtarlar okunur', () => {
    assert.equal(cleanScene('a family walking in Istanbul at dusk, no text or logos'), 'a family walking at dusk');
    assert.equal(cleanScene('A car on a rainy road, no on-screen text.'), 'A car on a rainy road.');
    const s = parseVideoScript(
      '```json\n' +
        JSON.stringify({
          hook: 'Kışa hazır mısınız?',
          scenes: [
            { prompt: 'a car covered in snow in Ankara, no text', text: 'Lastikleri kontrol edin' },
            { prompt: 'a driver scraping ice from a windshield, no logos', text: 'Camları temizleyin' },
            { prompt: 'a family packing a car for a winter trip', text: 'Yola hazırlıklı çıkın' },
          ],
        }) +
        '\n```',
    )!;
    assert.equal(s.shots.length, 3);
    assert.doesNotMatch(s.shots[0].prompt, /Ankara/);
    assert.equal(s.cta, 'Sorularınız için bize ulaşın');
  });

  it('videodan sahne görseli istemi ve sahne planı', () => {
    const script = fallbackVideoScript({ name: 'Kasko', headline: 'Kasko nedir?', scenes: ['a car parked in the rain at night'] }, 'Örnek Sigorta');
    assert.equal(sceneOf(script.shots[0]), 'a car parked in the rain at night');
    assert.match(imagePromptOf(script.shots[0]), /^a car parked in the rain at night\. Vertical portrait/);
    assert.doesNotMatch(imagePromptOf(script.shots[0]), /9:16 video clip/);
    assert.equal(stockQueryOf(script.shots[0]), 'car parked rain night');
    const plan = slidePlan(script, 3, 'Örnek Sigorta');
    assert.equal(plan.length, 5);
    assert.equal(plan[0].text, script.hook);
    assert.equal(plan[4].subtext, 'Örnek Sigorta');
    assert.equal(planSeconds(plan), 18.5);
    assert.deepEqual(slidePlan(script, 2).map((p) => p.image), [0, 0, 1, 1, 1]);
    assert.deepEqual(slidePlan(script, 0), []);
  });
});

import { suggestedHook } from '../src/lib/video';

describe('gündem notundan hazır senaryo', () => {
  it('talimat cümleleri ekran yazısı olmaz; fikrin ilk cümlesi açılış olur', () => {
    const description = 'Gündem konusu: GTA 6. Paylaşım fikri (Esprili): x. İlk cümle olarak şunu ya da benzerini kullan: "Hayatta yeniden başla tuşu yok."';
    const f = fallbackVideoScript({ name: 'Kayıt noktası', headline: 'Kayıt noktası', description, points: ['Haber ayrıntısı: GTA 6 fragmanı.', 'Ton: bilgilendirici.', 'Evdeki eşyalar önemli'] });
    assert.equal(f.hook, 'Hayatta yeniden başla tuşu yok.');
    assert.ok(!f.shots.some((s) => /^(Haber ayrıntısı|Ton)/.test(s.text)), JSON.stringify(f.shots));
    assert.equal(f.shots[0].text, 'Evdeki eşyalar önemli');
    assert.equal(suggestedHook('yok'), null);
  });
});

import { DEFAULT_VIDEO_STYLE, parseVideoStyle, slideshowStyleOptions } from '../src/lib/video';

describe('video kurgu stili', () => {
  it('ayar okunur; bozuk değer varsayılana döner', () => {
    assert.deepEqual(parseVideoStyle(null), DEFAULT_VIDEO_STYLE);
    assert.deepEqual(parseVideoStyle('{x'), DEFAULT_VIDEO_STYLE);
    assert.deepEqual(parseVideoStyle('{"transition":"slide","logo":false,"progress":"evet"}'), { transition: 'slide', brandColor: true, logo: false, progress: true });
    assert.equal(parseVideoStyle('{"transition":"uçuş"}').transition, 'fade');
  });
  it('marka rengi ve logo yalnızca geçerliyse gönderilir', () => {
    assert.deepEqual(slideshowStyleOptions(DEFAULT_VIDEO_STYLE, { primary: '#2B59C3', logoUri: 'file:///logo.png' }), { transition: 'fade', accent: '#2B59C3', logo: 'file:///logo.png', progress: true });
    const o = slideshowStyleOptions({ ...DEFAULT_VIDEO_STYLE, brandColor: false }, { primary: 'mavi', logoUri: null });
    assert.equal(o.accent, undefined);
    assert.equal(o.logo, undefined);
  });
});

import { animationPlan } from '../src/lib/video';
import { findBannedPhrases as banned2 } from '../src/lib/ai/prompts';

describe('görselden animasyon planı', () => {
  it('başlık + kapanış; anma/dini/milli günde çağrı yok', () => {
    const p = animationPlan({ title: 'Kış lastiği zamanı', subtitle: 'Yola hazır mısınız?' }, { agencyName: 'Örnek Sigorta', phone: '0312 000 00 00' });
    assert.deepEqual(p.map((s) => s.text), ['Kış lastiği zamanı', 'Sorularınız için bize ulaşın']);
    assert.equal(p[1].subtext, 'Örnek Sigorta · 0312 000 00 00');
    const q = animationPlan({ title: '10 Kasım' }, { agencyName: 'Örnek Sigorta', quiet: true });
    assert.equal(q.length, 1);
    assert.ok(!/ulaşın/.test(q[0].text + q[0].subtext));
    for (const s of p) assert.deepEqual(banned2(s.text + s.subtext), []);
  });
});

describe('animasyon: açılış ve kapanış kartları', () => {
  it('logolu açılış, başlık, iletişimli kapanış', () => {
    const p = animationPlan({ title: 'Kasko nedir?' }, { agencyName: 'Örnek Sigorta', phone: '0312 000 00 00', website: 'https://ornek.com/', cards: true });
    assert.deepEqual(p.map((s) => s.card ?? 'gorsel'), ['intro', 'gorsel', 'outro']);
    assert.equal(p[0].text, 'Örnek Sigorta');
    assert.equal(p[2].subtext, 'Örnek Sigorta\n0312 000 00 00 · ornek.com');
    const q = animationPlan({ title: '10 Kasım' }, { agencyName: 'Örnek Sigorta', quiet: true, cards: true });
    assert.ok(!/ulaşın/.test(q.map((s) => s.text + s.subtext).join(' ')));
  });
});


describe('3D video zaman çizelgesi', () => {
  it('istasyonlar sırayla, her durakta bölüm yazısı, sonda kapanış', () => {
    const n = 4;
    assert.equal(timelineAt(0, n).s, 0);
    assert.equal(timelineAt(0, n).caption, 0);
    const at1 = timelineAt(MOVE + HOLD / 2, n);
    assert.equal(at1.s, 1);
    assert.equal(at1.caption, 1);
    assert.ok(at1.alpha > 0.9);
    const mid = timelineAt(MOVE + HOLD + MOVE / 2, n);
    assert.ok(mid.s > 1 && mid.s < 2);
    assert.equal(mid.caption, 0);
    const end = timelineAt(journeyDuration(n) - 0.1, n);
    assert.equal(end.s, n + 1);
    assert.equal(end.caption, n + 1);
    let prev = -1;
    for (let t = 0; t < journeyDuration(n); t += 0.05) {
      const s = timelineAt(t, n).s;
      assert.ok(s >= prev - 1e-9);
      prev = s;
    }
  });

  it('12 ürünün sahnesi ve yasaklı ifade içermeyen açıklamaları var', () => {
    assert.equal(SCENE_3D_PRODUCTS.length, 12);
    for (const id of SCENE_3D_PRODUCTS) {
      const d = scene3dFor(id)!;
      assert.ok(d.chapters.length >= 4);
      const all = [d.outro, ...d.chapters.flatMap((c) => [c.title, c.text])].join(' ');
      assert.deepEqual(findBannedPhrases(all), [], id);
    }
    assert.equal(scene3dFor('hayat'), null);
    assert.equal(GENERAL_3D_SCENES.length, 3);
    for (const id of GENERAL_3D_SCENES) {
      const d = generalScene(id)!;
      assert.deepEqual(findBannedPhrases([d.intro, d.outro, ...d.chapters.flatMap((c) => [c.title, c.text])].join(' ')), [], id);
    }
  });
});
