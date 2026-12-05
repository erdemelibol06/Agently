import { requestJson } from './http';
import { normalizeBaseUrl } from './custom';
import { AiError } from './types';

/**
 * Sağlayıcı bağlantıları. Her biri tek bir isteği yapar; sıralı geçiş,
 * kota ve kayıt işleri bu dosyanın dışında yapılır.
 * Bu isteklere hiçbir zaman müşteri bilgisi eklenmez.
 */

export type Keys = Record<string, string>;

export interface TextRequest {
  system: string;
  user: string;
  maxTokens?: number;
  json?: boolean;
}

export interface ImageRequest {
  /** Yapay zekâ için İngilizce görsel tarifi. */
  prompt: string;
  /** Stok siteleri için İngilizce anahtar kelimeler. */
  stockQuery: string;
  /** Stok sonuçlarının açıklamasında geçerse sonucu eleyen kelimeler (konuya aykırı içerik). */
  avoid?: string[];
  /** Daha önce kullanılan ya da reddedilen stok sayfa adresleri (tekrar gelmesin). */
  excludeUrls?: string[];
}

/** Stok sonuçlarından konuya aykırı olanları eler, kalan ilk 8 içinden rastgele birini seçer. */
export function pickStockResult<T>(items: T[], describe: (item: T) => string, avoid: string[] = [], random = Math.random): T | null {
  const terms = avoid.map((w) => w.toLowerCase());
  const ok = items.filter((it) => {
    const d = describe(it).toLowerCase();
    return !terms.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(d));
  });
  if (ok.length === 0) return null;
  return ok[Math.floor(random() * Math.min(ok.length, 8))];
}

export interface Attribution {
  sourceName: string;
  author?: string;
  sourceUrl?: string;
}

export type ImagePayload =
  | { type: 'base64'; data: string; mimeType: string }
  | { type: 'url'; url: string; headers?: Record<string, string> };

export interface ImageResult {
  image: ImagePayload;
  attribution?: Attribution;
}

/* ---------- Metin ---------- */

async function openAiCompatible(baseUrl: string, apiKey: string, model: string, req: TextRequest, extraHeaders: Record<string, string> = {}) {
  const data = await requestJson(`${baseUrl}/chat/completions`, {
    headers: { Authorization: `Bearer ${apiKey}`, ...extraHeaders },
    body: {
      model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
      temperature: 0.8,
      max_tokens: req.maxTokens ?? 900,
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    },
  });
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new AiError('empty', 'Model boş yanıt verdi');
  return text.trim();
}

let openRouterFreeModels: { list: string[]; at: number } | null = null;

/** OpenRouter'da o an ücretsiz olan modelleri bulur (liste sık değiştiği için sabit yazılmaz). */
async function pickOpenRouterFreeModel(apiKey: string): Promise<string[]> {
  if (openRouterFreeModels && Date.now() - openRouterFreeModels.at < 6 * 3600_000) return openRouterFreeModels.list;
  const data = await requestJson('https://openrouter.ai/api/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } });
  const list: string[] = (data?.data ?? [])
    .filter((m: any) => typeof m?.id === 'string' && m.id.endsWith(':free') && (m?.context_length ?? 0) >= 8000)
    .filter((m: any) => !/vision|vl|image|audio/i.test(m.id))
    .map((m: any) => m.id as string);
  if (list.length === 0) throw new AiError('empty', 'Şu an ücretsiz OpenRouter modeli bulunamadı');
  openRouterFreeModels = { list, at: Date.now() };
  return list;
}

export async function generateText(providerId: string, modelId: string, keys: Keys, req: TextRequest): Promise<{ text: string; model: string }> {
  switch (providerId) {
    case 'groq':
      return { text: await openAiCompatible('https://api.groq.com/openai/v1', keys.apiKey, modelId, req), model: modelId };
    case 'custom': {
      const model = (keys.model ?? '').trim();
      if (!model) throw new AiError('not-configured', 'Model adı girilmemiş');
      return { text: await openAiCompatible(normalizeBaseUrl(keys.baseUrl ?? ''), keys.apiKey, model, req), model };
    }
    case 'mistral':
      return { text: await openAiCompatible('https://api.mistral.ai/v1', keys.apiKey, modelId, req), model: modelId };
    case 'openrouter': {
      const models = modelId === 'auto-free' ? (await pickOpenRouterFreeModel(keys.apiKey)).slice(0, 3) : [modelId];
      let last: unknown;
      for (const m of models) {
        try {
          const text = await openAiCompatible('https://openrouter.ai/api/v1', keys.apiKey, m, { ...req, json: false }, { 'X-Title': 'Agently' });
          return { text, model: m };
        } catch (e) {
          last = e;
          if (e instanceof AiError && (e.type === 'auth' || e.type === 'network')) throw e;
        }
      }
      throw last;
    }
    case 'gemini': {
      const data = await requestJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
        headers: { 'x-goog-api-key': keys.apiKey },
        body: {
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: [{ text: req.user }] }],
          generationConfig: {
            temperature: 0.8,
            maxOutputTokens: req.maxTokens ?? 900,
            ...(req.json ? { responseMimeType: 'application/json' } : {}),
          },
        },
      });
      const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.map((p) => p?.text ?? '').join('').trim();
      if (!text) throw new AiError('empty', 'Model boş yanıt verdi');
      return { text, model: modelId };
    }
    default:
      throw new AiError('bad-request', `Bilinmeyen metin sağlayıcısı: ${providerId}`);
  }
}

/* ---------- Görsel ---------- */

const NO_TEXT_SUFFIX =
  ' Absolutely no text, letters, numbers, logos or watermarks in the image. Keep calm, uncluttered areas near the top and bottom edges for headline overlays. No recognizable real people.';

const cloudflareUrl = (keys: Keys, modelId: string) =>
  `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(keys.accountId.trim())}/ai/run/${modelId}`;

function cloudflareImage(data: any): ImagePayload {
  const b64 = data?.result?.image ?? data?.image;
  if (typeof b64 !== 'string' || !b64) throw new AiError('empty', 'Görsel üretilemedi');
  return { type: 'base64', data: b64, mimeType: b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' };
}

export async function generateImage(providerId: string, modelId: string, keys: Keys, req: ImageRequest): Promise<ImageResult> {
  const prompt = req.prompt + NO_TEXT_SUFFIX;
  switch (providerId) {
    case 'cloudflare-lucid': {
      // Leonardo Lucid Origin: istemi en iyi izleyen, reklam kalitesinde model (aynı Cloudflare hesabı).
      const data = await requestJson(cloudflareUrl(keys, modelId), {
        headers: { Authorization: `Bearer ${keys.apiToken}` },
        body: { prompt, width: 896, height: 1120 },
        timeoutMs: 120_000,
      });
      return { image: cloudflareImage(data), attribution: { sourceName: 'Cloudflare Workers AI (Lucid Origin)' } };
    }
    case 'cloudflare-flux2': {
      // FLUX.2: istek çok parçalı form olarak gönderilir.
      const form = new FormData();
      form.append('prompt', prompt);
      form.append('width', '896');
      form.append('height', '1120');
      const data = await requestJson(cloudflareUrl(keys, modelId), {
        headers: { Authorization: `Bearer ${keys.apiToken}` },
        body: form,
        timeoutMs: 120_000,
      });
      return { image: cloudflareImage(data), attribution: { sourceName: 'Cloudflare Workers AI (FLUX.2)' } };
    }
    case 'cloudflare': {
      const accountId = encodeURIComponent(keys.accountId.trim());
      const data = await requestJson(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${modelId}`, {
        headers: { Authorization: `Bearer ${keys.apiToken}` },
        body: { prompt, steps: 8 },
        timeoutMs: 90_000,
      });
      const b64 = data?.result?.image;
      if (typeof b64 !== 'string' || !b64) throw new AiError('empty', 'Görsel üretilemedi');
      return { image: { type: 'base64', data: b64, mimeType: 'image/jpeg' }, attribution: { sourceName: 'Cloudflare Workers AI (FLUX)' } };
    }
    case 'gemini': {
      const data = await requestJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
        headers: { 'x-goog-api-key': keys.apiKey },
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5' } },
        },
        timeoutMs: 90_000,
      });
      const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
      const inline = parts.find((p) => p?.inlineData?.data)?.inlineData;
      if (!inline) throw new AiError('empty', 'Görsel üretilemedi');
      return { image: { type: 'base64', data: inline.data, mimeType: inline.mimeType ?? 'image/png' }, attribution: { sourceName: 'Google Gemini' } };
    }
    case 'pollinations': {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1080&height=1350&model=${encodeURIComponent(modelId)}&nologo=true&safe=true&seed=${Math.floor(Math.random() * 1e6)}`;
      return {
        image: { type: 'url', url, headers: keys.apiKey ? { Authorization: `Bearer ${keys.apiKey}` } : undefined },
        attribution: { sourceName: 'Pollinations.ai' },
      };
    }
    case 'pexels': {
      const q = encodeURIComponent(req.stockQuery);
      const data = await requestJson(`https://api.pexels.com/v1/search?query=${q}&orientation=portrait&per_page=30`, {
        headers: { Authorization: keys.apiKey },
      });
      const photos: any[] = (data?.photos ?? []).filter((x: any) => !req.excludeUrls?.includes(x.url));
      const p = pickStockResult(photos, (x) => `${x.alt ?? ''} ${x.url ?? ''}`, req.avoid);
      if (!p) throw new AiError('empty', 'Konuya uygun stok fotoğraf bulunamadı');
      return {
        image: { type: 'url', url: p.src?.portrait ?? p.src?.large2x ?? p.src?.original },
        attribution: { sourceName: 'Pexels', author: p.photographer, sourceUrl: p.url },
      };
    }
    case 'pixabay': {
      const q = encodeURIComponent(req.stockQuery);
      const data = await requestJson(
        `https://pixabay.com/api/?key=${encodeURIComponent(keys.apiKey)}&q=${q}&image_type=photo&orientation=vertical&safesearch=true&per_page=30`,
      );
      const hits: any[] = (data?.hits ?? []).filter((x: any) => !req.excludeUrls?.includes(x.pageURL));
      const h = pickStockResult(hits, (x) => `${x.tags ?? ''} ${x.pageURL ?? ''}`, req.avoid);
      if (!h) throw new AiError('empty', 'Konuya uygun stok fotoğraf bulunamadı');
      return {
        image: { type: 'url', url: h.largeImageURL ?? h.webformatURL },
        attribution: { sourceName: 'Pixabay', author: h.user, sourceUrl: h.pageURL },
      };
    }
    default:
      throw new AiError('bad-request', `Bilinmeyen görsel sağlayıcısı: ${providerId}`);
  }
}
