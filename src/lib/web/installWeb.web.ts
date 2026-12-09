/**
 * Web sürümü açılışı: tarayıcı yapay zekâ ve sosyal medya servislerine doğrudan bağlanamaz (CORS ve
 * sıkı içerik politikası). Dış adreslere giden her istek kendi sunucumuzdaki aracıdan (/api/proxy) geçer.
 * Aracı yalnızca oturum açmışken çalışır ve çerezleri dış servise iletmez.
 */
type G = typeof globalThis & { __agentlyNativeFetch?: typeof fetch; __agentlyInstalled?: boolean };

export function installWeb(): void {
  const g = globalThis as G;
  if (g.__agentlyInstalled || typeof window === 'undefined') return;
  g.__agentlyInstalled = true;
  const native = window.fetch.bind(window);
  g.__agentlyNativeFetch = native;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : null;
    const raw = req ? req.url : input instanceof URL ? input.href : String(input);
    if (/^(data|blob):/i.test(raw)) return native(input, init);
    let url: URL;
    try {
      url = new URL(raw, location.href);
    } catch {
      return native(input, init);
    }
    if (url.origin === location.origin) {
      const headers = new Headers(init?.headers ?? req?.headers);
      headers.set('X-Agently', '1');
      return native(input, { ...init, headers, credentials: 'same-origin' });
    }
    const headers = new Headers(init?.headers ?? req?.headers);
    headers.set('X-Agently', '1');
    headers.set('X-Target-Url', url.href);
    const method = (init?.method ?? req?.method ?? 'GET').toUpperCase();
    let body = init?.body ?? undefined;
    if (body === undefined && req && method !== 'GET' && method !== 'HEAD') body = await req.arrayBuffer();
    const res = await native('/api/proxy', { method, headers, body, credentials: 'same-origin', signal: init?.signal ?? req?.signal });
    // Yanıtın adresi dış adres olarak görünsün (bazı kodlar res.url'e bakar).
    try {
      Object.defineProperty(res, 'url', { value: res.headers.get('X-Proxy-Final-Url') ?? url.href });
    } catch {}
    return res;
  };
}

/**
 * react-native-web'de Alert.alert hiçbir şey göstermez; onay soruları (ör. "Öne alınsın mı?") kaybolmasın diye
 * tarayıcının kendi pencereleriyle gösterilir. 1 düğme: bilgi; 2 düğme: Tamam/İptal; 3+ düğme: numaralı seçim.
 */
import { Alert, type AlertButton } from 'react-native';

function webAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  const text = [title, message].filter(Boolean).join('\n\n');
  const list = buttons && buttons.length > 0 ? buttons : [{ text: 'Tamam' }];
  setTimeout(() => {
    if (list.length === 1) {
      window.alert(text);
      list[0].onPress?.();
      return;
    }
    const cancel = list.find((b) => b.style === 'cancel');
    const actions = list.filter((b) => b !== cancel);
    if (actions.length === 1) {
      if (window.confirm(`${text}\n\n"Tamam" = ${actions[0].text}`)) actions[0].onPress?.();
      else cancel?.onPress?.();
      return;
    }
    const menu = actions.map((b, i) => `${i + 1}) ${b.text}`).join('\n');
    const ans = window.prompt(`${text}\n\n${menu}\n\nSeçiminizin numarasını yazın${cancel ? ' (boş bırakırsanız: ' + cancel.text + ')' : ''}:`, '');
    const n = Number(ans);
    if (ans && Number.isInteger(n) && n >= 1 && n <= actions.length) actions[n - 1].onPress?.();
    else cancel?.onPress?.();
  }, 0);
}

Alert.alert = webAlert as typeof Alert.alert;
