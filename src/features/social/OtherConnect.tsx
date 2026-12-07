import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow, TextField } from '@/components';
import { daysLeft, expiryText, LINKEDIN_TOKEN_DAYS } from '@/lib/social/platforms';
import { useTheme } from '@/theme';
import { checkLinkedIn, checkX, connectLinkedIn, connectX, disconnectLinkedIn, disconnectX, getLinkedInConnection, getXConnection, type Connection } from './accountsService';
import { GuideStep, GuideText } from './GuideStep';

const X_PORTAL = 'https://developer.x.com/en/portal/dashboard';
const LI_APPS = 'https://www.linkedin.com/developers/apps';
const LI_TOKEN = 'https://www.linkedin.com/developers/tools/oauth/token-generator';
const LI_REDIRECT = 'https://www.linkedin.com/developers/tools/oauth/redirect';
const LI_SCOPES = 'openid profile w_member_social';

const ext = (url: string) => () => Linking.openURL(url);

/** Bağlı hesap kartı: kontrol ve kaldırma. */
function ConnectedCard({ title, conn, note, onCheck, onRemove }: { title: string; conn: Connection; note?: string; onCheck: () => Promise<string>; onRemove: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  return (
    <View style={{ gap: t.spacing.md }}>
      <Card padded={false}>
        <ListRow icon="check" title={conn.name} subtitle={`${title} · ${new Date(conn.connectedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} tarihinde bağlandı`} last />
      </Card>
      {note ? (
        <AppText variant="caption" color="textSecondary">
          {note}
        </AppText>
      ) : null}
      <Button
        title="Bağlantıyı kontrol et"
        variant="secondary"
        icon="refresh"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setStatus(null);
          try {
            setStatus(`Bağlantı çalışıyor: ${await onCheck()}`);
          } catch (e) {
            setStatus((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {status ? (
        <AppText variant="caption" color="textSecondary" align="center">
          {status}
        </AppText>
      ) : null}
      <Button title="Bağlantıyı kaldır" variant="ghost" onPress={onRemove} />
    </View>
  );
}

function confirmRemove(name: string, run: () => Promise<void>) {
  Alert.alert('Bağlantı kaldırılsın mı?', `${name} anahtarları telefondan silinir. Hesap adresiniz yerinde kalır.`, [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Kaldır', style: 'destructive', onPress: () => run() },
  ]);
}

/* ---------- X ---------- */

export function XConnect() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [conn, setConn] = useState<Connection | null | undefined>(undefined);
  const [keys, setKeys] = useState({ consumerKey: '', consumerSecret: '', token: '', tokenSecret: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => getXConnection(db).then(setConn), [db]);
  useEffect(() => {
    load();
  }, [load]);
  if (conn === undefined) return null;

  if (conn) {
    return (
      <ConnectedCard
        title="X hesabı"
        conn={conn}
        note="X anahtarları süresizdir. X'te parolanızı değiştirir ya da Developer Portal'da anahtarları yenilerseniz bağlantıyı kaldırıp yeni anahtarlarla bağlayın."
        onCheck={() => checkX(db)}
        onRemove={() => confirmRemove('X', async () => (await disconnectX(db), setConn(null)))}
      />
    );
  }

  const set = (k: keyof typeof keys) => (v: string) => {
    setKeys({ ...keys, [k]: v.trim() });
    setError(null);
  };
  const ready = Object.values(keys).every(Boolean);
  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="callout">
          X, kendi geliştirici uygulamanızın dört anahtarıyla bağlanır. Anahtarlar süresizdir; bir kez girersiniz.
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="Kendi geliştirici hesabınız" tone="info" />
          <Badge label="Plana göre ücretli olabilir" tone="warning" />
        </View>
      </Card>
      <Card style={{ gap: t.spacing.lg }}>
        <AppText variant="label" color="textSecondary">
          Bir kerelik kurulum (bilgisayardan daha kolay)
        </AppText>
        <GuideStep n={1} title="Geliştirici hesabı açın">
          <GuideText>
            X Developer Portal'a acentenin X hesabıyla giriş yapın ve geliştirici hesabı oluşturun. Kullanım amacına kısaca "Kendi işletme hesabımda kendi hazırladığım içerikleri paylaşmak" yazabilirsiniz. X'in API planları ve ücretleri zaman zaman değişir; paylaşım (yazma) izni veren planı portalda kontrol edin.
          </GuideText>
          <Button title="Developer Portal'ı aç" variant="ghost" size="small" icon="external" onPress={ext(X_PORTAL)} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
        <GuideStep n={2} title="Proje ve uygulama oluşturun">
          <GuideText>Projects & Apps bölümünde bir proje, içinde de bir uygulama oluşturun (ad örneği: "Acente Paylaşım").</GuideText>
        </GuideStep>
        <GuideStep n={3} title="Yazma iznini açın">
          <GuideText>
            Uygulamanın ayarlarında User authentication settings {'>'} Set up: App permissions için "Read and write", Type of App için "Web App, Automated App or Bot" seçin. Callback URI ve Website URL alanlarına acentenizin web adresini yazıp kaydedin (bu adres yalnızca form için istenir).
          </GuideText>
        </GuideStep>
        <GuideStep n={4} title="Dört anahtarı alın">
          <GuideText>
            Keys and tokens sekmesinde: Consumer Keys {'>'} API Key and Secret için Regenerate (API Key ve API Key Secret). Authentication Tokens {'>'} Access Token and Secret için Generate (Access Token ve Access Token Secret). Access Token'ın altında "Read and Write" yazmalı; 3. adımdan önce oluşturduysanız Regenerate ile yenileyin. Anahtarlar yalnızca bir kez gösterilir.
          </GuideText>
        </GuideStep>
        <GuideStep n={5} title="Anahtarları buraya yapıştırın" />
        <TextField label="API Key" value={keys.consumerKey} onChangeText={set('consumerKey')} autoCapitalize="none" autoCorrect={false} />
        <TextField label="API Key Secret" value={keys.consumerSecret} onChangeText={set('consumerSecret')} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <TextField label="Access Token" value={keys.token} onChangeText={set('token')} autoCapitalize="none" autoCorrect={false} />
        <TextField label="Access Token Secret" value={keys.tokenSecret} onChangeText={set('tokenSecret')} autoCapitalize="none" autoCorrect={false} secureTextEntry error={error} />
        <Button
          title="Bağlan"
          icon="key"
          loading={busy}
          disabled={!ready}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              setConn(await connectX(db, keys));
              setKeys({ consumerKey: '', consumerSecret: '', token: '', tokenSecret: '' });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
        <AppText variant="caption" color="textTertiary">
          Bağlan'a basınca anahtarlar X'e sorularak doğrulanır; hesabınızın adı görünürse bağlantı tamamdır.
        </AppText>
      </Card>
    </View>
  );
}

/* ---------- LinkedIn ---------- */

export function LinkedInConnect() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [conn, setConn] = useState<Connection | null | undefined>(undefined);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getLinkedInConnection(db).then(setConn);
  }, [db]);
  if (conn === undefined) return null;

  if (conn) {
    const left = daysLeft(conn.connectedAt, LINKEDIN_TOKEN_DAYS, new Date());
    return (
      <View style={{ gap: t.spacing.md }}>
        <ConnectedCard
          title="LinkedIn hesabı"
          conn={conn}
          note={`${expiryText(left)} LinkedIn anahtarları ${LINKEDIN_TOKEN_DAYS} gün geçerlidir; süre dolunca bağlantıyı kaldırıp Token Generator'dan aldığınız yeni anahtarla bağlayın.`}
          onCheck={() => checkLinkedIn(db)}
          onRemove={() => confirmRemove('LinkedIn', async () => (await disconnectLinkedIn(db), setConn(null)))}
        />
        {left < 7 ? <Button title="Token Generator'ı aç" variant="secondary" icon="external" onPress={ext(LI_TOKEN)} /> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="callout">LinkedIn, ücretsiz bir LinkedIn geliştirici uygulamasından alınan anahtarla bağlanır. Anahtar 60 gün geçerlidir; süre dolmadan uygulama hatırlatır.</AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="Ücretsiz" tone="success" />
          <Badge label="60 günde bir yenilenir" tone="info" />
        </View>
      </Card>
      <Card style={{ gap: t.spacing.lg }}>
        <AppText variant="label" color="textSecondary">
          Bir kerelik kurulum (bilgisayardan daha kolay)
        </AppText>
        <GuideStep n={1} title="Uygulama oluşturun">
          <GuideText>
            LinkedIn Developers'ta Create app'e basın. Uygulama adı (ör. "Acente Paylaşım"), acentenizin LinkedIn Sayfası ve bir logo girin. Uygulama bir LinkedIn Sayfasına bağlanmak zorundadır; Sayfanız yoksa önce LinkedIn'de ücretsiz bir şirket sayfası açın.
          </GuideText>
          <Button title="LinkedIn Developers'ı aç" variant="ghost" size="small" icon="external" onPress={ext(LI_APPS)} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
        <GuideStep n={2} title="İki ürünü ekleyin">
          <GuideText>Uygulamanın Products sekmesinde "Sign In with LinkedIn using OpenID Connect" ve "Share on LinkedIn" için Request access'e basın; ikisi de genellikle hemen açılır.</GuideText>
        </GuideStep>
        <GuideStep n={3} title="Yönlendirme adresini ekleyin">
          <GuideText>Auth sekmesinde Authorized redirect URLs for your app bölümüne aşağıdaki adresi ekleyip kaydedin:</GuideText>
          <AppText variant="caption" color="primary" selectable>
            {LI_REDIRECT}
          </AppText>
          <Button title="Adresi kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(LI_REDIRECT)} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
        <GuideStep n={4} title="Anahtar oluşturun">
          <GuideText>
            OAuth Token Generator'da uygulamanızı seçin; openid, profile ve w_member_social izinlerini işaretleyip Request access token'a basın. LinkedIn hesabınızla onaylayın ve çıkan Access token'ı kopyalayın.
          </GuideText>
          <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
            <Button title="Token Generator'ı aç" variant="ghost" size="small" icon="external" onPress={ext(LI_TOKEN)} />
            <Button title="İzinleri kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(LI_SCOPES)} />
          </View>
        </GuideStep>
        <GuideStep n={5} title="Anahtarı buraya yapıştırın" />
        <TextField
          label="Access token"
          value={token}
          onChangeText={(v) => {
            setToken(v.trim());
            setError(null);
          }}
          placeholder="AQ…"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          error={error}
        />
        <Button
          title="Bağlan"
          icon="key"
          loading={busy}
          disabled={!token}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              setConn(await connectLinkedIn(db, token));
              setToken('');
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
        <AppText variant="caption" color="textTertiary">
          Bu izinlerle kişisel profilinizde paylaşım yapılır. Şirket sayfasında paylaşım için LinkedIn'in Community Management API onayı gerekir; bu, LinkedIn'e ayrıca başvuru ister.
        </AppText>
      </Card>
    </View>
  );
}

/* ---------- TikTok ---------- */

export function TikTokGuide() {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="callout">
          TikTok'ta otomatik paylaşım, TikTok'un denetiminden geçmiş bir geliştirici uygulaması ve sunucu üzerinden giriş ister; denetimden geçmemiş uygulamalar yalnızca "Yalnızca ben" görünürlüğünde paylaşabilir. Agently sunucusuz çalıştığı için TikTok paylaşımı TikTok uygulamasıyla yapılır.
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="TikTok uygulamasıyla" tone="info" />
          <Badge label="Anahtar gerekmez" tone="success" />
        </View>
      </Card>
      <Card style={{ gap: t.spacing.lg }}>
        <AppText variant="label" color="textSecondary">
          Hazırlık ve paylaşım
        </AppText>
        <GuideStep n={1} title="İşletme hesabına geçin">
          <GuideText>TikTok'ta Profil {'>'} sağ üstteki ☰ {'>'} Ayarlar ve gizlilik {'>'} Hesap {'>'} İşletme hesabına geç. İşletme hesabı istatistikleri ve ticari kullanıma uygun müzik kitaplığını açar.</GuideText>
        </GuideStep>
        <GuideStep n={2} title="Kullanıcı adınızı yukarıya yazın">
          <GuideText>Kullanıcı adınız paylaşım hatırlatmalarında ve hazır içerik listesinde görünür.</GuideText>
        </GuideStep>
        <GuideStep n={3} title="Paylaşırken">
          <GuideText>
            Havuz {'>'} Onaylandı bölümünde içeriği açıp Paylaş'a basın: metin panoya kopyalanır ve paylaşım sayfası açılır. TikTok'u seçin, açıklamaya Yapıştır deyip paylaşın. TikTok listede yoksa paylaşım sayfasında Görüntüyü Kaydet'e basın, sonra TikTok'ta + {'>'} Yükle ile kaydedilen dosyayı seçin. Videolar TikTok'ta daha çok erişim alır; Video hazırla ile Reels/TikTok senaryosu hazırlayabilirsiniz.
          </GuideText>
          <Button title="TikTok'u aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL('https://www.tiktok.com/')} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
      </Card>
    </View>
  );
}
