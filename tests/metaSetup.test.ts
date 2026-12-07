import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appIdFromUrl, extractSecret, isAppSecret, oauthDialogUrl, parseOAuthRedirect } from '../src/lib/social/metaSetup';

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
