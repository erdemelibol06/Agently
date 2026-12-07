import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isMobileUnsupportedText, isFacebookBrokenText, isVerifySessionText, isAppCreationUrl, appIdFromUrl, appLoginSettingsUrl, isDomainErrorText, extractSecret, isAppSecret, oauthDialogUrl, parseOAuthRedirect } from '../src/lib/social/metaSetup';

describe('kolay Meta kurulumu', () => {
  it('giriş adresi', () => {
    const u = new URL(oauthDialogUrl('1234567890123', ['pages_show_list', 'instagram_basic']));
    assert.equal(u.searchParams.get('client_id'), '1234567890123');
    assert.equal(u.searchParams.get('response_type'), 'token');
    assert.equal(u.searchParams.get('redirect_uri'), 'https://www.facebook.com/connect/login_success.html');
    assert.equal(u.searchParams.get('scope'), 'pages_show_list,instagram_basic');
  });

  it('yönlendirmeden anahtar ve hata', () => {
    assert.deepEqual(parseOAuthRedirect('https://www.facebook.com/connect/login_success.html#access_token=EAAB123&data_access_expiration_time=1&expires_in=5000'), { token: 'EAAB123' });
    assert.deepEqual(parseOAuthRedirect('https://www.facebook.com/connect/login_success.html?error=access_denied&error_reason=user_denied&error_description=Permissions+error'), { error: 'Permissions error' });
    assert.equal(parseOAuthRedirect('https://www.facebook.com/v23.0/dialog/oauth?x=1'), null);
    assert.equal(parseOAuthRedirect('https://www.facebook.com/connect/login_success.html'), null);
  });

  it('panel adresinden uygulama kimliği', () => {
    assert.equal(appIdFromUrl('https://developers.facebook.com/apps/1234567890123456/dashboard/?business_id=9'), '1234567890123456');
    assert.equal(appIdFromUrl('https://developers.facebook.com/apps/creation/'), null);
    assert.equal(appIdFromUrl('https://developers.facebook.com/apps/'), null);
  });

  it('gizli kod', () => {
    assert.equal(extractSecret('  3F2a9c0d1e2f3a4b5c6d7e8f9a0b1c2d \n'), '3f2a9c0d1e2f3a4b5c6d7e8f9a0b1c2d');
    assert.equal(extractSecret('kısa'), null);
    assert.ok(isAppSecret('3f2a9c0d1e2f3a4b5c6d7e8f9a0b1c2d'));
  });
});

describe('Meta izin denetimi', () => {
  it('eksik ve kapatılmış izinler bulunur; hata Türkçe anlatılır', async () => {
    const { parsePermissions, missingPermissions, explainGraphError } = await import('../src/lib/social/meta');
    const { oauthDialogUrl } = await import('../src/lib/social/metaSetup');
    const s = parsePermissions({ data: [
      { permission: 'pages_show_list', status: 'granted' },
      { permission: 'pages_manage_posts', status: 'granted' },
      { permission: 'instagram_basic', status: 'declined' },
      { permission: 'instagram_content_publish', status: 'granted' },
    ] });
    const m = missingPermissions(s);
    assert.deepEqual(m.required, ['pages_read_engagement']);
    assert.deepEqual(m.instagram, ['instagram_basic']);
    assert.deepEqual(m.declined, ['instagram_basic']);
    const msg = explainGraphError({ code: 100, subcode: null, message: "(#100) Object does not exist, cannot be loaded due to missing permission or reviewable feature. This endpoint requires the 'pages_read_engagement' permission or the 'Page Public Content Access' feature." });
    assert.match(msg, /Sayfa içeriğini okuma \(pages_read_engagement\)/);
    assert.match(msg, /İzinleri yeniden ver/);
    assert.equal(new URL(oauthDialogUrl('123456789', ['a'], true)).searchParams.get('auth_type'), 'rerequest');
  });
});

it('Facebook alan adı hata sayfası tanınır', () => {
  assert.ok(isDomainErrorText("Hata\nURL Yüklenemedi: Bu bağlantının domaini uygulamanın domainlerinde yer almıyor."));
  assert.ok(isDomainErrorText("Can't load URL: The domain of this URL isn't included in the app's domains. Add all domains to App Domains."));
  assert.ok(!isDomainErrorText('Facebook ile devam et'));
  assert.equal(appLoginSettingsUrl('123'), 'https://developers.facebook.com/apps/123/business-login/settings/');
});

it('oturum doğrulama penceresi ve oluşturma ekranı tanınır', () => {
  assert.ok(isVerifySessionText('Verify your session to continue Before you can connect this business portfolio'));
  assert.ok(!isVerifySessionText('App details'));
  assert.ok(isAppCreationUrl('https://developers.facebook.com/apps/creation/'));
  assert.ok(!isAppCreationUrl('https://developers.facebook.com/apps/1234567890/settings/basic/'));
});

it('Facebook genel hata sayfası tanınır', () => {
  assert.ok(isFacebookBrokenText("Sorry, something went wrong. We are working on it and we'll get it fixed as soon as we can."));
  assert.ok(!isFacebookBrokenText('Continue as Ali'));
});

it('Gezgin mobil desteklemiyor sayfası tanınır', () => {
  assert.ok(isMobileUnsupportedText('Bu akışı mobilde desteklemiyoruz'));
  assert.ok(!isMobileUnsupportedText('Generate Access Token'));
});
