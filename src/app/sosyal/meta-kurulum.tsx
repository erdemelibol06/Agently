import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card, Icon, StepProgress, TextField } from '@/components';
import { resyncReminders } from '@/features/ready/postService';
import { getHandle, setHandle } from '@/features/social/accountsService';
import { connectPage, exchangeToken, fetchPages, fetchPermissions, getMetaAppId, setMetaAppId } from '@/features/social/metaService';
import { MetaWebView } from '@/features/social/MetaWebView';
import { META_PERMISSIONS, missingPermissions, permissionText, type MetaPage, type MissingPermissions } from '@/lib/social/meta';
import {
  META_APP_CREATE,
  META_DEV_HOME,
  appBasicSettingsUrl,
  appLoginSettingsUrl,
  isDomainErrorText,
  isVerifySessionText,
  isFacebookBrokenText,
  isMobileUnsupportedText,
  isAppCreationUrl,
  OAUTH_REDIRECT,
  appIdFromUrl,
  appUseCasesUrl,
  extractSecret,
  isAppId,
  oauthDialogUrl,
  parseOAuthRedirect,
} from '@/lib/social/metaSetup';
import { useTheme } from '@/theme';

const EXPLORER_URL = 'https://developers.facebook.com/tools/explorer/';

type StepId = 'hazirlik' | 'giris' | 'uygulama' | 'izinler' | 'gizli' | 'ayar' | 'baglan';
const STEPS: StepId[] = ['hazirlik', 'giris', 'uygulama', 'izinler', 'gizli', 'ayar', 'baglan'];

const TITLES: Record<StepId, string> = {
  hazirlik: 'Hazırlık',
  giris: 'Facebook ile giriş',
  uygulama: 'Uygulamanızı oluşturun',
  izinler: 'İzinleri ekleyin',
  gizli: 'Gizli kodu kopyalayın',
  ayar: 'Giriş ayarı',
  baglan: 'Bağlanın',
};

/**
 * Kolay Meta kurulumu: her adım ayrı ekranda, sayfalar uygulama içi tarayıcıda açılır.
 * Uygulama kimliğini adresten kendisi bulur; Facebook girişinden dönen anahtarı yakalar, gizli kodla
 * uzun süreli anahtara çevirir, Sayfayı bulur ve bağlar. Acentenin yaptığı: giriş, uygulama oluşturma, izin ekleme, gizli kodu kopyalama.
 */
export default function MetaSetupWizard() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<StepId>('hazirlik');
  const [appId, setAppId] = useState('');
  const [manualId, setManualId] = useState(false);
  const [secret, setSecret] = useState(''); // yalnızca bellekte; kaydedilmez
  const [url, setUrl] = useState(META_DEV_HOME);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pages, setPages] = useState<MetaPage[] | null>(null);
  const [explorer, setExplorer] = useState(false);
  const [pasted, setPasted] = useState('');
  const [helpOpen, setHelpOpen] = useState(true);
  const handled = useRef(false);
  const [missing, setMissing] = useState<MissingPermissions | null>(null);
  const longToken = useRef<string | null>(null);

  useEffect(() => {
    getMetaAppId(db).then((id) => id && setAppId(id));
  }, [db]);

  const index = STEPS.indexOf(step);

  const go = (next: StepId) => {
    setError(null);
    setHelpOpen(true);
    setExplorer(false);
    handled.current = false;
    setVerifySession(false);
    setCreating(false);
    setBroken(false);
    setMobileOnly(false);
    if (next === 'giris') setUrl(META_DEV_HOME);
    if (next === 'uygulama') setUrl(appId ? `https://developers.facebook.com/apps/${appId}/dashboard/` : META_APP_CREATE);
    if (next === 'izinler') setUrl(appUseCasesUrl(appId));
    if (next === 'gizli') setUrl(appBasicSettingsUrl(appId));
    if (next === 'ayar') setUrl(appLoginSettingsUrl(appId));
    if (next === 'baglan') setUrl(oauthDialogUrl(appId));
    setStep(next);
  };

  const rememberAppId = (id: string) => {
    if (id === appId) return;
    setAppId(id);
    setMetaAppId(db, id).catch(() => {});
  };

  const finish = async (page: MetaPage) => {
    setBusy(true);
    setError(null);
    try {
      const cfg = await connectPage(db, page);
      if (cfg.igUsername && !(await getHandle(db, 'instagram'))) await setHandle(db, 'instagram', cfg.igUsername);
      await resyncReminders(db).catch(() => {});
      setSecret('');
      Alert.alert(
        'Bağlandı',
        cfg.igId
          ? `Facebook: ${cfg.pageName}\nInstagram: @${cfg.igUsername ?? ''}`
          : `Facebook: ${cfg.pageName}\n\nBu Sayfaya bağlı Instagram işletme hesabı bulunamadı. Instagram'ı Sayfanıza bağladıktan sonra "Bağlantıyı kontrol et"e basın.`,
      );
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** Kısa süreli anahtar → uzun süreli → Sayfalar → (tek Sayfa ise) bağla. */
  const complete = async (shortToken: string) => {
    setBusy(true);
    setError(null);
    try {
      const long = await exchangeToken(appId, secret, shortToken);
      longToken.current = long;
      // Anahtar hangi izinleri gerçekten aldı? Eksik varsa Sayfa seçiminden önce ne yapılacağı gösterilir.
      const perms = await fetchPermissions(long).catch(() => null);
      const m = perms ? missingPermissions(perms) : null;
      if (m && (m.required.length || m.instagram.length)) {
        setPages(null);
        setMissing(m);
        return;
      }
      await proceed(long);
    } catch (e) {
      setError((e as Error).message);
      handled.current = false;
    } finally {
      setBusy(false);
    }
  };

  /** Uzun süreli anahtarla Sayfaları bulur; tek Sayfa varsa doğrudan bağlar. */
  const proceed = async (long: string) => {
    setMissing(null);
    const list = await fetchPages(long);
    if (list.length === 1) {
      await finish(list[0]);
      return;
    }
    setPages(list);
  };

  const [domainError, setDomainError] = useState(false);
  /** Facebook'un "alan adı uygulamada yok" sayfası: Giriş ayarı yapılmamış. */
  const [verifySession, setVerifySession] = useState(false);
  const [broken, setBroken] = useState(false);
  const [mobileOnly, setMobileOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const onPageText = (text: string) => {
    if (step === 'baglan' && !explorer && isDomainErrorText(text)) setDomainError(true);
    if (step === 'baglan' && !explorer && isFacebookBrokenText(text)) setBroken(true);
    if (step === 'baglan' && explorer) setMobileOnly(isMobileUnsupportedText(text));
    setVerifySession(isVerifySessionText(text));
  };

  /** Facebook izin penceresini baştan (kapatılan izinleri yeniden sorarak) açar. */
  const restartLogin = () => {
    setMissing(null);
    setPages(null);
    setError(null);
    setDomainError(false);
    setBroken(false);
    setExplorer(false);
    handled.current = false;
    setUrl(oauthDialogUrl(appId, META_PERMISSIONS, true) + '&r=' + Date.now());
  };

  const onUrl = (u: string): boolean | void => {
    if (/^https:\/\/developers\.facebook\.com\//.test(u)) setCreating(isAppCreationUrl(u));
    if (step === 'uygulama' || step === 'izinler' || step === 'gizli') {
      const id = appIdFromUrl(u);
      if (id) rememberAppId(id);
    }
    if (step === 'baglan' && !explorer) {
      const r = parseOAuthRedirect(u);
      if (!r) return;
      if (!handled.current) {
        handled.current = true;
        if ('token' in r) complete(r.token);
        else setError(`Facebook girişi tamamlanmadı: ${r.error}`);
      }
      return true;
    }
  };

  const pasteSecret = async () => {
    const raw = await Clipboard.getStringAsync().catch(() => '');
    const s = extractSecret(raw);
    if (s) {
      setSecret(s);
      setError(null);
    } else setError('Panoda gizli kod bulunamadı. App secret yanındaki Show\'a basıp kodu kopyalayın, sonra yeniden deneyin.');
  };

  const pasteToken = async () => {
    const raw = (await Clipboard.getStringAsync().catch(() => '')).trim();
    if (!raw.startsWith('EAA')) {
      setError('Panoda anahtar bulunamadı. Gezginde Generate Access Token sonrası çıkan anahtarı kopyalayın.');
      return;
    }
    setPasted(raw);
    complete(raw);
  };

  /* ---------- Adım içerikleri ---------- */

  const help: Record<StepId, React.ReactNode> = {
    hazirlik: null,
    giris: (
      <AppText variant="caption" color="textSecondary">
        Aşağıdaki sayfada sağ üstteki <B>Log in</B> ile Facebook Sayfanızı yöneten hesapla giriş yapın. İlk kez giriyorsanız <B>Get Started</B>'a basıp koşulları kabul edin, telefonunuzu doğrulayın ve rol olarak <B>Developer</B> seçin. Giriş tamamlanınca Devam'a basın.
      </AppText>
    ),
    uygulama: (
      <AppText variant="caption" color="textSecondary">
        1) Uygulama adı yazın (ör. "Acente Paylaşım") ve e-postanızı onaylayıp <B>Next</B>.{'\n'}
        2) Kullanım alanlarında <B>Manage everything on your Page</B> ve <B>Manage messaging & content on Instagram</B> seçin, Next.{'\n'}
        3) <B>Business</B> adımında işletme portföyü <B>bağlamadan geçin</B> (portföy bağlamamayı seçen seçeneği işaretleyin). Portföy seçerseniz Meta oturum doğrulaması isteyebilir.{'\n'}
        4) Son sayfada <B>Create app</B>'e basın. Uygulama oluşunca kimliği otomatik bulunur ve Devam açılır.
      </AppText>
    ),
    izinler: (
      <AppText variant="caption" color="textSecondary">
        Her iki kullanım alanında <B>Customize</B>'a basın ve aşağıdaki izinlerin yanındaki <B>Add</B>'e dokunun. Uygulama geliştirme modunda kalabilir; kendi Sayfanız için Meta onayı gerekmez.{'\n'}
        {META_PERMISSIONS.join(', ')}
      </AppText>
    ),
    gizli: (
      <AppText variant="caption" color="textSecondary">
        Sayfada <B>App secret</B> satırındaki <B>Show</B>'a basın, Facebook şifrenizi isterse girin, çıkan kodu basılı tutup kopyalayın. Sonra aşağıdaki <B>Panodan al</B>'a dokunun. Kod yalnızca bağlantı anında kullanılır, telefonda saklanmaz.
      </AppText>
    ),
    ayar: (
      <AppText variant="caption" color="textSecondary">
        Facebook girişinin uygulamaya dönebilmesi için bir kez yapılır. Aşağıda <B>Facebook Login for Business {'>'} Settings</B> sayfası açılır (açılmazsa soldaki menüden bulun; menüde yoksa Dashboard'da <B>Add product</B> ile Facebook Login for Business'ı ekleyin).{'\n'}
        1) <B>Client OAuth login</B>: Yes{'\n'}
        2) <B>Web OAuth login</B>: Yes{'\n'}
        3) <B>Embedded browser OAuth login</B>: Yes{'\n'}
        4) <B>Valid OAuth Redirect URIs</B> kutusuna "Adresi kopyala" ile aldığınız adresi yapıştırın{'\n'}
        5) En alttaki <B>Save changes</B>'e basın, sonra Devam.
      </AppText>
    ),
    baglan: explorer ? (
      <AppText variant="caption" color="textSecondary">
        1) <B>Meta App</B> listesinden uygulamanızı, <B>User or Page</B> listesinden <B>User Token</B>'ı seçin.{'\n'}
        2) <B>Permissions</B> kutusuna şu {META_PERMISSIONS.length} izni tek tek yazıp ekleyin (hiçbirini atlamayın):{'\n'}
        {META_PERMISSIONS.map((p, i) => `   ${i + 1}. ${p}`).join('\n')}{'\n'}
        3) <B>Generate Access Token</B>'a basın; açılan pencerede Sayfanızı ve Instagram hesabınızı seçip tüm izinleri açık bırakarak onaylayın.{'\n'}
        4) Çıkan anahtarı kopyalayıp <B>Panodan al</B>'a dokunun. Gerisini uygulama yapar.
      </AppText>
    ) : (
      <AppText variant="caption" color="textSecondary">
        Facebook izin penceresinde <B>Devam</B>'a basın; Sayfanızı ve Instagram hesabınızı seçip tüm izinleri onaylayın. Gerisini uygulama otomatik yapar.
      </AppText>
    ),
  };

  const canNext: Record<StepId, boolean> = {
    hazirlik: true,
    giris: true,
    uygulama: isAppId(appId) && !creating,
    izinler: true,
    gizli: !!secret,
    ayar: true,
    baglan: false,
  };

  const next = STEPS[index + 1];
  const prev = STEPS[index - 1];

  return (
    <>
      <Stack.Screen options={{ title: 'Kolay kurulum' }} />
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.md, gap: t.spacing.sm }}>
          <StepProgress total={STEPS.length} current={index} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="heading">{TITLES[step]}</AppText>
            <AppText variant="caption" color="textSecondary">
              Adım {index + 1}/{STEPS.length}
            </AppText>
          </View>
        </View>

        {step === 'hazirlik' ? (
          <ScrollView contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.lg }}>
            <AppText variant="callout">
              Facebook ve Instagram'ı birkaç dakikada bağlayacağız. Sayfalar bu ekranın içinde açılır; siz yalnızca giriş yapıp birkaç düğmeye basacaksınız, kodları uygulama kendisi alır.
            </AppText>
            <Card style={{ gap: t.spacing.md }}>
              <AppText variant="label" color="textSecondary">
                Başlamadan önce
              </AppText>
              <Check text="Bir Facebook Sayfanız var ve siz yöneticisisiniz." />
              <Check text="Instagram hesabınız profesyonel (İşletme) hesap: Instagram > Ayarlar > Hesap türü ve araçlar > Profesyonel hesaba geç." />
              <Check text="Instagram, Facebook Sayfanıza bağlı: Facebook Sayfası > Ayarlar > Bağlı hesaplar > Instagram." />
            </Card>
            <AppText variant="caption" color="textSecondary">
              Kurulum tamamen ücretsizdir. Uygulama yalnızca hazırladığınız görsel ve metni Meta'ya gönderir; anahtar bu iPhone'un güvenli deposunda tutulur.
            </AppText>
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ paddingHorizontal: t.spacing.lg, paddingTop: t.spacing.sm, gap: t.spacing.sm }}>
              <Pressable onPress={() => setHelpOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={helpOpen ? 'Açıklamayı gizle' : 'Açıklamayı göster'}>
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.primary, borderWidth: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                    <Icon name="info" size={16} color={t.colors.primary} />
                    <AppText variant="label" style={{ flex: 1 }}>
                      Ne yapmalıyım?
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      {helpOpen ? 'Gizle' : 'Göster'}
                    </AppText>
                  </View>
                  {helpOpen ? help[step] : null}
                </Card>
              </Pressable>
              {step === 'uygulama' && isAppId(appId) ? (
                <Status ok text={`Uygulama bulundu: ${appId}`} />
              ) : null}
              {step === 'uygulama' && appId && !creating ? (
                <Button title="Yeni uygulama oluştur" variant="ghost" size="small" onPress={() => setUrl(META_APP_CREATE)} style={{ alignSelf: 'flex-start' }} />
              ) : null}
              {step === 'ayar' ? (
                <Button title="Adresi kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(OAUTH_REDIRECT)} style={{ alignSelf: 'flex-start' }} />
              ) : null}
              {step === 'izinler' || (step === 'baglan' && explorer && !missing) ? (
                <Button title="İzin listesini kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(META_PERMISSIONS.join(','))} style={{ alignSelf: 'flex-start' }} />
              ) : null}
              {error ? <Status text={error} /> : null}
              {step === 'baglan' && broken && !explorer ? (
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.danger, borderWidth: 1 }}>
                  <AppText variant="label">Facebook giriş penceresini açamadı</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Yeni Meta uygulamalarında bu pencere bazen açılmıyor. Kurulumunuz hazır; anahtarı Graph API Gezgini'nden alarak bağlantıyı şimdi tamamlayabilirsiniz (gizli kod hâlâ hafızada).
                  </AppText>
                  <Button title="Gezgin ile devam et" size="small" onPress={() => { setBroken(false); setExplorer(true); setError(null); }} />
                </Card>
              ) : null}
              {step === 'baglan' && explorer && mobileOnly && !missing ? (
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.danger, borderWidth: 1 }}>
                  <AppText variant="label">Bu adımı bilgisayarda yapın</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Meta, anahtar üretmeyi telefonda desteklemiyor. Bu ekranı kapatmadan:{'\n'}
                    1) Bilgisayarda <B>developers.facebook.com/tools/explorer</B> adresini açıp aynı Facebook hesabıyla girin.{'\n'}
                    2) Sağda <B>Meta App</B>'te uygulamanızı, <B>User Token</B>'ı seçin; "İzin listesini kopyala" ile aldığınız izinleri <B>Add a permission</B>'dan ekleyin.{'\n'}
                    3) <B>Generate Access Token</B>'a basıp Sayfanızı ve Instagram hesabınızı onaylayın.{'\n'}
                    4) Çıkan (EAA ile başlayan) anahtarı telefona aktarın: Mac'te aynı Apple hesabıyla kopyalamanız yeterli (Evrensel Pano), değilse kendinize Notlar ya da AirDrop ile gönderin.{'\n'}
                    5) Telefonda kopyalayıp aşağıdaki <B>Panodan al</B>'a basın.{'\n'}
                    Anahtar bir şifre gibidir; kimseyle paylaşmayın, aktardıktan sonra mesajı silin.
                  </AppText>
                </Card>
              ) : null}
              {verifySession ? (
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.danger, borderWidth: 1 }}>
                  <AppText variant="label">İşletme portföyü olmadan devam edin</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Meta, işletme portföyünü bağlamak için ayrıca oturum doğrulaması istiyor. Buna gerek yok:{'\n'}
                    1) Penceredeki <B>Close</B>'a basın.{'\n'}
                    2) Alttaki <B>Previous</B> ile <B>Business</B> adımına dönün.{'\n'}
                    3) Portföy bağlamamayı seçen seçeneği işaretleyin (işletmenizi seçmeyin), <B>Next</B>.{'\n'}
                    4) Son sayfada <B>Create app</B>'e basın.{'\n'}
                    Portföyü daha sonra Meta Business Suite'ten bağlayabilirsiniz; paylaşım için gerekmez.
                  </AppText>
                </Card>
              ) : null}
              {creating && step !== 'uygulama' && step !== 'giris' ? (
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.danger, borderWidth: 1 }}>
                  <AppText variant="label">Uygulama henüz oluşturulmadı</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Aşağıdaki sayfa hâlâ uygulama oluşturma ekranı. Önce oluşturmayı bitirin.
                  </AppText>
                  <Button title="Uygulama adımına dön" size="small" onPress={() => go('uygulama')} />
                </Card>
              ) : null}
              {step === 'uygulama' && creating ? (
                <AppText variant="caption" color="textSecondary">
                  Uygulama oluşturma sürüyor; <B>Create app</B>'e bastıktan sonra Devam açılır.
                </AppText>
              ) : null}
              {step === 'baglan' && domainError && !explorer ? (
                <Card style={{ gap: t.spacing.sm, borderColor: t.colors.danger, borderWidth: 1 }}>
                  <AppText variant="label">Giriş ayarı eksik</AppText>
                  <AppText variant="caption" color="textSecondary">
                    Facebook, girişten sonra uygulamaya dönecek adresi tanımıyor. Uygulamanızın Facebook Login ayarlarına bu adresi bir kez eklemek gerekiyor (yaklaşık 1 dakika).
                  </AppText>
                  <Button title="Giriş ayarını yap" size="small" onPress={() => { setDomainError(false); go('ayar'); }} />
                </Card>
              ) : null}
            </View>

            {missing ? (
              <ScrollView contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.md }}>
                <AppText variant="heading">{missing.required.length ? 'Bazı izinler verilmemiş' : 'Instagram izinleri verilmemiş'}</AppText>
                <AppText variant="callout" color="textSecondary">
                  {missing.required.length
                    ? "Bu izinler olmadan Facebook Sayfanızda paylaşım yapılamaz. Anahtarı alırken eksik kalmışlar:"
                    : "Facebook bağlantısı için gerekenler tamam; yalnızca Instagram'da paylaşım için şu izinler eksik:"}
                </AppText>
                <Card style={{ gap: t.spacing.sm }}>
                  {[...missing.required, ...missing.instagram].map((p) => (
                    <View key={p} style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'flex-start' }}>
                      <Icon name="close" size={16} color={missing.required.includes(p) ? t.colors.danger : t.colors.textSecondary} />
                      <AppText variant="callout" style={{ flex: 1 }}>
                        {permissionText(p)}
                        {missing.declined.includes(p) ? ' · izin penceresinde kapatılmış' : ''}
                      </AppText>
                    </View>
                  ))}
                </Card>
                <AppText variant="label">Nasıl düzeltilir?</AppText>
                <AppText variant="caption" color="textSecondary">
                  1) "İzinleri yeniden ver"e basın. Facebook penceresi yeniden açılır; <B>Ayarları düzenle</B> çıkarsa tüm izinlerin ve Sayfanızın açık olduğundan emin olup onaylayın.{'\n'}
                  2) İzin pencerede hiç sorulmuyorsa uygulamanıza eklenmemiştir: "İzinler adımına dön"e basın, Use cases {'>'} Customize bölümünde eksik iznin yanındaki <B>Add</B>'e dokunun, sonra buraya dönün.
                </AppText>
                <Button title="İzinleri yeniden ver" icon="refresh" onPress={restartLogin} />
                <Button title="İzinler adımına dön" variant="secondary" onPress={() => { setMissing(null); go('izinler'); }} />
                {explorer ? (
                  <Button title="Gezginde eksik izinleri ekleyip yeniden dene" variant="ghost" onPress={() => { setMissing(null); setError(null); setPasted(''); }} />
                ) : null}
                {!missing.required.length && longToken.current ? (
                  <Button
                    title="Şimdilik Instagram olmadan devam et"
                    variant="ghost"
                    onPress={async () => {
                      setBusy(true);
                      try {
                        await proceed(longToken.current!);
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                ) : null}
              </ScrollView>
            ) : pages ? (
              <ScrollView contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.md }}>
                <AppText variant="label">Hangi Sayfa?</AppText>
                {pages.map((p) => (
                  <Button key={p.id} title={p.ig ? `${p.name} · @${p.ig.username}` : p.name} variant="secondary" disabled={busy} onPress={() => finish(p)} />
                ))}
                {error ? <Button title="İzinleri yeniden ver" icon="refresh" onPress={restartLogin} /> : null}
              </ScrollView>
            ) : busy ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: t.spacing.md }}>
                <ActivityIndicator color={t.colors.primary} />
                <AppText variant="callout" color="textSecondary">
                  Bağlanıyor…
                </AppText>
              </View>
            ) : (
              <View style={{ flex: 1, marginTop: t.spacing.sm, borderTopWidth: 1, borderColor: t.colors.border }}>
                <MetaWebView url={explorer ? EXPLORER_URL : url} onUrl={onUrl} onLoadingChange={setLoading} onPageText={onPageText} />
                {loading ? (
                  <View style={{ position: 'absolute', top: 8, right: 8 }}>
                    <ActivityIndicator color={t.colors.primary} />
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}

        <View
          style={{
            paddingHorizontal: t.spacing.lg,
            paddingTop: t.spacing.md,
            paddingBottom: insets.bottom + t.spacing.md,
            gap: t.spacing.sm,
            borderTopWidth: step === 'hazirlik' ? 0 : 1,
            borderColor: t.colors.border,
            backgroundColor: t.colors.background,
          }}
        >
          {step === 'uygulama' && !isAppId(appId) ? (
            manualId ? (
              <TextField label="Uygulama kimliği (App ID)" value={appId} onChangeText={(v) => setAppId(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="1234567890123456" />
            ) : (
              <Button title="Uygulamam zaten var, kimliği yazacağım" variant="ghost" size="small" onPress={() => setManualId(true)} />
            )
          ) : null}
          {step === 'gizli' ? (
            <Button title={secret ? 'Gizli kod alındı ✓  (yeniden al)' : 'Panodan al'} variant="secondary" icon="key" onPress={pasteSecret} />
          ) : null}
          {step === 'baglan' && !pages && !missing ? (
            explorer ? (
              <>
                <Button title={pasted ? 'Anahtarı yeniden al' : 'Panodan al'} variant="secondary" icon="key" loading={busy} onPress={pasteToken} />
                <Button title="Facebook girişine dön" variant="ghost" size="small" onPress={restartLogin} />
              </>
            ) : (
              <>
                <Button title="Girişi yeniden başlat" variant="secondary" icon="refresh" disabled={busy} onPress={restartLogin} />
                <Button title="Olmuyor mu? Gezgin ile anahtar al" variant="ghost" size="small" onPress={() => { setExplorer(true); setError(null); }} />
              </>
            )
          ) : null}
          <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            {prev ? <Button title="Geri" variant="ghost" onPress={() => { setPages(null); setMissing(null); go(prev); }} style={{ flex: 1 }} /> : null}
            {next ? (
              <Button
                title={step === 'hazirlik' ? 'Başla' : 'Devam'}
                disabled={!canNext[step]}
                onPress={() => {
                  if (step === 'uygulama') rememberAppId(appId);
                  go(next);
                }}
                style={{ flex: 2 }}
              />
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

function B({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <AppText variant="caption" style={{ fontFamily: t.fonts.semibold }}>{children}</AppText>;
}

function Check({ text }: { text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
      <Icon name="check" size={18} color={t.colors.success} />
      <AppText variant="callout" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

function Status({ text, ok }: { text: string; ok?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'flex-start' }}>
      <Icon name={ok ? 'check' : 'info'} size={16} color={ok ? t.colors.success : t.colors.danger} />
      <AppText variant="caption" style={{ flex: 1, color: ok ? t.colors.success : t.colors.danger }}>
        {text}
      </AppText>
    </View>
  );
}
