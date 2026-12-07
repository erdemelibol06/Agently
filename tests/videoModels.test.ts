import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { falBody, findVideoModel, heygenBody, multiShotPrompt, narrationOf, parseHeygenVoices, parseVideoPrefs, parseVideoUrl, pickDuration, planVideo, turkishVoices, VIDEO_MODELS, DEFAULT_VIDEO_PREFS } from '../src/lib/videoModels';

describe('video modelleri', () => {
  it('10 model, kimlikler tekil, fal modellerinde uç nokta var', () => {
    assert.equal(VIDEO_MODELS.length, 10);
    assert.equal(new Set(VIDEO_MODELS.map((m) => m.id)).size, 10);
    for (const m of VIDEO_MODELS) if (m.vendor === 'fal') assert.ok(m.endpoint);
  });

  it('süre seçimi ve istek gövdesi', () => {
    const veo = findVideoModel('veo-3.1')!;
    const sora = findVideoModel('sora-2')!;
    const wan = findVideoModel('wan-2.7')!;
    assert.equal(pickDuration(sora, 5), 4);
    assert.equal(pickDuration(sora, 7), 8);
    assert.equal(pickDuration(wan, 40), 15);
    assert.deepEqual(falBody(veo, 'p', 5), { prompt: 'p', aspect_ratio: '9:16', duration: '4s', resolution: '720p', generate_audio: false });
    assert.deepEqual(falBody(wan, 'p', 5), { prompt: 'p', aspect_ratio: '9:16', duration: '5' });
  });

  it('plan: parça parça ya da tek parça, ücret tahmini', () => {
    const wan = findVideoModel('wan-2.7')!;
    const split = planVideo(wan, ['a car', 'a house', 'a family'], true);
    assert.equal(split.parts.length, 3);
    assert.equal(split.totalSeconds, 15);
    assert.equal(split.estimatedCost, 0.75);
    const one = planVideo(findVideoModel('sora-2')!, ['a car', 'a house', 'a family'], false);
    assert.equal(one.parts.length, 1);
    assert.equal(one.totalSeconds, 12);
    assert.match(multiShotPrompt(['a car.', 'a house']), /Shot 1: a car\. Shot 2: a house\./);
  });

  it('yanıttan video adresi', () => {
    assert.equal(parseVideoUrl({ video: { url: 'https://x/v.mp4' } }), 'https://x/v.mp4');
    assert.equal(parseVideoUrl({ data: { output: ['https://cdn/a.mp4?t=1'] } }), 'https://cdn/a.mp4?t=1');
    assert.equal(parseVideoUrl({ nothing: 1 }), null);
  });

  it('HeyGen: seslendirme metni, Türkçe sesler, gövde', () => {
    const text = narrationOf({ hook: 'Kasko nedir?', shots: [{ prompt: 'x', text: 'Aracınızı korur' }, { prompt: 'y', text: 'Hasarları karşılar…' }], cta: 'Bize ulaşın' }, 'Örnek Sigorta');
    assert.equal(text, 'Kasko nedir? Aracınızı korur. Hasarları karşılar. Bize ulaşın Örnek Sigorta.');
    const voices = parseHeygenVoices({ data: { voices: [{ voice_id: '1', name: 'Ayşe', language: 'Turkish', gender: 'female' }, { voice_id: '2', name: 'John', language: 'English' }] } });
    assert.deepEqual(turkishVoices(voices).map((v) => v.id), ['1']);
    const body = heygenBody('av', 'vo', 'Merhaba') as { video_inputs: { voice: { input_text: string } }[]; dimension: { height: number } };
    assert.equal(body.video_inputs[0].voice.input_text, 'Merhaba');
    assert.equal(body.dimension.height, 1280);
  });

  it('ayarlar', () => {
    assert.deepEqual(parseVideoPrefs(null), DEFAULT_VIDEO_PREFS);
    const p = parseVideoPrefs('{"enabled":["sora-2","yok"],"selected":"yok"}');
    assert.deepEqual(p.enabled, ['sora-2']);
    assert.equal(p.selected, 'sora-2');
  });
});
