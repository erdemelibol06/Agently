import React, { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, ListRow, Screen, SwitchRow } from '@/components';
import { getWeeklyEnabled, setWeeklyEnabled } from '@/features/notifications/weeklySummary';
import { ensureNotificationPermission } from '@/lib/notifications';
import { getProfile, type Profile } from '@/db/repositories';
import { SECTIONS, type SectionId } from '@/features/profile/sections';
import { useSetup } from '@/features/setup/SetupContext';
import { mediaUri } from '@/lib/media';
import { useTheme } from '@/theme';

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { resetSetup } = useSetup();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [weekly, setWeekly] = useState(true);

  useFocusEffect(
    useCallback(() => {
      getProfile(db).then(setProfile);
      getWeeklyEnabled(db).then(setWeekly);
    }, [db]),
  );

  // Şablon, hashtag, metin tonu ve sözlük İçerik sekmesinde; burada yalnızca acente, hesaplar ve veri.
  const agency = SECTIONS.filter((s) => s.group === 'Profil' && s.place === 'ayarlar' && s.available);
  const openSection = (section: SectionId) => router.push({ pathname: '/ayarlar/[section]', params: { section } });

  return (
    <Screen title="Ayarlar" hasTabBar>
      <View style={{ gap: t.spacing.xxl }}>
        {profile ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.lg }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: t.radius.md,
                backgroundColor: t.colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {profile.logoFile ? (
                <Image source={{ uri: mediaUri(profile.logoFile) }} style={{ width: '86%', height: '86%' }} contentFit="contain" />
              ) : (
                <Icon name="building" size={26} color={t.colors.textTertiary} />
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heading" numberOfLines={2}>
                {profile.title || 'Acente unvanı girilmedi'}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {profile.phone}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: profile.primaryColor }} />
              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: profile.secondaryColor }} />
            </View>
          </Card>
        ) : null}

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Acentem
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {agency.map((s, i) => (
              <ListRow key={s.id} icon={s.icon} title={s.title} last={i === agency.length - 1} onPress={() => openSection(s.id)} />
            ))}
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Yardım
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <ListRow icon="check" title="Durum ve sorun giderme" subtitle="Her şey yolunda mı? Sorun varsa nedeni ve tek dokunuşla çözüm" onPress={() => router.push('/durum' as never)} />
            <ListRow icon="info" title="Yardım ve sık sorulanlar" subtitle="Adım adım nasıl yapılır, sorun çıkarsa ne yapılır" onPress={() => router.push('/yardim' as never)} last />
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Hesaplar
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <ListRow icon="key" title="Yapay zekâ modelleri" subtitle="Ücretsiz modeller, anahtarlar ve aylık harcama sınırı" onPress={() => openSection('yapay-zeka')} />
            <ListRow icon="share" title="Sosyal medya hesapları" subtitle="Instagram, Facebook, X, TikTok ve LinkedIn: hesaplar ve paylaşım bağlantıları" onPress={() => router.push('/sosyal')} />
            <ListRow icon="share" title="Paylaşım tercihleri" subtitle="Hikâye, Instagram hashtag sınırı, video kurgusu" onPress={() => openSection('paylasim')} />
            <ListRow icon="calendar" title="Haftalık hikâyeler" subtitle={'Pazartesi "Mutlu haftalar", cuma "Hayırlı cumalar": yalnızca hikâye'} onPress={() => router.push('/haftalik-hikaye' as never)} last />
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Bildirimler
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <SwitchRow
              title="Haftalık özet"
              subtitle="Her pazartesi 09.00'da o haftanın planı bildirilir"
              value={weekly}
              onValueChange={async (v) => {
                setWeekly(v);
                if (v) await ensureNotificationPermission();
                await setWeeklyEnabled(db, v);
              }}
              last
            />
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Veri
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {Platform.OS === 'web' ? (
              <ListRow icon="info" title="Ana ekran ve bildirimler" subtitle="Uygulama gibi kullanın, paylaşım saatinde ve sorun olunca haber alın" onPress={() => router.push('/bildirimler' as never)} />
            ) : null}
            <ListRow icon="refresh" title="Web ve eşitleme" subtitle={Platform.OS === 'web' ? 'Telefon ekle, eşitleme, giriş ve güvenlik' : 'Telefonu web sürümüne bağlayın; veriler iki tarafta aynı olsun'} onPress={() => router.push('/esitleme')} />
            <ListRow icon="download" title="Yedekleme" subtitle={Platform.OS === 'web' ? 'Haftalık sunucu yedekleri, yedek dosyası alma ve geri yükleme' : 'Yedek alın, yeni telefonda geri yükleyin'} onPress={() => router.push('/yedekleme')} />
            <ListRow icon="refresh" title="Kaynak güncelleme" subtitle="TSB ve SEDDK belgelerindeki değişiklikler" onPress={() => openSection('kaynaklar')} last />
          </Card>
        </View>

        {__DEV__ ? (
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              Geliştirme
            </AppText>
            <Button
              title="Kurulum sihirbazını yeniden başlat"
              variant="secondary"
              onPress={() =>
                Alert.alert('Sihirbaz yeniden başlasın mı?', 'Girdiğiniz bilgiler silinmez, sihirbaz baştan açılır.', [
                  { text: 'Vazgeç', style: 'cancel' },
                  { text: 'Yeniden başlat', onPress: () => resetSetup() },
                ])
              }
            />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
