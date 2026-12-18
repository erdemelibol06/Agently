import { findProvider } from '@/features/ai/aiService';
import { requestJson } from '@/lib/ai/http';
import { AiError } from '@/lib/ai/types';
import { getKeys } from '@/lib/secrets';
import { decodePcm, VOICE_STYLE } from '@/lib/voiceover';

/**
 * Gemini ses modeli (TTS) ile Türkçe seslendirme: ücretsiz katmanda kullanılır, kayıtlı Gemini anahtarıyla. Önce yeni
 * Interactions API'si (3.8 Flash TTS, sonra Flash-Lite), olmazsa eski generateContent TTS modeli denenir.
 */
const INTERACTION_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
const LEGACY_MODELS = ['gemini-2.5-flash-preview-tts'];

export async function geminiKey(): Promise<string | null> {
  const p = findProvider('gemini');
  if (!p) return null;
  return (await getKeys(p).catch(() => ({}) as Record<string, string>)).apiKey?.trim() || null;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function audioOf(data: any): string | null {
  const steps: any[] = Array.isArray(data?.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const c: any[] = Array.isArray(steps[i]?.content) ? steps[i].content : [];
    for (let k = c.length - 1; k >= 0; k--) if (c[k]?.type === 'audio' && typeof c[k]?.data === 'string') return c[k].data;
  }
  if (typeof data?.output_audio?.data === 'string') return data.output_audio.data;
  const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
  const p = parts.find((x) => typeof x?.inlineData?.data === 'string');
  return p ? p.inlineData.data : null;
}

/** Metni seslendirir; mono örnekler ve örnekleme hızı döner. */
export async function speak(text: string, voice: string, apiKey: string): Promise<{ samples: Float32Array; rate: number }> {
  let last: unknown = null;
  const attempts: (() => Promise<any>)[] = [
    ...INTERACTION_MODELS.map(
      (model) => () =>
        requestJson('https://generativelanguage.googleapis.com/v1beta/interactions', {
          headers: { 'x-goog-api-key': apiKey },
          body: {
            model,
            input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: VOICE_STYLE }] }] }],
            response_format: { type: 'audio' },
            generation_config: { speech_config: [{ voice }] },
          },
          timeoutMs: 180_000,
        }),
    ),
    ...LEGACY_MODELS.map(
      (model) => () =>
        requestJson(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          headers: { 'x-goog-api-key': apiKey },
          body: {
            contents: [{ parts: [{ text: `Read in Turkish, ${VOICE_STYLE}: ${text.replace(/<long pause>/g, '...')}` }] }],
            generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
          },
          timeoutMs: 180_000,
        }),
    ),
  ];
  for (const run of attempts) {
    try {
      const b64 = audioOf(await run());
      if (!b64) throw new AiError('empty', 'Ses gelmedi');
      const out = decodePcm(base64ToBytes(b64));
      if (out.samples.length < out.rate) throw new AiError('empty', 'Ses çok kısa');
      return out;
    } catch (e) {
      last = e;
      // Anahtar hatası ya da kota: diğer modeller de aynı yanıtı verir.
      if (e instanceof AiError && (e.type === 'auth' || e.type === 'network')) break;
    }
  }
  const m = last instanceof Error ? last.message : String(last);
  if (last instanceof AiError && last.status === 429) throw new Error('Gemini ücretsiz ses kotası şimdilik doldu; biraz sonra yeniden deneyin.');
  if (last instanceof AiError && last.type === 'auth') throw new Error('Gemini anahtarı geçersiz (Ayarlar > Yapay zekâ modelleri).');
  throw new Error(m || 'Seslendirme yapılamadı');
}
