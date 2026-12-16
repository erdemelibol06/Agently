import React, { useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow, SwitchRow, TextField } from '@/components';
import { daysLeft, expiryText, LINKEDIN_TOKEN_DAYS } from '@/lib/social/platforms';
import { useTheme } from '@/theme';
import { resyncReminders } from '@/features/ready/postService';
import { checkLinkedIn, connectLinkedIn, disconnectLinkedIn, getLinkedInConnection, setLinkedInAuto, type Connection } from './accountsService';
import { Checklist, GuideBullets, GuideStep, GuideText } from './GuideStep';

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

/** X: API Şubat 2026'dan beri ücretli (istek başına); paylaşım tek dokunuşla iOS paylaşım sayfasından yapılır. */
export function XGuide() {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="callout">
          X'in paylaşım API'si artık ücretsiz değil (her gönderi için ücret alınıyor). Bu yüzden X'te paylaşım, anahtar gerekmeden tek dokunuşla yapılır: paylaşım saatinde bildirim gelir, içeriği açıp "X'te paylaş"a basarsınız.
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="Ücretsiz" tone="success" />
          <Badge label="Tıklayarak paylaşım" tone="info" />
        </View>
      </Card>
      <Card style={{ gap: t.spacing.lg }}>
        <AppText variant="label" color="textSecondary">
          Hazırlık ve paylaşım
        </AppText>
        <GuideStep n={1} title="X uygulamasını kurun ve giriş yapın">
          <GuideText>iPhone'da X uygulaması acentenin hesabıyla açık olmalı; paylaşım sayfasında X böylece görünür.</GuideText>
        </GuideStep>
        <GuideStep n={2} title="Kullanıcı adınızı yukarıya yazın">
          <GuideText>Kullanıcı adınızı yazınca hazır içerik ekranında "X'te paylaş" düğmesi çıkar.</GuideText>
        </GuideStep>
        <GuideStep n={3} title="Paylaşırken">
          <GuideText>
            Bildirime dokunun ya da Havuz {'>'} Onaylandı'da içeriği açın, "X'te paylaş"a basın. Metin panoya kopyalanır ve paylaşım sayfası açılır; X'i seçin, görsel eklenmiş olarak gelir. Metin alanına dokunup Yapıştır deyin ve gönderin. X metni 280 karakterle sınırlar; uzun metinlerde kısaltmanız gerekebilir.
          </GuideText>
          <Button title="X'i aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL('https://x.com/')} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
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
        <Card padded={false}>
          <SwitchRow
            title="LinkedIn'de tek dokunuşla yayınla"
            subtitle="Paylaşım saatinde bildirim gelir; dokununca görsel ve metin LinkedIn profilinizde yayınlanır. Videolar elle paylaşılır."
            value={conn.auto !== false}
            onValueChange={async (v) => {
              setConn(await setLinkedInAuto(db, v));
              await resyncReminders(db).catch(() => {});
            }}
            last
          />
        </Card>
        <ConnectedCard
          title="LinkedIn hesabı"
          conn={conn}
          note={`${expiryText(left)} LinkedIn anahtarları ${LINKEDIN_TOKEN_DAYS} gün geçerlidir. Süre dolunca: Bağlantıyı kaldır > Token Generator'dan yeni anahtar al (4. adım) > yapıştırıp Bağlan.`}
          onCheck={() => checkLinkedIn(db)}
          onRemove={() => confirmRemove('LinkedIn', async () => (await disconnectLinkedIn(db), setConn(null), await resyncReminders(db).catch(() => {})))}
        />
        {left < 7 ? <Button title="Token Generator'ı aç" variant="secondary" icon="external" onPress={ext(LI_TOKEN)} /> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="callout">LinkedIn, ücretsiz bir LinkedIn geliştirici uygulamasından alınan anahtarla bağlanır. Bağlandıktan sonra paylaşım saatinde bildirim gelir; dokununca içerik LinkedIn'de kendiliğinden yayınlanır (Instagram'daki gibi). Anahtar 60 gün geçerlidir; süre dolmadan uygulama hatırlatır.</AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="Ücretsiz" tone="success" />
          <Badge label="Tek dokunuşla yayın" tone="info" />
          <Badge label="60 günde bir yenilenir" tone="neutral" />
        </View>
      </Card>
      <Card style={{ gap: t.spacing.lg }}>
        <AppText variant="label" color="textSecondary">
          Bir kerelik kurulum (bilgisayardan daha kolay)
        </AppText>
        <Checklist
          title="Başlamadan önce"
          items={[
            'Acentenizin bir **LinkedIn şirket sayfası** olmalı (LinkedIn uygulaması bir Sayfaya bağlanmak zorunda). Yoksa LinkedIn\'de ücretsiz açabilirsiniz.',
            'Paylaşımlar **kişisel profilinizde** yayınlanır.',
            'Yaklaşık 10 dakika. Bilgisayardan yapmak daha kolaydır.',
          ]}
        />
        <GuideStep n={1} title="Uygulama oluşturun">
          <GuideBullets
            items={[
              "LinkedIn Developers'ı açıp **Create app**'e basın.",
              'Uygulama adı (ör. "Acente Paylaşım"), acentenizin **LinkedIn Sayfası** ve bir **logo** girin.',
              'Koşulları onaylayıp **Create app**\'e basın.',
            ]}
          />
          <Button title="LinkedIn Developers'ı aç" variant="ghost" size="small" icon="external" onPress={ext(LI_APPS)} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
        <GuideStep n={2} title="İki ürünü ekleyin">
          <GuideBullets
            items={[
              'Uygulamanın **Products** sekmesine girin.',
              '**Sign In with LinkedIn using OpenID Connect** için **Request access**\'e basın.',
              '**Share on LinkedIn** için de **Request access**\'e basın. İkisi de genellikle hemen açılır.',
            ]}
          />
        </GuideStep>
        <GuideStep n={3} title="Yönlendirme adresini ekleyin">
          <GuideBullets items={['**Auth** sekmesine girin.', '**Authorized redirect URLs for your app** bölümünde kalem simgesine basıp aşağıdaki adresi ekleyin ve **Update** deyin.']} />
          <AppText variant="caption" color="primary" selectable>
            {LI_REDIRECT}
          </AppText>
          <Button title="Adresi kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(LI_REDIRECT)} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
        <GuideStep n={4} title="Anahtar oluşturun">
          <GuideBullets
            items={[
              "**OAuth Token Generator**'ı açın ve uygulamanızı seçin.",
              '**openid**, **profile** ve **w_member_social** izinlerini işaretleyin.',
              '**Request access token**\'a basıp LinkedIn hesabınızla onaylayın.',
              'Çıkan **Access token**\'ı kopyalayın (AQ ile başlar).',
            ]}
          />
          <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
            <Button title="Token Generator'ı aç" variant="ghost" size="small" icon="external" onPress={ext(LI_TOKEN)} />
            <Button title="İzinleri kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(LI_SCOPES)} />
          </View>
        </GuideStep>
        <GuideStep n={5} title="Anahtarı buraya yapıştırıp Bağlan'a basın" />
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
              await resyncReminders(db).catch(() => {});
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
        <AppText variant="caption" color="textTertiary">
          Şirket sayfasında paylaşım için LinkedIn'in ayrıca onaylaması gerekir (Community Management API başvurusu).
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
          TikTok'ta otomatik paylaşım, TikTok'un denetiminden geçmiş bir geliştirici uygulaması ve sunucu üzerinden giriş ister; denetimden geçmemiş uygulamalar yalnızca "Yalnızca ben" görünürlüğünde paylaşabilir. Bu onay süreci uzun olduğu için TikTok'ta paylaşım tıklayarak, TikTok uygulamasıyla yapılır.
        </AppText>
        <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <Badge label="Tıklayarak paylaşım" tone="info" />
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
          <GuideText>Kullanıcı adınızı yazınca hazır içerik ekranında "TikTok'ta paylaş" düğmesi çıkar.</GuideText>
        </GuideStep>
        <GuideStep n={3} title="Paylaşırken">
          <GuideText>
            Bildirime dokunun ya da Havuz {'>'} Onaylandı'da içeriği açın, "TikTok'ta paylaş"a basın: metin panoya kopyalanır ve paylaşım sayfası açılır. TikTok'u seçin, açıklamaya Yapıştır deyip paylaşın. TikTok listede yoksa paylaşım sayfasında Görüntüyü Kaydet'e basın, sonra TikTok'ta + {'>'} Yükle ile kaydedilen dosyayı seçin. Videolar TikTok'ta daha çok erişim alır; Video hazırla ile Reels/TikTok senaryosu hazırlayabilirsiniz.
          </GuideText>
          <Button title="TikTok'u aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL('https://www.tiktok.com/')} style={{ alignSelf: 'flex-start' }} />
        </GuideStep>
      </Card>
    </View>
  );
}
