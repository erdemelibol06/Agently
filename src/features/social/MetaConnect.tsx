import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow, SegmentedControl, SwitchRow, TextField } from '@/components';
import { resyncReminders } from '@/features/ready/postService';
import { getHandle, setHandle } from './accountsService';
import { checkConnection, connectPage, disconnectMeta, exchangeToken, fetchPages, fetchPermissions, getMetaAppId, getMetaConfig, isShortLived, mirrorSecretText, saveMetaConfig, setMetaAppId, tokenInfo } from '@/features/social/metaService';
import { MIRROR_SECRET_NAME } from '@/lib/social/igMirror';
import { IG_TAG_LIMIT_OPTIONS, META_PERMISSIONS, missingPermissions, permissionText, type MetaConfig, type MetaPage } from '@/lib/social/meta';
import { useTheme } from '@/theme';
import { automationStatus, serverMirrorsInstagram } from '@/features/sync/automationService';
import { Checklist, GuideBullets, GuideStep as Step, GuideText } from './GuideStep';

const EXPLORER_URL = 'https://developers.facebook.com/tools/explorer/';
const DEBUGGER_URL = 'https://developers.facebook.com/tools/debug/accesstoken/';
const HOME_URL = 'https://developers.facebook.com/';
const APPS_URL = 'https://developers.facebook.com/apps/';

/**
 * Facebook ve Instagram bağlantısı (tek Meta bağlantısı): Facebook Sayfası planlı ve kendiliğinden,
 * Instagram işletme hesabı bildirimden tek dokunuşla. Sosyal medya hesapları > Facebook / Instagram ekranlarında açılır.
 */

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
  // 'renew': daha önce kurulmuş (Meta uygulaması hazır), yalnızca yeni anahtar alınır.
  const [mode, setMode] = useState<'new' | 'renew'>('new');
  const [renewing, setRenewing] = useState(false);
  const [server, setServer] = useState<{ on: boolean; ok: boolean | null; msg: string } | null>(null);
  const [showGithub, setShowGithub] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    setCfg(await getMetaConfig(db));
    if (await getMetaAppId(db).catch(() => null)) setMode('renew');
    const on = await serverMirrorsInstagram(db).catch(() => false);
    const st = on ? await automationStatus(db).catch(() => null) : null;
    setServer({ on: on || !!st?.enabled, ok: st?.last?.ok ?? null, msg: st?.last?.message ?? '' });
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
      setAppSecret('');
      setRenewing(false);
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
          setError('Bu anahtar kısa süreli: birkaç saat sonra biter ve paylaşımlar durur. Aşağıdaki "Uygulama gizli kodu" kutusunu doldurun, uygulama anahtarı kendisi uzatsın.');
          return;
        }
        tok = await exchangeToken(info.appId, appSecret, tok);
        await setMetaAppId(db, info.appId).catch(() => {});
      }
      const perms = await fetchPermissions(tok).catch(() => null);
      const miss = perms ? missingPermissions(perms).required : [];
      if (miss.length) {
        setError(`Anahtarda şu izinler yok: ${miss.map(permissionText).join(', ')}. Gezginde bu izinleri de ekleyip yeni anahtar alın.`);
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

  /** Bağlantıyı açma + adresi kopyalama düğmeleri (telefonda Safari'de, web'de yeni sekmede açılır). */
  const links = (items: { title: string; url?: string; copy?: string }[]) => (
    <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
      {items.map((it) =>
        it.url ? (
          <Button key={it.title} title={it.title} variant="ghost" size="small" icon="external" onPress={() => Linking.openURL(it.url!)} />
        ) : (
          <Button key={it.title} title={it.title} variant="ghost" size="small" onPress={() => Clipboard.setStringAsync(it.copy ?? '')} />
        ),
      )}
    </View>
  );

  // Meta uygulaması hazırsa: yeni anahtar + gizli kod (3 adım). İlk kurulumda 5. adımdan itibaren aynısı.
  const tokenSteps = (from: number) => (
    <>
      <Step n={from} title="Graph API Gezgini'nde anahtar alın">
        <GuideBullets
          items={[
            'Gezgini açın (Facebook\'a giriş yapmış olmalısınız).',
            'Sağ tarafta **Meta App** listesinden kendi uygulamanızı seçin. **User or Page** listesinde **User Token** seçili kalsın.',
            '**Permissions** bölümüne aşağıdaki izinleri tek tek ekleyin (**Add a Permission**).',
            '**Generate Access Token**\'a basın. Açılan pencerede Sayfanızı ve Instagram hesabınızı seçip onaylayın.',
            'Üstteki **Access Token** kutusunda **EAA** ile başlayan uzun metni kopyalayın.',
          ]}
        />
        <AppText variant="caption" color="textTertiary" selectable>
          {`İzinler: ${META_PERMISSIONS.join(', ')}`}
        </AppText>
        {links([
          { title: 'Gezgini aç', url: EXPLORER_URL },
          { title: 'İzinleri kopyala', copy: META_PERMISSIONS.join(',') },
        ])}
      </Step>
      <Step n={from + 1} title="Uygulamanın gizli kodunu alın">
        <GuideBullets
          items={[
            '**Uygulamalarım** sayfasında uygulamanızı açın.',
            'Sol menüden **App settings > Basic**\'e girin.',
            '**App secret** yanındaki **Show**\'a basın (Facebook şifrenizi sorabilir) ve kodu kopyalayın.',
            'Bu kod anahtarı **süresiz** yapar; böylece bağlantı bir daha kendiliğinden kopmaz. Agently kodu saklamaz.',
          ]}
        />
        {links([{ title: 'Uygulamalarımı aç', url: APPS_URL }])}
      </Step>
      <Step n={from + 2} title="İkisini aşağıya yapıştırıp Bağlan'a basın">
        <GuideText>Birden fazla Sayfanız varsa hangisinin bağlanacağı sorulur.</GuideText>
      </Step>
    </>
  );
  const renewSteps = (
    <>
      <AppText variant="caption" color="textSecondary">
        Meta uygulamanız zaten var; yalnızca yeni bir anahtar alacaksınız. Yaklaşık 3 dakika.
      </AppText>
      {tokenSteps(1)}
    </>
  );
  const newSteps = (
    <>
      <Step n={1} title="Instagram'ı işletme hesabı yapıp Sayfaya bağlayın">
        <GuideBullets
          items={[
            'Instagram uygulamasında: **Profil > ☰ > Hesap türü ve araçlar > Profesyonel hesaba geç** ve **İşletme**\'yi seçin.',
            'Facebook\'ta Sayfanıza geçin: **Ayarlar > Bağlı hesaplar > Instagram > Bağla**.',
            'Zaten bağlıysa bu adımı geçin.',
          ]}
        />
      </Step>
      <Step n={2} title="Meta geliştirici hesabı açın (ücretsiz)">
        <GuideBullets
          items={[
            'Meta for Developers\'ı açıp sağ üstte **Log in** ile Sayfanızı yöneten Facebook hesabıyla girin.',
            'İlk kez giriyorsanız **Get Started**\'a basın: koşulları kabul edin, telefonunuzu doğrulayın, rol olarak **Developer** seçin.',
            'Giriş yapmadan uygulama sayfalarını açarsanız Meta "link broken" der; önce giriş yapın.',
          ]}
        />
        {links([{ title: "Meta for Developers'ı aç", url: HOME_URL }])}
      </Step>
      <Step n={3} title="Uygulama oluşturun">
        <GuideBullets
          items={[
            '**My Apps > Create App**\'e basın.',
            'Uygulama adı (ör. "Acente Paylaşım") ve e-postanızı yazıp **Next**.',
            'Kullanım alanlarında **Manage everything on your Page** ve **Manage messaging & content on Instagram**\'ı işaretleyip **Next**.',
            'İşletme portföyü sorulursa portföyünüzü seçin ya da bağlamadan geçin, sonra **Create app**.',
            'Uygulama "Development" modunda kalabilir: kendi Sayfanız için Meta onayı gerekmez.',
          ]}
        />
      </Step>
      <Step n={4} title="İzinleri uygulamaya ekleyin">
        <GuideBullets
          items={[
            'Uygulama panelinde **Use cases**\'e girin.',
            'İki kullanım alanında da **Customize**\'a basın ve aşağıdaki izinlerin yanındaki **Add**\'e dokunun.',
            'Burada eklenmeyen izinler bir sonraki adımda listede çıkmaz.',
          ]}
        />
      </Step>
      {tokenSteps(5)}
    </>
  );
  const tokenForm = (
    <View style={{ gap: t.spacing.md }}>
      <TextField
        label="Erişim anahtarı (Access Token)"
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
        label="Uygulama gizli kodu (App secret)"
        hint="Anahtarı süresiz yapmak için. Agently bu kodu saklamaz."
        value={appSecret}
        onChangeText={(v) => setAppSecret(v.trim())}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      <Button title="Bağlan" icon="key" loading={busy} disabled={!token} onPress={lookup} />
      <AppText variant="caption" color="textTertiary">
        Gizli kodu girmek istemezseniz: anahtarı Hata Ayıklayıcı'ya yapıştırıp Debug'a, sonra en alttaki Extend Access Token'a basın ve çıkan yeni anahtarı yukarıya yapıştırın.
      </AppText>
      {links([{ title: 'Hata ayıklayıcıyı aç', url: DEBUGGER_URL }])}
    </View>
  );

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
                  Instagram gönderi başına hashtag sayısını Aralık 2025'te 30'dan 5'e indirdiğini duyurdu. Sınırı aşan içerikte paylaşmadan önce uyarılırsınız; düzenlemezseniz fazlası (sondakiler) yalnızca Instagram metninden çıkarılır.
                </AppText>
              </Card>
            ) : null}
            {ig && cfg.igId ? (
              <Card style={{ gap: t.spacing.sm }}>
                <AppText variant="heading">Uygulama kapalıyken Instagram</AppText>
                {server?.on ? (
                  <>
                    <Badge label={server.ok === false ? 'Sunucu aktarımı çalışmıyor' : 'Sunucu aktarıyor'} tone={server.ok === false ? 'danger' : 'success'} />
                    <AppText variant="caption" color="textSecondary">
                      Agently sunucusu 5 dakikada bir Facebook Sayfanıza bakar. Agently'nin planladığı gönderi Facebook'ta yayınlanınca aynısını Instagram'da da yayınlar; telefon ve bilgisayar kapalı olsa da çalışır. Videolar ve hikâyeler aktarılmaz.
                    </AppText>
                    {server.ok === false && server.msg ? (
                      <AppText variant="caption" color="danger">
                        {`Son deneme: ${server.msg} Aşağıdaki "Anahtarı yenile" ile yeniden bağlayın.`}
                      </AppText>
                    ) : null}
                  </>
                ) : (
                  <>
                    <AppText variant="caption" color="textSecondary">
                      Instagram ileri tarihli paylaşımı kabul etmez. Uygulama kapalıyken de Instagram'a gitmesi için bu cihazı web'e bağlayın: Agently sunucusu Facebook'ta yayınlanan gönderiyi Instagram'a kendisi aktarır.
                    </AppText>
                    <GuideBullets items={['**Ayarlar > Web ve eşitleme**\'yi açın ve cihazı bağlayın.', 'Bağlanınca aktarım kendiliğinden kurulur; bu kartta "Sunucu aktarıyor" yazar.', '**Facebook\'ta kendiliğinden yayınla** açık olmalıdır.']} />
                    <Button title="Web ve eşitlemeyi aç" variant="secondary" icon="refresh" onPress={() => router.push('/esitleme')} />
                    {WEB ? null : (
                      <Button title={showGithub ? 'GitHub yöntemini gizle' : 'Eski yöntem: GitHub ile aktarım'} variant="ghost" size="small" onPress={() => setShowGithub((v) => !v)} />
                    )}
                    {showGithub ? (
                      <>
                        <GuideBullets
                          items={[
                            'Aşağıdaki **Aktarım anahtarını kopyala** düğmesine basın.',
                            "GitHub'da Agently deposunu açın: **Settings > Secrets and variables > Actions > New repository secret**.",
                            `Name: **${MIRROR_SECRET_NAME}**, Secret: kopyaladığınız metin. **Add secret**'e basın.`,
                            '**Actions** sekmesinde "Instagram aktarımı" görevini bir kez **Run workflow** ile deneyin.',
                          ]}
                        />
                        <Button title="Aktarım anahtarını kopyala" variant="secondary" icon="key" onPress={copyMirror} />
                        {mirrorMsg ? (
                          <AppText variant="caption" color={mirrorMsg.ok ? 'success' : 'danger'}>
                            {mirrorMsg.text}
                          </AppText>
                        ) : null}
                      </>
                    ) : null}
                  </>
                )}
              </Card>
            ) : null}
            <AppText variant="caption" color="textSecondary">
              Facebook ve Instagram aynı Meta bağlantısını kullanır; {ig ? 'Facebook ayarları Sosyal medya hesapları > Facebook ekranındadır.' : 'Instagram ayarları Sosyal medya hesapları > Instagram ekranındadır.'}
            </AppText>

            <View style={{ gap: t.spacing.sm }}>
              <Button title="Bağlantıyı kontrol et" variant="secondary" icon="refresh" loading={busy && !renewing} onPress={check} />
              {status ? (
                <AppText variant="caption" color="textSecondary" align="center">
                  {status}
                </AppText>
              ) : null}
              <Button title={renewing ? 'Yenilemekten vazgeç' : 'Anahtarı yenile (süresi dolduysa)'} variant="secondary" icon="key" onPress={() => setRenewing((v) => !v)} />
              {renewing ? (
                <Card style={{ gap: t.spacing.lg }}>
                  {renewSteps}
                  {tokenForm}
                </Card>
              ) : null}
              <Button title="Bağlantıyı kaldır" variant="ghost" onPress={disconnect} />
            </View>

            <AppText variant="caption" color="textSecondary">
              {WEB
                ? "Uygulama yalnızca hazırladığınız görseli ve metni doğrudan Meta'ya gönderir. Anahtar Agently sunucusunda şifreli tutulur."
                : "Uygulama yalnızca hazırladığınız görseli ve metni doğrudan Meta'ya gönderir. Anahtar bu cihazın güvenli deposunda tutulur; web'e bağlıysanız sunucuya da şifreli gönderilir."}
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
                  ? "Instagram, Facebook Sayfanız üzerinden bağlanır: Facebook ve Instagram tek bağlantıdır. Bağlandıktan sonra içerikleriniz Instagram'da da yayınlanır. Ücretsizdir."
                  : 'Bir kez bağlarsınız: onayladığınız içerikler Facebook Sayfanızda saatinde kendiliğinden yayınlanır. Aynı bağlantı Instagram paylaşımını da açar. Ücretsizdir.'}
              </AppText>
              <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                <Badge label="Facebook: tam otomatik" tone="success" />
                <Badge label="Instagram: otomatik" tone="info" />
              </View>
              <Checklist
                title="Başlamadan önce"
                items={[
                  'Acentenizin bir **Facebook Sayfası** olmalı ve Facebook hesabınız o Sayfanın yöneticisi olmalı.',
                  "Instagram hesabınız **işletme hesabı** olmalı ve Facebook Sayfanıza bağlı olmalı (aşağıda 1. adım).",
                  WEB ? 'Bilgisayardan yapmak en kolayı. İlk kurulum yaklaşık 15 dakika, yenileme 3 dakika sürer.' : 'Elle kurulumda bağlantılar Safari\'de açılır; Facebook\'a Safari\'de giriş yapın. Bilgisayardan yapmak daha kolaydır.',
                ]}
              />
            </Card>

            {WEB ? null : (
              <Card style={{ gap: t.spacing.md }}>
                <AppText variant="heading">Kolay kurulum (önerilen)</AppText>
                <AppText variant="caption" color="textSecondary">
                  Sayfalar uygulamanın içinde açılır; siz yalnızca giriş yapıp birkaç düğmeye basarsınız. Anahtarları uygulama kendisi alır ve uzatır. Yaklaşık 5 dakika.
                </AppText>
                <Button title="Kolay kurulumu başlat" icon="sparkle" onPress={() => router.push('/sosyal/meta-kurulum')} />
              </Card>
            )}

            {WEB ? null : (
              <Button title={manual ? 'Elle kurulumu gizle' : 'Elle kurulum'} variant="ghost" size="small" onPress={() => setManual((v) => !v)} />
            )}
            {manual ? (
              <Card style={{ gap: t.spacing.lg }}>
                <SegmentedControl
                  options={[
                    { value: 'new', label: 'İlk kez kuruyorum' },
                    { value: 'renew', label: 'Daha önce kurdum' },
                  ]}
                  value={mode}
                  onChange={(v) => setMode(v as 'new' | 'renew')}
                  accessibilityLabel="Kurulum türü"
                />
                {mode === 'renew' ? renewSteps : newSteps}
                {tokenForm}
              </Card>
            ) : null}
          </>
        )}
      </View>
  );
}
