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

/**
 * Gemini 2.5 Flash / Flash-Lite düşünme belirteçleri maxOutputTokens'tan düşer: kısa sınırlarda (350-900) yanıt
 * boş ya da yarım (MAX_TOKENS) gelir. Bu kısa işlerde düşünme kapatılır. Diğer modellerde (ör. "-latest") ayar gönderilmez.
 */
function geminiNoThinking(modelId: string): { thinkingConfig?: { thinkingBudget: number } } {
  return /^gemini-2\.5-flash/.test(modelId) && !/image|tts/.test(modelId) ? { thinkingConfig: { thinkingBudget: 0 } } : {};
}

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
      // gpt-oss akıl yürütme belirteçleri de max_tokens'tan düşer; kısa işlerde düşük tutulur (yanıt yarım kalmasın).
      ...(/^openai\/gpt-oss/.test(model) && baseUrl.includes('groq.com') ? { reasoning_effort: 'low' } : {}),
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
            ...geminiNoThinking(modelId),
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

/* ---------- Görsel denetimi (görüntüyü okuyabilen modeller) ---------- */

export interface VisionInput {
  system: string;
  user: string;
  /** Küçültülmüş JPEG, base64. */
  imageBase64: string;
  mimeType: string;
}

/** Görseli modele gösterip JSON yanıtını döndürür. */
export async function analyzeImage(providerId: string, modelId: string, keys: Keys, req: VisionInput): Promise<string> {
  const dataUrl = `data:${req.mimeType};base64,${req.imageBase64}`;
  switch (providerId) {
    case 'gemini': {
      const data = await requestJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
        headers: { 'x-goog-api-key': keys.apiKey },
        body: {
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: [{ inlineData: { mimeType: req.mimeType, data: req.imageBase64 } }, { text: req.user }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 400, responseMimeType: 'application/json', ...geminiNoThinking(modelId) },
        },
        timeoutMs: 60_000,
      });
      const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.map((p) => p?.text ?? '').join('').trim();
      if (!text) throw new AiError('empty', 'Model boş yanıt verdi');
      return text;
    }
    case 'groq':
    case 'openrouter':
    case 'mistral': {
      const base = { groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1', mistral: 'https://api.mistral.ai/v1' }[providerId];
      const image = providerId === 'mistral' ? { type: 'image_url', image_url: dataUrl } : { type: 'image_url', image_url: { url: dataUrl } };
      const data = await requestJson(`${base}/chat/completions`, {
        headers: { Authorization: `Bearer ${keys.apiKey}`, ...(providerId === 'openrouter' ? { 'X-Title': 'Agently' } : {}) },
        body: {
          model: modelId,
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: [{ type: 'text', text: req.user }, image] },
          ],
          temperature: 0.1,
          max_tokens: 400,
          // Bazı ücretsiz modeller JSON kipini desteklemiyor; yanıttaki JSON ayrıca ayıklanır.
          ...(providerId === 'mistral' ? { response_format: { type: 'json_object' } } : {}),
        },
        timeoutMs: 60_000,
      });
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || !text.trim()) throw new AiError('empty', 'Model boş yanıt verdi');
      return text.trim();
    }
    default:
      throw new AiError('bad-request', `Görsel denetimi desteklenmiyor: ${providerId}`);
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

/** Kullanıcının yazdığı model adı; boşsa önerilen model. */
const modelOf = (keys: Keys, fallback: string) => (keys.model ?? '').trim() || fallback;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** OpenAI biçimli yanıt: data[0].b64_json ya da data[0].url. */
function openAiImage(data: any): ImagePayload {
  const item = data?.data?.[0];
  if (typeof item?.b64_json === 'string' && item.b64_json) {
    return { type: 'base64', data: item.b64_json, mimeType: item.b64_json.startsWith('/9j/') ? 'image/jpeg' : 'image/png' };
  }
  if (typeof item?.url === 'string' && item.url) return { type: 'url', url: item.url };
  throw new AiError('empty', 'Görsel üretilemedi');
}

/** Black Forest Labs: istek kuyruğa alınır, sonuç hazır olana dek sorulur. */
async function bflImage(keys: Keys, model: string, prompt: string): Promise<ImagePayload> {
  const headers = { 'x-key': keys.apiKey, accept: 'application/json' };
  const job = await requestJson(`https://api.bfl.ai/v1/${encodeURIComponent(model)}`, {
    headers,
    body: { prompt, width: 1024, height: 1280, output_format: 'jpeg' },
  });
  const pollUrl: string | undefined = job?.polling_url ?? (job?.id ? `https://api.bfl.ai/v1/get_result?id=${encodeURIComponent(job.id)}` : undefined);
  if (!pollUrl) throw new AiError('server', 'İstek kuyruğa alınamadı');
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    await sleep(2000);
    const r = await requestJson(pollUrl, { method: 'GET', headers });
    const status = String(r?.status ?? '');
    if (status === 'Ready') {
      const url = r?.result?.sample;
      if (typeof url !== 'string' || !url) throw new AiError('empty', 'Görsel üretilemedi');
      return { type: 'url', url };
    }
    if (/moderated/i.test(status)) throw new AiError('bad-request', 'İstem içerik denetimine takıldı');
    if (/error|failed|not found/i.test(status)) throw new AiError('server', status);
  }
  throw new AiError('network', 'Zaman aşımı');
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
    /* ---------- Ücretli (kullanıcı açarsa) ---------- */
    case 'openai-image': {
      const data = await requestJson('https://api.openai.com/v1/images/generations', {
        headers: { Authorization: `Bearer ${keys.apiKey}` },
        body: { model: modelOf(keys, modelId), prompt, size: '1024x1536', quality: 'high', n: 1 },
        timeoutMs: 180_000,
      });
      return { image: openAiImage(data), attribution: { sourceName: 'OpenAI GPT Image' } };
    }
    case 'gemini-pro-image': {
      const model = modelOf(keys, modelId);
      const data = await requestJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        headers: { 'x-goog-api-key': keys.apiKey },
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5' } },
        },
        timeoutMs: 150_000,
      });
      const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
      const inline = parts.find((p) => p?.inlineData?.data)?.inlineData;
      if (!inline) throw new AiError('empty', 'Görsel üretilemedi');
      return { image: { type: 'base64', data: inline.data, mimeType: inline.mimeType ?? 'image/png' }, attribution: { sourceName: 'Google Gemini (Nano Banana Pro)' } };
    }
    case 'bfl':
      return { image: await bflImage(keys, modelOf(keys, modelId), prompt), attribution: { sourceName: 'Black Forest Labs (FLUX.2)' } };
    case 'ideogram': {
      const form = new FormData();
      form.append('prompt', prompt);
      form.append('aspect_ratio', '4x5');
      form.append('rendering_speed', 'DEFAULT');
      form.append('magic_prompt', 'OFF');
      const data = await requestJson('https://api.ideogram.ai/v1/ideogram-v3/generate', {
        headers: { 'Api-Key': keys.apiKey },
        body: form,
        timeoutMs: 150_000,
      });
      const url = data?.data?.[0]?.url;
      if (typeof url !== 'string' || !url) throw new AiError('empty', 'Görsel üretilemedi');
      return { image: { type: 'url', url }, attribution: { sourceName: 'Ideogram' } };
    }
    case 'recraft': {
      const data = await requestJson('https://external.api.recraft.ai/v1/images/generations', {
        headers: { Authorization: `Bearer ${keys.apiKey}` },
        body: { prompt, model: modelOf(keys, modelId), n: 1 },
        timeoutMs: 150_000,
      });
      return { image: openAiImage(data), attribution: { sourceName: 'Recraft' } };
    }
    case 'stability': {
      const model = modelOf(keys, modelId).replace(/[^a-z0-9-]/gi, '');
      const form = new FormData();
      form.append('prompt', prompt);
      form.append('aspect_ratio', '4:5');
      form.append('output_format', 'jpeg');
      const data = await requestJson(`https://api.stability.ai/v2beta/stable-image/generate/${model}`, {
        headers: { Authorization: `Bearer ${keys.apiKey}`, Accept: 'application/json' },
        body: form,
        timeoutMs: 150_000,
      });
      const b64 = data?.image;
      if (typeof b64 !== 'string' || !b64) throw new AiError('empty', 'Görsel üretilemedi');
      return { image: { type: 'base64', data: b64, mimeType: 'image/jpeg' }, attribution: { sourceName: 'Stability AI' } };
    }
    case 'xai-image': {
      const data = await requestJson('https://api.x.ai/v1/images/generations', {
        headers: { Authorization: `Bearer ${keys.apiKey}` },
        body: { model: modelOf(keys, modelId), prompt, n: 1 },
        timeoutMs: 150_000,
      });
      return { image: openAiImage(data), attribution: { sourceName: 'xAI Grok Imagine' } };
    }
    case 'fal': {
      const model = modelOf(keys, modelId).replace(/^\/+|\/+$/g, '');
      const data = await requestJson(`https://fal.run/${model.split('/').map(encodeURIComponent).join('/')}`, {
        headers: { Authorization: `Key ${keys.apiKey}` },
        body: { prompt, image_size: 'portrait_4_3', num_images: 1 },
        timeoutMs: 180_000,
      });
      const img = data?.images?.[0] ?? data?.image;
      const url = typeof img === 'string' ? img : img?.url;
      if (typeof url !== 'string' || !url) throw new AiError('empty', 'Görsel üretilemedi');
      if (url.startsWith('data:')) {
        const [, mime, b64] = /^data:([^;]+);base64,(.*)$/.exec(url) ?? [];
        if (b64) return { image: { type: 'base64', data: b64, mimeType: mime }, attribution: { sourceName: 'fal.ai' } };
      }
      return { image: { type: 'url', url }, attribution: { sourceName: `fal.ai (${model})` } };
    }
    case 'zhipu-cogview': {
      // OpenAI biçimli uç; 864x1152 (3:4) en yakın dikey boy. Yanıtta geçici bir adres döner.
      const data = await requestJson('https://open.bigmodel.cn/api/paas/v4/images/generations', {
        headers: { Authorization: `Bearer ${keys.apiKey}` },
        body: { model: modelId, prompt, size: '864x1152' },
        timeoutMs: 120_000,
      });
      return { image: openAiImage(data), attribution: { sourceName: 'Zhipu CogView' } };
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
