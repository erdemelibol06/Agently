import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow, SegmentedControl, SwitchRow, TextField } from '@/components';
import { resyncReminders } from '@/features/ready/postService';
import { getHandle, setHandle } from './accountsService';
import { checkConnection, connectPage, disconnectMeta, exchangeToken, fetchPages, fetchPermissions, getMetaConfig, isShortLived, mirrorSecretText, saveMetaConfig, setMetaAppId, tokenInfo } from '@/features/social/metaService';
import { MIRROR_SECRET_NAME } from '@/lib/social/igMirror';
import { IG_TAG_LIMIT_OPTIONS, META_PERMISSIONS, missingPermissions, permissionText, type MetaConfig, type MetaPage } from '@/lib/social/meta';
import { useTheme } from '@/theme';

const EXPLORER_URL = 'https://developers.facebook.com/tools/explorer/';
const DEBUGGER_URL = 'https://developers.facebook.com/tools/debug/accesstoken/';
const HOME_URL = 'https://developers.facebook.com/';

/**
 * Facebook ve Instagram bağlantısı (tek Meta bağlantısı): Facebook Sayfası planlı ve kendiliğinden,
 * Instagram işletme hesabı bildirimden tek dokunuşla. Sosyal medya hesapları > Facebook / Instagram ekranlarında açılır.
 */

/** Kurulum adımı (numara + başlık + içerik). */
function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <AppText variant="caption" style={{ color: t.colors.onPrimary, fontFamily: t.fonts.semibold }}>
          {n}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: t.spacing.xs }}>
        <AppText variant="callout" style={{ fontFamily: t.fonts.semibold }}>
          {title}
        </AppText>
        {children}
      </View>
    </View>
  );
}

export function MetaConnect({ focus }: { focus: 'facebook' | 'instagram' }) {
  const ig = focus === 'instagram';
  const db = useSQLiteContext();
  const t = useTheme();
  const [cfg, setCfg] = useState<MetaConfig | null | undefined>(undefined);
  const [token, setToken] = useState('');
  const [appSecret, setAppSecret] = useState(''); // yalnızca bellekte; kaydedilmez
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pages, setPages] = useState<MetaPage[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Web'de uygulama içi tarayıcı yok: kolay kurulum yerine elle kurulum açık gelir.
  const WEB = Platform.OS === 'web';
  const [manual, setManual] = useState(WEB);
  const [mirrorMsg, setMirrorMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const router = useRouter();

  const load = useCallback(async () => {
    setCfg(await getMetaConfig(db));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const copyMirror = () => {
    Alert.alert(
      'Aktarım anahtarı',
      "Anahtar Facebook Sayfanızda ve Instagram'da paylaşım yetkisi verir. Yalnızca kendi GitHub deponuzun gizli değerine (Secrets) yapıştırın; başka yere paylaşmayın.",
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kopyala',
          onPress: async () => {
            const r = await mirrorSecretText(db);
            if (!r.ok) {
              setMirrorMsg({ text: r.message, ok: false });
              return;
            }
            await Clipboard.setStringAsync(r.text);
            setMirrorMsg({ text: `Kopyalandı. GitHub'da ${MIRROR_SECRET_NAME} gizli değerine yapıştırın (aşağıdaki adımlar).`, ok: true });
          },
        },
      ],
    );
  };

  const afterChange = async (next: MetaConfig | null) => {
    setCfg(next);
    // Bekleyen içeriklerin bildirim metni ve Facebook planı yeni ayara göre kurulur.
    await resyncReminders(db).catch(() => {});
  };

  const connect = async (page: MetaPage) => {
    setBusy(true);
    setError(null);
    try {
      const next = await connectPage(db, page);
      // Instagram kullanıcı adı boşsa bağlanan işletme hesabıyla doldurulur (elle paylaşım hatırlatması için).
      if (next.igUsername && !(await getHandle(db, 'instagram'))) await setHandle(db, 'instagram', next.igUsername);
      setPages(null);
      setToken('');
      await afterChange(next);
      Alert.alert(
        'Bağlandı',
        next.igId
          ? `Facebook: ${next.pageName}\nInstagram: @${next.igUsername ?? ''}\n\nOnaylanan içerikler Facebook'ta planlanır; Instagram'da paylaşım saatindeki bildirime dokununca yayınlanır.`
          : `Facebook: ${next.pageName}\n\nBu Sayfaya bağlı bir Instagram işletme hesabı bulunamadı; Instagram'ı Sayfanıza bağlayıp "Bağlantıyı kontrol et"e basın.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const lookup = async () => {
    setBusy(true);
    setError(null);
    try {
      // Kısa süreli anahtardan alınan Sayfa anahtarı birkaç saatte biter: gizli kod varsa uzun süreliye çevrilir.
      let tok = token;
      const info = await tokenInfo(tok).catch(() => null);
      if (info && isShortLived(info.expiresAt)) {
        if (!appSecret || !info.appId) {
          setError('Bu anahtar kısa süreli (birkaç saat içinde biter); bağlarsanız paylaşımlar bir süre sonra durur. 6. adımdaki "Extend Access Token" ile uzun süreli anahtar alın ya da aşağıya uygulamanın gizli kodunu (App secret) yazın, uygulama kendisi uzatsın.');
          return;
        }
        tok = await exchangeToken(info.appId, appSecret, tok);
        await setMetaAppId(db, info.appId).catch(() => {});
      }
      const perms = await fetchPermissions(tok).catch(() => null);
      const miss = perms ? missingPermissions(perms).required : [];
      if (miss.length) {
        setError(`Anahtarda şu izinler yok: ${miss.map(permissionText).join(', ')}. Gezginde bu izinleri de ekleyip yeni anahtar alın ya da Kolay kurulumu kullanın.`);
        return;
      }
      const list = await fetchPages(tok);
      if (list.length === 1) {
        setBusy(false);
        await connect(list[0]);
        return;
      }
      setPages(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (patch: Partial<MetaConfig>) => {
    if (!cfg) return;
    const next = { ...cfg, ...patch };
    await saveMetaConfig(db, next);
    await afterChange(next);
  };

  const check = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const r = await checkConnection(db);
      if (r.ok) {
        await afterChange(r.cfg);
        setStatus(r.cfg.igId ? 'Bağlantı çalışıyor.' : 'Facebook bağlantısı çalışıyor; Sayfaya bağlı Instagram işletme hesabı bulunamadı.');
      } else setStatus(r.message);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () => {
    Alert.alert('Bağlantı kaldırılsın mı?', "Anahtar telefondan silinir. Facebook'ta önceden planlanmış gönderiler yerinde kalır; isterseniz Meta Business Suite'ten kaldırabilirsiniz.", [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          await disconnectMeta(db);
          await afterChange(null);
        },
      },
    ]);
  };

  if (cfg === undefined) return null;


  return (
      <View style={{ gap: t.spacing.lg }}>
        {cfg ? (
          <>
            <Card padded={false}>
              <ListRow icon="share" title={cfg.pageName || 'Facebook Sayfası'} subtitle="Facebook Sayfası" />
              <ListRow
                icon="image"
                title={cfg.igId ? `@${cfg.igUsername ?? ''}` : 'Instagram bağlı değil'}
                subtitle={cfg.igId ? 'Instagram işletme hesabı' : "Instagram işletme hesabınızı bu Facebook Sayfasına bağlayın, sonra 'Bağlantıyı kontrol et'e basın."}
                last
              />
            </Card>

            <Card padded={false}>
              {ig ? null : (
                <SwitchRow
                  title="Facebook'ta kendiliğinden yayınla"
                  subtitle="Onaylanan içerik Facebook'ta paylaşım saatine planlanır. Telefon kapalı olsa da yayınlanır."
                  value={cfg.autoFacebook}
                  onValueChange={(v) => toggle({ autoFacebook: v })}
                />
              )}
              {ig ? null : (
                <SwitchRow
                  title="Facebook hikâyesinde de paylaş"
                  subtitle="Hikâye (9:16) görseli Sayfa hikâyesinde de yayınlanır. Facebook hikâyeyi planlamaya izin vermez: gönderi yayınlandıktan sonra uygulama açıldığında (en geç 6 saat içinde) paylaşılır. Videolarda yok."
                  value={cfg.fbStory}
                  onValueChange={(v) => toggle({ fbStory: v })}
                  last
                />
              )}
              {ig ? (
              <>
              <SwitchRow
                title="Instagram'da tek dokunuşla yayınla"
                subtitle="Paylaşım saatinde bildirim gelir; dokununca Instagram'da yayınlanır. Videolar elle paylaşılır."
                value={cfg.autoInstagram && !!cfg.igId}
                onValueChange={(v) => toggle({ autoInstagram: v })}
              />
              <SwitchRow
                title="Instagram hikâyesinde de paylaş"
                subtitle="Hikâye (9:16) görseli gönderiyle birlikte Instagram hikâyesinde de yayınlanır. Videolarda yok (videolar elle paylaşılır)."
                value={cfg.igStory && !!cfg.igId}
                onValueChange={(v) => toggle({ igStory: v })}
                last
              />
              </>
              ) : null}
            </Card>
            {ig && cfg.igId ? (
              <Card style={{ gap: t.spacing.sm }}>
                <AppText variant="label">Hashtag sınırı</AppText>
                <SegmentedControl
                  options={IG_TAG_LIMIT_OPTIONS.map((n) => ({ value: String(n), label: `En fazla ${n}` }))}
                  value={String(IG_TAG_LIMIT_OPTIONS.includes(cfg.igMaxTags as 5) ? cfg.igMaxTags : 5)}
                  onChange={(v) => toggle({ igMaxTags: Number(v) })}
                  accessibilityLabel="Instagram hashtag sınırı"
                />
                <AppText variant="caption" color="textSecondary">
                  Instagram gönderi başına hashtag sayısını Aralık 2025'te 30'dan 5'e indirdiğini duyurdu. Sınırı aşan içerikte paylaşmadan önce uyarılırsınız; düzenlemezseniz fazlası (sondakiler) yalnızca Instagram metninden çıkarılır. Değiştirirseniz GitHub aktarımı için anahtarı yeniden kopyalayın.
                </AppText>
              </Card>
            ) : null}
            {ig && cfg.igId ? (
              <Card style={{ gap: t.spacing.sm }}>
                <AppText variant="heading">Uygulama kapalıyken Instagram</AppText>
                <AppText variant="caption" color="textSecondary">
                  Instagram planlı paylaşımı desteklemez. GitHub'daki ücretsiz görev 10 dakikada bir Facebook Sayfanıza bakar; Agently'nin planladığı gönderi Facebook'ta yayınlanınca aynı görsel ve metinle Instagram'da da yayınlar (uygulama hiç açılmasa da). Instagram'da zaten paylaşılmışsa yeniden paylaşmaz. Videolar ve hikâyeler aktarılmaz. "Facebook'ta kendiliğinden yayınla" açık olmalıdır.
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {`Kurulum (bir kez): 1) Aşağıdaki düğmeyle anahtarı kopyalayın. 2) GitHub'da Agently deposunda Settings > Secrets and variables > Actions > New repository secret. 3) Ad: ${MIRROR_SECRET_NAME}, değer: kopyaladığınız metin, Add secret. 4) Actions sekmesinde "Instagram aktarımı" görevini bir kez "Run workflow" ile deneyin.`}
                </AppText>
                <Button title="Aktarım anahtarını kopyala" variant="secondary" icon="key" onPress={copyMirror} />
                {mirrorMsg ? (
                  <AppText variant="caption" color={mirrorMsg.ok ? 'success' : 'danger'}>
                    {mirrorMsg.text}
                  </AppText>
                ) : null}
              </Card>
            ) : null}
            <AppText variant="caption" color="textSecondary">
              Facebook ve Instagram aynı Meta bağlantısını kullanır; {ig ? 'Facebook ayarları Sosyal medya hesapları > Facebook ekranındadır.' : 'Instagram ayarları Sosyal medya hesapları > Instagram ekranındadır.'}
            </AppText>

            <View style={{ gap: t.spacing.sm }}>
              <Button title="Bağlantıyı kontrol et" variant="secondary" icon="refresh" loading={busy} onPress={check} />
              {status ? (
                <AppText variant="caption" color="textSecondary" align="center">
                  {status}
                </AppText>
              ) : null}
              <Button title="Bağlantıyı kaldır" variant="ghost" onPress={disconnect} />
            </View>

            <AppText variant="caption" color="textSecondary">
              Uygulama yalnızca hazırladığınız görseli ve metni doğrudan Meta'ya gönderir. Anahtar bu iPhone'un güvenli deposunda (Keychain) tutulur; Instagram aktarımını kurarsanız bir kopyası da GitHub deponuzun gizli değerinde durur.
              Aktarım kurulu değilse Instagram'da yayın, bildirime dokunduğunuz an ya da uygulamayı açtığınızda yapılır.
            </AppText>
          </>
        ) : pages ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="label">Hangi Sayfa?</AppText>
            {pages.map((p) => (
              <Button key={p.id} title={p.ig ? `${p.name} · @${p.ig.username}` : p.name} variant="secondary" disabled={busy} onPress={() => connect(p)} />
            ))}
            <Button title="Vazgeç" variant="ghost" onPress={() => setPages(null)} />
          </Card>
        ) : (
          <>
            <Card style={{ gap: t.spacing.md }}>
              <AppText variant="callout">
                {ig
                  ? "Instagram, Facebook Sayfanız üzerinden (Meta) bağlanır; Facebook ile tek bağlantıdır. Bağlandıktan sonra paylaşım saatinde bildirim gelir, dokununca içerik Instagram'da yayınlanır. Ücretsizdir."
                  : "Bir kez bağlarsınız: onayladığınız içerikler Facebook Sayfanızda saatinde kendiliğinden yayınlanır. Aynı bağlantı Instagram'da tek dokunuşla paylaşımı da açar. Ücretsizdir."}
              </AppText>
              <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                <Badge label="Facebook: tam otomatik" tone="success" />
                <Badge label="Instagram: tek dokunuş" tone="info" />
              </View>
            </Card>

            {WEB ? (
              <AppText variant="caption" color="textSecondary">
                Web'de bağlantı aşağıdaki adımlarla yapılır: sayfalar yeni sekmede açılır. Daha önce Meta uygulaması oluşturduysanız 5. adımdan başlayın. Uygulamanın gizli kodunu (App secret) da yazarsanız anahtar otomatik uzatılır ve bağlantının süresi dolmaz.
              </AppText>
            ) : (
            <Card style={{ gap: t.spacing.md }}>
              <AppText variant="heading">Kolay kurulum</AppText>
              <AppText variant="caption" color="textSecondary">
                Adım adım ilerleyen sihirbaz: sayfalar uygulamanın içinde açılır, siz yalnızca giriş yapıp birkaç düğmeye basarsınız. Uygulama kimliğini ve anahtarları uygulama kendisi alır, uzun süreli hale getirir ve Sayfanızı bağlar. Yaklaşık 5 dakika.
              </AppText>
              <Button title="Kolay kurulumu başlat" icon="sparkle" onPress={() => router.push('/sosyal/meta-kurulum')} />
            </Card>
            )}

            <Button title={manual ? 'Elle kurulumu gizle' : 'Elle kurulum (gelişmiş)'} variant="ghost" size="small" onPress={() => setManual((v) => !v)} />
            {manual ? (
            <Card style={{ gap: t.spacing.lg }}>
              <AppText variant="label" color="textSecondary">
                Elle kurulum
              </AppText>
              <AppText variant="caption" color="textSecondary">
                Telefondan yapıyorsanız bağlantıları Safari'de açın ve Facebook'a Safari'de giriş yapın; Facebook uygulamasının içinde açılırsa sağ üstteki menüden "Tarayıcıda aç"ı seçin. Bilgisayarda "Adresi kopyala" ile aldığınız adresi açabilirsiniz.
              </AppText>
              <Step n={1} title="Instagram'ı işletme hesabı yapıp Sayfaya bağlayın">
                <AppText variant="caption" color="textSecondary">
                  Instagram: Ayarlar {'>'} Hesap türü ve araçlar {'>'} Profesyonel hesaba geç (İşletme). Ardından Facebook Sayfanızın ayarlarından Bağlı hesaplar {'>'} Instagram ile bağlayın.
                </AppText>
              </Step>
              <Step n={2} title="Meta geliştirici hesabı açın (ücretsiz)">
                <AppText variant="caption" color="textSecondary">
                  Meta for Developers ana sayfasında sağ üstteki Log in (Giriş) ile Sayfanızı yöneten Facebook hesabıyla giriş yapın. İlk kez giriyorsanız Get Started (Başlayın) ile geliştirici kaydını tamamlayın: koşulları kabul edin, telefon numaranızı doğrulayın, rol olarak "Developer" seçin. Giriş yapmadan uygulama sayfalarını açarsanız Meta "link broken" hatası gösterir.
                </AppText>
                <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                  <Button title="Meta for Developers'ı aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(HOME_URL)} />
                  <Button title="Adresi kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(HOME_URL)} />
                </View>
              </Step>
              <Step n={3} title="Uygulama oluşturun">
                <AppText variant="caption" color="textSecondary">
                  Giriş yaptıktan sonra My Apps (Uygulamalarım) {'>'} Create App (Uygulama oluştur). Uygulama adı (ör. "Acente Paylaşım") ve e-postanızı yazıp Next. Kullanım alanlarında Content management başlığı altından "Manage everything on your Page" ve "Manage messaging & content on Instagram" seçeneklerini işaretleyin. İşletme portföyü sorulursa portföyünüzü seçin ya da "şimdilik bağlama" seçeneğiyle geçin; Create app'e basın. Uygulama geliştirme modunda kalabilir: kendi Sayfanız ve hesabınız için Meta onayı gerekmez.
                </AppText>
              </Step>
              <Step n={4} title="İzinleri uygulamaya ekleyin">
                <AppText variant="caption" color="textSecondary">
                  Uygulama panelinde Use cases (Kullanım alanları) bölümünde her iki kullanım alanında Customize'a basın ve şu izinlerin yanındaki Add'e dokunun: {META_PERMISSIONS.join(', ')}. Eklenmeyen izinler bir sonraki adımdaki listede çıkmaz.
                </AppText>
              </Step>
              <Step n={5} title="Graph API Gezgini'nde anahtar alın">
                <AppText variant="caption" color="textSecondary">
                  Gezginde sağdaki Meta App listesinden uygulamanızı, User or Page listesinden User Token'ı seçin. Permissions bölümüne yukarıdaki izinleri ekleyin ve Generate Access Token'a basın; açılan pencerede Sayfanızı ve Instagram hesabınızı seçip onaylayın. Oluşan anahtarı kopyalayın.
                </AppText>
                <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                  <Button title="Gezgini aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(EXPLORER_URL)} />
                  <Button title="İzinleri kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(META_PERMISSIONS.join(','))} />
                </View>
              </Step>
              <Step n={6} title="Anahtarı uzun süreli yapın">
                <AppText variant="caption" color="textSecondary">
                  Anahtarı Erişim Anahtarı Hata Ayıklayıcısı'na yapıştırıp Debug'a basın; en altta Extend Access Token'a basın ve çıkan yeni anahtarı kopyalayın. Bu anahtardan alınan Sayfa anahtarı süresizdir.
                </AppText>
                <Button title="Hata ayıklayıcıyı aç" variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(DEBUGGER_URL)} style={{ alignSelf: 'flex-start' }} />
              </Step>
              <Step n={7} title="Anahtarı buraya yapıştırın" />
              <TextField
                label="Uzun süreli kullanıcı anahtarı"
                value={token}
                onChangeText={(v) => {
                  setToken(v.trim());
                  setError(null);
                }}
                placeholder="EAA…"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                error={error}
              />
              <TextField
                label="Uygulama gizli kodu (isteğe bağlı)"
                hint="App secret: Meta uygulama panelinde App settings > Basic. Yazarsanız kısa süreli anahtar otomatik uzatılır; kod saklanmaz."
                value={appSecret}
                onChangeText={(v) => setAppSecret(v.trim())}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <Button title="Bağlan" icon="key" loading={busy} disabled={!token} onPress={lookup} />
            </Card>
            ) : null}
          </>
        )}
      </View>
  );
}
