import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card, Icon, StepProgress, TextField } from '@/components';
import { resyncReminders } from '@/features/ready/postService';
import { getHandle, setHandle } from '@/features/social/accountsService';
import { connectPage, exchangeToken, fetchPages, getMetaAppId, setMetaAppId } from '@/features/social/metaService';
import { MetaWebView } from '@/features/social/MetaWebView';
import { META_PERMISSIONS, type MetaPage } from '@/lib/social/meta';
import {
  META_APP_CREATE,
  META_DEV_HOME,
  appBasicSettingsUrl,
  appIdFromUrl,
  appUseCasesUrl,
  extractSecret,
  isAppId,
  oauthDialogUrl,
  parseOAuthRedirect,
} from '@/lib/social/metaSetup';
import { useTheme } from '@/theme';

const EXPLORER_URL = 'https://developers.facebook.com/tools/explorer/';

type StepId = 'hazirlik' | 'giris' | 'uygulama' | 'izinler' | 'gizli' | 'baglan';
const STEPS: StepId[] = ['hazirlik', 'giris', 'uygulama', 'izinler', 'gizli', 'baglan'];

const TITLES: Record<StepId, string> = {
  hazirlik: 'Hazırlık',
  giris: 'Facebook ile giriş',
  uygulama: 'Uygulamanızı oluşturun',
  izinler: 'İzinleri ekleyin',
  gizli: 'Gizli kodu kopyalayın',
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

  useEffect(() => {
    getMetaAppId(db).then((id) => id && setAppId(id));
  }, [db]);

  const index = STEPS.indexOf(step);

  const go = (next: StepId) => {
    setError(null);
    setHelpOpen(true);
    setExplorer(false);
    handled.current = false;
    if (next === 'giris') setUrl(META_DEV_HOME);
    if (next === 'uygulama') setUrl(appId ? `https://developers.facebook.com/apps/${appId}/dashboard/` : META_APP_CREATE);
    if (next === 'izinler') setUrl(appUseCasesUrl(appId));
    if (next === 'gizli') setUrl(appBasicSettingsUrl(appId));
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
      const list = await fetchPages(long);
      if (list.length === 1) {
        setBusy(false);
        await finish(list[0]);
        return;
      }
      setPages(list);
    } catch (e) {
      setError((e as Error).message);
      handled.current = false;
    } finally {
      setBusy(false);
    }
  };

  const onUrl = (u: string): boolean | void => {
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
        3) İşletme portföyü sorulursa kendi portföyünüzü seçin ya da bağlamadan geçin.{'\n'}
        4) <B>Create app</B>'e basın. Uygulama oluşunca kimliği otomatik bulunur.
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
    baglan: explorer ? (
      <AppText variant="caption" color="textSecondary">
        Sağdaki <B>Meta App</B> listesinden uygulamanızı seçin, <B>Permissions</B>'a izinleri ekleyip <B>Generate Access Token</B>'a basın; Sayfanızı ve Instagram hesabınızı seçip onaylayın. Çıkan anahtarı kopyalayıp <B>Panodan al</B>'a dokunun. Uzun süreli hale getirme işini uygulama yapar.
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
    uygulama: isAppId(appId),
    izinler: true,
    gizli: !!secret,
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
              {step === 'izinler' ? (
                <Button title="İzin listesini kopyala" variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(META_PERMISSIONS.join(','))} style={{ alignSelf: 'flex-start' }} />
              ) : null}
              {error ? <Status text={error} /> : null}
            </View>

            {pages ? (
              <ScrollView contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.md }}>
                <AppText variant="label">Hangi Sayfa?</AppText>
                {pages.map((p) => (
                  <Button key={p.id} title={p.ig ? `${p.name} · @${p.ig.username}` : p.name} variant="secondary" disabled={busy} onPress={() => finish(p)} />
                ))}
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
                <MetaWebView url={explorer ? EXPLORER_URL : url} onUrl={onUrl} onLoadingChange={setLoading} />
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
          {step === 'baglan' && !pages ? (
            explorer ? (
              <>
                <Button title={pasted ? 'Anahtarı yeniden al' : 'Panodan al'} variant="secondary" icon="key" loading={busy} onPress={pasteToken} />
                <Button title="Facebook girişine dön" variant="ghost" size="small" onPress={() => { setExplorer(false); setError(null); handled.current = false; setUrl(oauthDialogUrl(appId) + '&r=' + Date.now()); }} />
              </>
            ) : (
              <>
                <Button title="Girişi yeniden başlat" variant="secondary" icon="refresh" disabled={busy} onPress={() => { handled.current = false; setError(null); setUrl(oauthDialogUrl(appId) + '&r=' + Date.now()); }} />
                <Button title="Olmuyor mu? Gezgin ile anahtar al" variant="ghost" size="small" onPress={() => { setExplorer(true); setError(null); }} />
              </>
            )
          ) : null}
          <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            {prev ? <Button title="Geri" variant="ghost" onPress={() => { setPages(null); go(prev); }} style={{ flex: 1 }} /> : null}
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
