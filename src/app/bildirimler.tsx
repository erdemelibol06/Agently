import React, { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText, Badge, Button, Card, EmptyState, Screen, SwitchRow } from '@/components';
import { Checklist, GuideBullets } from '@/features/social/GuideStep';
import { deviceName, disablePush, enablePush, isIOS, isStandalone, pushBlocker, pushState, savePushPrefs, sendTestPush, type PushState } from '@/lib/web/pwa';
import { useTheme } from '@/theme';

const WEB = Platform.OS === 'web';

/** Web: ana ekran uygulaması kurulumu ve sunucudan gelen bildirimler. */
export default function NotificationsScreen() {
  const t = useTheme();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!WEB) return;
    setState(await pushState().catch(() => null));
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!WEB) {
    return (
      <Screen title="Bildirimler" hasNativeHeader>
        <EmptyState icon="info" title="Telefon uygulamasında" message="Telefon uygulamasının bildirimleri Ayarlar > Bildirimler bölümündedir. Bu ekran web sürümü içindir." />
      </Screen>
    );
  }

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ text });
      await load();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const standalone = isStandalone();
  const ios = isIOS();
  const block = pushBlocker();

  return (
    <Screen title="Ana ekran ve bildirimler" subtitle="Agently'yi uygulama gibi kullanın, önemli anlarda haber alın" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">1. Ana ekrana ekleyin</AppText>
          {standalone ? (
            <Badge label="Agently ana ekrandan açıldı" tone="success" />
          ) : ios ? (
            <>
              <AppText variant="caption" color="textSecondary">
                Agently telefonda uygulama gibi tam ekran açılır; App Store, SideStore ya da 7 günde bir yenileme gerekmez.
              </AppText>
              <GuideBullets
                items={[
                  "Bu sayfayı iPhone'da **Safari**'de açın.",
                  'Alttaki **Paylaş** simgesine (yukarı ok çıkan kare) dokunun.',
                  'Listeyi kaydırıp **Ana Ekrana Ekle**\'ye, sonra **Ekle**\'ye dokunun.',
                  'Ana ekrandaki **Agently** simgesinden açın ve bir kez Face ID ile giriş yapın.',
                  'Sonra bu ekrana dönüp bildirimleri açın (2. adım).',
                ]}
              />
              <AppText variant="caption" color="textTertiary">
                Ana ekrandaki Agently, Safari'den ayrı açılır; bu yüzden ilk açılışta yeniden giriş istenir. Verileriniz sunucudan gelir, bir şey kaybolmaz.
              </AppText>
            </>
          ) : (
            <GuideBullets
              items={[
                'Bilgisayarda (Chrome/Edge): adres çubuğunun sağındaki **Yükle** simgesine basın.',
                'Android (Chrome): sağ üstteki **⋮** menüsünden **Ana ekrana ekle** ya da **Uygulamayı yükle**.',
                "iPhone: bu sayfayı Safari'de açın; adımlar orada görünür.",
              ]}
            />
          )}
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">2. Bu cihaza bildirim</AppText>
          {block === 'ios-install' ? (
            <AppText variant="caption" color="textSecondary">
              iPhone'da bildirimler yalnızca ana ekrana eklenmiş Agently'de çalışır. Önce 1. adımı yapın, sonra ana ekrandaki Agently'de bu ekranı açın.
            </AppText>
          ) : block === 'unsupported' ? (
            <AppText variant="caption" color="textSecondary">
              Bu tarayıcı bildirimleri desteklemiyor. iPhone'da iOS 16.4 ya da daha yeni bir sürüm gerekir.
            </AppText>
          ) : block === 'denied' ? (
            <AppText variant="caption" color="danger">
              Bildirim izni kapalı. iPhone'da: Ayarlar {'>'} Bildirimler {'>'} Agently {'>'} Bildirimlere İzin Ver. Bilgisayarda: adres çubuğundaki kilit simgesi {'>'} Bildirimler {'>'} İzin ver.
            </AppText>
          ) : (
            <>
              <Badge label={state?.registered ? 'Bu cihaza bildirim geliyor' : 'Bu cihaza bildirim gelmiyor'} tone={state?.registered ? 'success' : 'neutral'} />
              {state?.registered ? (
                <View style={{ gap: t.spacing.sm }}>
                  <Button title="Deneme bildirimi gönder" variant="secondary" icon="play" loading={busy === 'test'} onPress={() => run('test', async () => ((await sendTestPush()) > 0 ? 'Gönderildi. Birkaç saniye içinde gelmeli.' : 'Gönderilemedi. Bildirimleri kapatıp yeniden açın.'))} />
                  <Button title="Bu cihazda kapat" variant="ghost" loading={busy === 'off'} onPress={() => run('off', async () => (await disablePush(), 'Bu cihaza bildirim gönderilmeyecek.'))} />
                </View>
              ) : (
                <Button title="Bildirimleri aç" icon="check" loading={busy === 'on'} onPress={() => run('on', async () => (await enablePush(deviceName()), 'Bildirimler açıldı. Deneme bildirimiyle kontrol edebilirsiniz.'))} />
              )}
            </>
          )}
          {state && state.devices > 0 ? (
            <AppText variant="caption" color="textTertiary">
              {`Bildirim alan cihaz sayısı: ${state.devices}`}
            </AppText>
          ) : null}
          {msg ? (
            <AppText variant="caption" color={msg.error ? 'danger' : 'success'}>
              {msg.text}
            </AppText>
          ) : null}
        </Card>

        {state ? (
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              Hangi bildirimler (tüm cihazlar)
            </AppText>
            <Card padded={false} style={{ overflow: 'hidden' }}>
              <SwitchRow
                title="Paylaşım saati"
                subtitle="Planlı içeriğin saati gelince; dokununca içerik açılır"
                value={state.prefs.post}
                onValueChange={(v) => run('p', async () => setState({ ...state, prefs: await savePushPrefs({ post: v }) }))}
              />
              <SwitchRow
                title="Sorunlar"
                subtitle="Facebook bağlantısının süresi dolunca, Instagram'a aktarılamayınca, yedek alınamayınca"
                value={state.prefs.problems}
                onValueChange={(v) => run('p', async () => setState({ ...state, prefs: await savePushPrefs({ problems: v }) }))}
              />
              <SwitchRow
                title="Planlama hatırlatması"
                subtitle="Sabah 09.00'da: önümüzdeki 3 günde planlı paylaşım olmayan gün varsa"
                value={state.prefs.plan}
                onValueChange={(v) => run('p', async () => setState({ ...state, prefs: await savePushPrefs({ plan: v }) }))}
                last
              />
            </Card>
          </View>
        ) : null}

        <Checklist
          title="Bilmeniz gerekenler"
          items={[
            'Bildirimleri **sunucu** gönderir: telefon ve bilgisayar kapalıyken de saatinde gelir.',
            'Bildirim içeriği şifreli gider; Apple ve Google içeriği göremez.',
            "Eski telefon uygulamasını (Expo Go) da kullanıyorsanız onun kendi bildirimleri de gelebilir; çift gelirse orada Ayarlar > Bildirimler'den kapatın.",
          ]}
        />
      </View>
    </Screen>
  );
}
