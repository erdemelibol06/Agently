/**
 * Giriş sayfası (oturumsuz görülebilen tek sayfa). Satır içi betik yok: betik /giris.js'den gelir (CSP: script-src 'self').
 * Sayfa dış kaynak yüklemez; tüm metinler Türkçe.
 */

export const LOGIN_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const LOGIN_HTML = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Agently · Giriş</title>
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Agently">
<meta name="theme-color" content="#F5F6F8">
<link rel="stylesheet" href="/giris.css">
</head>
<body>
<main class="card">
  <h1>Agently</h1>
  <p id="msg" class="msg" role="status" aria-live="polite"></p>

  <section id="v-login" hidden>
    <p id="move-note" class="note" hidden></p>
    <p>Bu cihazın kilidini açtığınız yöntemle (Face ID, parmak izi, Windows Hello) giriş yapın.</p>
    <button id="b-login" class="primary">Giriş yap</button>
    <button id="b-show-rec" class="link">Passkey'li cihazım yanımda değil</button>
    <div id="rec" hidden>
      <label for="i-rec">Kurtarma kodu</label>
      <input id="i-rec" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX">
      <button id="b-rec">Kodla devam et</button>
    </div>
  </section>

  <section id="v-setup" hidden>
    <p>İlk kurulum. Sunucuyu kurarken size verilen <b>kurulum kodunu</b> yazın, sonra bu cihazı passkey olarak kaydedin.</p>
    <label for="i-setup">Kurulum kodu</label>
    <input id="i-setup" autocomplete="off" spellcheck="false">
    <label for="i-name1">Bu cihazın adı</label>
    <input id="i-name1" value="Bilgisayar" maxlength="40">
    <button id="b-setup" class="primary">Bu cihazı kaydet</button>
  </section>

  <section id="v-recovery" hidden>
    <p>Kurtarma kodu kabul edildi. 15 dakika içinde bu cihazı yeni passkey olarak kaydedin.</p>
    <label for="i-name2">Bu cihazın adı</label>
    <input id="i-name2" value="Yeni cihaz" maxlength="40">
    <button id="b-reg" class="primary">Bu cihazı kaydet</button>
  </section>

  <section id="v-move" hidden>
    <p><b>Yeni adrese hoş geldiniz.</b> Giriş anahtarları (passkey) adrese bağlı olduğu için bu cihazı bu adres için bir kez kaydetmeniz gerekiyor. 15 dakikanız var.</p>
    <label for="i-name3">Bu cihazın adı</label>
    <input id="i-name3" value="iPhone" maxlength="40">
    <button id="b-move" class="primary">Bu cihazı kaydet</button>
  </section>

  <section id="v-codes" hidden>
    <p><b>Kurtarma kodlarınız.</b> Passkey'li cihazlarınızın hepsini kaybederseniz yalnızca bunlarla girebilirsiniz.
    Her biri bir kez kullanılır. Bir kâğıda yazın ya da şifre yöneticinize kaydedin; bu sayfa kapandıktan sonra bir daha gösterilmez.</p>
    <ol id="codes" class="codes"></ol>
    <button id="b-copy">Kopyala</button>
    <label class="check"><input type="checkbox" id="c-saved"> Kodları güvenli bir yere kaydettim</label>
    <button id="b-continue" class="primary" disabled>Uygulamaya geç</button>
  </section>

  <p id="nosupport" class="msg err" hidden>Bu tarayıcı passkey desteklemiyor. Güncel Safari, Chrome ya da Edge kullanın.</p>
</main>
<script src="/giris.js"></script>
</body>
</html>`;

export const LOGIN_CSS = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;padding:16px}
.card{background:#fff;border-radius:16px;padding:28px;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.3)}
h1{margin:0 0 12px;font-size:26px}
label{display:block;margin:14px 0 6px;font-weight:600;font-size:14px}
input:not([type]),input[type=text]{width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:10px;font-size:16px}
button{display:block;width:100%;margin-top:14px;padding:13px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:16px;cursor:pointer}
button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}
button:disabled{opacity:.5;cursor:default}
button.link{border:0;background:none;color:#2563eb;text-decoration:underline;padding:8px}
.msg{min-height:1.5em;color:#334155}
.note{background:#EEF3FC;border-radius:10px;padding:10px 12px;color:#1E3A8A}
.err{color:#b91c1c}
.codes{font:600 17px/1.9 ui-monospace,Menlo,Consolas,monospace;background:#f1f5f9;border-radius:10px;padding:12px 12px 12px 40px}
.check{display:flex;gap:8px;align-items:center;font-weight:400}
`;

export const LOGIN_JS = `(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const views = ['v-login', 'v-setup', 'v-recovery', 'v-codes', 'v-move'];
  const show = (v) => views.forEach((x) => { $(x).hidden = x !== v; });
  const say = (t, err) => { const m = $('msg'); m.textContent = t || ''; m.className = 'msg' + (err ? ' err' : ''); };

  const b2u = (b) => { const u = new Uint8Array(b); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); };
  const u2b = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); const o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o.buffer; };

  async function api(path, body) {
    const r = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Agently': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = {};
    try { data = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(data.error || 'Bir sorun oldu (' + r.status + ')');
    return data;
  }

  function creationOptions(o) {
    return { ...o, challenge: u2b(o.challenge), user: { ...o.user, id: u2b(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: u2b(c.id) })) };
  }
  function requestOptions(o) {
    return { ...o, challenge: u2b(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: u2b(c.id) })) };
  }
  function regJSON(c) {
    const r = c.response;
    return { id: c.id, rawId: b2u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults(),
      authenticatorAttachment: c.authenticatorAttachment || undefined,
      response: { clientDataJSON: b2u(r.clientDataJSON), attestationObject: b2u(r.attestationObject),
        transports: r.getTransports ? r.getTransports() : [] } };
  }
  function authJSON(c) {
    const r = c.response;
    return { id: c.id, rawId: b2u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults(),
      authenticatorAttachment: c.authenticatorAttachment || undefined,
      response: { clientDataJSON: b2u(r.clientDataJSON), authenticatorData: b2u(r.authenticatorData),
        signature: b2u(r.signature), userHandle: r.userHandle ? b2u(r.userHandle) : undefined } };
  }
  const friendly = (e) => (e && e.name === 'NotAllowedError') ? 'İşlem iptal edildi ya da süre doldu.' : (e && e.message) || 'Bir sorun oldu.';

  async function register(begin, name) {
    const { challengeId, options, mode } = begin;
    const cred = await navigator.credentials.create({ publicKey: creationOptions(options) });
    return api('/auth/register/finish', { mode, challengeId, name, response: regJSON(cred) });
  }

  function goApp() { location.replace('/'); }
  let moveTo = null;
  async function moveNow() {
    say('Yeni adrese geçiliyor...');
    const r = await api('/auth/move/create', {});
    location.replace(r.url);
  }
  async function afterLogin() { if (moveTo) await moveNow(); else goApp(); }

  function showCodes(codes) {
    const ol = $('codes'); ol.textContent = '';
    codes.forEach((c) => { const li = document.createElement('li'); li.textContent = c; ol.appendChild(li); });
    $('b-copy').onclick = async () => { try { await navigator.clipboard.writeText(codes.join('\\n')); say('Kopyalandı.'); } catch (e) { say('Kopyalanamadı; elle yazın.', true); } };
    $('c-saved').onchange = () => { $('b-continue').disabled = !$('c-saved').checked; };
    $('b-continue').onclick = goApp;
    show('v-codes'); say('');
  }

  function busy(btn, on) { btn.disabled = on; }

  $('b-login').onclick = async () => {
    const b = $('b-login'); busy(b, true); say('');
    try {
      const { challengeId, options } = await api('/auth/login/begin', {});
      const cred = await navigator.credentials.get({ publicKey: requestOptions(options) });
      await api('/auth/login/finish', { challengeId, response: authJSON(cred) });
      await afterLogin();
    } catch (e) { say(friendly(e), true); } finally { busy(b, false); }
  };
  $('b-show-rec').onclick = () => { $('rec').hidden = false; $('i-rec').focus(); };
  $('b-rec').onclick = async () => {
    const b = $('b-rec'); busy(b, true); say('');
    try { await api('/auth/recovery', { code: $('i-rec').value }); show('v-recovery'); say(''); }
    catch (e) { say(friendly(e), true); } finally { busy(b, false); }
  };
  $('b-setup').onclick = async () => {
    const b = $('b-setup'); busy(b, true); say('');
    try {
      const begin = await api('/auth/setup/begin', { code: $('i-setup').value });
      const r = await register(begin, $('i-name1').value);
      showCodes(r.recoveryCodes || []);
    } catch (e) { say(friendly(e), true); } finally { busy(b, false); }
  };
  $('b-move').onclick = async () => {
    const b = $('b-move'); busy(b, true); say('');
    try { const begin = await api('/auth/register/begin', {}); await register(begin, $('i-name3').value); goApp(); }
    catch (e) { say(friendly(e), true); } finally { busy(b, false); }
  };
  $('b-reg').onclick = async () => {
    const b = $('b-reg'); busy(b, true); say('');
    try { const begin = await api('/auth/register/begin', {}); await register(begin, $('i-name2').value); goApp(); }
    catch (e) { say(friendly(e), true); } finally { busy(b, false); }
  };

  (async () => {
    if (!window.PublicKeyCredential) { $('nosupport').hidden = false; return; }
    try {
      const m = /^#tasi=([A-Za-z0-9_-]+)$/.exec(location.hash);
      if (m) {
        history.replaceState(null, '', location.pathname);
        try { await api('/auth/move/claim', { token: m[1] }); show('v-move'); return; }
        catch (e) { say(friendly(e), true); }
      }
      const s = await api('/auth/status');
      moveTo = s.moveTo || null;
      if (s.loggedIn) return afterLogin();
      if (!moveTo && s.legacy && !s.setupNeeded) {
        const n = $('move-note'); n.hidden = false;
        n.textContent = 'Bu adreste ilk kez mi giriyorsunuz? Önce eski adresi açın (' + s.legacy.replace('https://', '') + '), orada giriş yapın; sizi buraya getirip bu cihazı kaydedeceğiz.';
      }
      if (moveTo) {
        const n = $('move-note'); n.hidden = false;
        n.textContent = "Agently'nin yeni adresi: " + moveTo.replace('https://', '') + '. Burada giriş yapın; sizi yeni adrese taşıyıp bu cihazı orada da kaydedeceğiz.';
      }
      show(s.setupNeeded ? 'v-setup' : s.recovery ? 'v-recovery' : 'v-login');
    } catch (e) { say(friendly(e), true); }
  })();
})();
`;
