import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, ListRow, Screen, SwitchRow } from '@/components';
import { getWeeklyEnabled, setWeeklyEnabled } from '@/features/notifications/weeklySummary';
import { ensureNotificationPermission } from '@/lib/notifications';
import { getProfile, type Profile } from '@/db/repositories';
import { SECTIONS } from '@/features/profile/sections';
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

  const groups = [
    { title: 'Profil', items: SECTIONS.filter((s) => s.group === 'Profil') },
    { title: 'Üretim', items: SECTIONS.filter((s) => s.group !== 'Profil') },
  ];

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

        {groups.map((g) => (
          <View key={g.title} style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {g.title}
            </AppText>
            <Card padded={false} style={{ overflow: 'hidden' }}>
              {g.items.map((s, i) => (
                <ListRow
                  key={s.id}
                  icon={s.icon}
                  title={s.title}
                  subtitle={s.available ? undefined : 'Yakında'}
                  disabled={!s.available}
                  last={i === g.items.length - 1}
                  onPress={s.available ? () => router.push({ pathname: '/ayarlar/[section]', params: { section: s.id } }) : undefined}
                />
              ))}
            </Card>
          </View>
        ))}

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Paylaşım
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <ListRow icon="share" title="Otomatik paylaşım" subtitle="Facebook Sayfası ve Instagram işletme hesabı" onPress={() => router.push('/otomatik-paylasim')} />
            <ListRow icon="sparkle" title="Performans" subtitle="Beğeni, yorum ve erişim; en başarılı şablonlar" onPress={() => router.push('/performans')} />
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
            Takvim
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <ListRow icon="calendar" title="Önemli günler" subtitle="Günleri açın, kapatın" onPress={() => router.push('/gunler')} />
            <ListRow icon="plus" title="Özel gün ekle" onPress={() => router.push('/gun/yeni')} last />
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Veriler
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            <ListRow icon="download" title="Yedekleme" subtitle="Yedek alın, yeni telefonda geri yükleyin" onPress={() => router.push('/yedekleme')} last />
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
