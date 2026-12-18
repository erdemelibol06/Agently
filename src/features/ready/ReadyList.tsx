import React, { useCallback, useState } from 'react';
import { Alert, LayoutAnimation, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, Icon } from '@/components';
import { getPosts, type Post } from '@/db/contentRepository';
import { getSocialAccounts } from '@/db/repositories';
import { PLATFORMS } from '@/lib/social/platforms';
import { getMetaConfig } from '@/features/social/metaService';
import { isStoryDay } from '@/lib/weeklyStories';
import { captionOf } from '@/lib/caption';
import { countHashtags } from '@/lib/social/meta';
import { confirmShared } from '@/features/ready/confirmShared';
import { copyCaption, sharePost } from '@/features/ready/postService';
import { formatLong, relativeLabel, todayIso } from '@/lib/calendar/engine';
import { Notifications } from '@/lib/notifications';
import { MediaThumb } from '@/features/media/MediaThumb';
import { useTheme } from '@/theme';

const timeOf = (stamp: string) => stamp.slice(11, 16);
const dateOf = (stamp: string) => stamp.slice(0, 10);

/** "Bugün · 5 Aralık", "Yarın · 5 Aralık", "9 Aralık Çarşamba" */
function dayHeader(stamp: string, today: string): string {
  const d = dateOf(stamp);
  const rel = relativeLabel({ start: d, end: d }, today);
  const long = formatLong(d, false).replace(/ \d{4}$/, '');
  return rel === 'Bugün' || rel === 'Yarın' ? `${rel} · ${long}` : formatLong(d).replace(/ \d{4} /, ' ');
}

/** Otomatik paylaşım durumu (Facebook planı) kısa notu. */
function socialNote(p: Post): string {
  if (p.fbStatus === 'scheduled') return ' · Facebook planlı';
  if (p.fbStatus === 'published') return ' · Facebook yayınlandı';
  if (p.fbStatus === 'error') return ' · Facebook hatası';
  return '';
}

/** Havuz > Onaylandı: paylaşım sırası gelen içerik, sonrakiler ve paylaşılanlar. */
export function ReadyList({ onChange }: { onChange?: () => void }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [posts, setPosts] = useState<Post[] | null>(null);
  // "Paylaşılanlar" her açılışta kapalı gelir; yalnızca dokununca açılır.
  const [sharedOpen, setSharedOpen] = useState(false);
  useFocusEffect(useCallback(() => () => setSharedOpen(false), []));
  const toggleShared = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSharedOpen((v) => !v);
  };
  const [platforms, setPlatforms] = useState<string>('');
  // Instagram hashtag sınırı (Instagram bağlıysa); fazlası olan içerikte uyarı gösterilir.
  const [igMax, setIgMax] = useState<number | null>(null);
  const [metaOn, setMetaOn] = useState(false);
  const [notifOff, setNotifOff] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [p, accounts, perm, meta] = await Promise.all([getPosts(db), getSocialAccounts(db), Notifications.getPermissionsAsync(), getMetaConfig(db).catch(() => null)]);
    setPosts(p);
    setIgMax(meta?.igId ? meta.igMaxTags : null);
    setMetaOn(!!meta);
    const names = PLATFORMS.filter((pl) => accounts.some((a) => a.platform === pl.id && a.value.trim())).map((pl) => pl.label);
    setPlatforms(names.join(', '));
    setNotifOff(!perm.granted && p.some((x) => x.status === 'ready'));
    onChange?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const today = todayIso();
  /** " · 12 hashtag (Instagram en fazla 5)" */
  const tagNote = (p: Post) => {
    if (igMax === null) return '';
    const n = countHashtags(captionOf(p));
    return n > igMax ? ` · ${n} hashtag (Instagram en fazla ${igMax})` : '';
  };
  const ready = (posts ?? []).filter((p) => p.status === 'ready');
  const shared = (posts ?? []).filter((p) => p.status === 'shared').reverse();
  const next = ready[0];
  const later = ready.slice(1);

  const share = async (p: Post) => {
    // Facebook/Instagram bağlıysa içerik ekranında otomatik paylaşılır ve her platformun sonucu altında gösterilir.
    // Yalnızca hikâye içerikleri akışa paylaşılmaz: otomatik Paylaş onayı olmadan hikâye ekranı açılır.
    if (isStoryDay(p.dayId)) {
      router.push({ pathname: '/hazir/[id]', params: { id: String(p.id) } });
      return;
    }
    if (metaOn) {
      router.push({ pathname: '/hazir/[id]', params: { id: String(p.id), paylas: '1' } });
      return;
    }
    const r = await sharePost(db, p);
    if (r === 'unavailable') {
      Alert.alert('Paylaşım açılamadı', 'Metin panoya kopyalandı. Görseli içeriğin detayından kaydedip paylaşabilirsiniz.');
      return;
    }
    confirmShared(db, p, load);
  };

  const copy = async (p: Post) => {
    await copyCaption(db, p);
    setCopied(p.id);
    setTimeout(() => setCopied((c) => (c === p.id ? null : c)), 2000);
  };

  const row = (p: Post, i: number, total: number, done = false) => (
    <Pressable
      key={p.id}
      onPress={() => router.push({ pathname: '/hazir/[id]', params: { id: String(p.id) } })}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.md,
        paddingHorizontal: t.spacing.md,
        paddingVertical: t.spacing.sm + 2,
        backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
        borderBottomWidth: i === total - 1 ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: t.colors.border,
        opacity: done ? 0.7 : 1,
      })}
    >
      <MediaThumb fileName={p.fileName} kind={p.kind} thumbFile={p.thumbFile} style={{ width: 44, height: 55, borderRadius: 8, backgroundColor: t.colors.surfaceMuted }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {p.name}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {done ? (p.igStatus === 'published' ? "Paylaşıldı · Instagram'da yayınlandı" : 'Paylaşıldı') : `${dayHeader(p.scheduledAt, today)} · ${timeOf(p.scheduledAt)}${socialNote(p)}${tagNote(p)}`}
        </AppText>
      </View>
      <Icon name="chevronRight" size={18} color={t.colors.textTertiary} strokeWidth={2} />
    </Pressable>
  );

  return (
    <>
      {posts !== null && ready.length === 0 && shared.length === 0 ? (
        <EmptyState
          icon="check"
          title="Onaylanmış içerik yok"
          message="Seçim bekleyen günlerden onayladığınız içerikler tarihi gelene kadar burada bekler; zamanı gelince bildirim alırsınız."
        />
      ) : (
        <View style={{ gap: t.spacing.lg }}>
          {notifOff ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'center', backgroundColor: t.colors.warningSoft, borderRadius: t.radius.md, padding: t.spacing.md }}>
              <Icon name="info" size={22} color={t.colors.warning} />
              <AppText variant="caption" style={{ flex: 1 }}>
                Bildirim izni kapalı; paylaşım zamanında hatırlatma gelmez.
              </AppText>
              <Button title="Ayarlar" size="small" variant="secondary" onPress={() => (Platform.OS === 'web' ? router.push('/bildirimler' as never) : Linking.openSettings())} />
            </View>
          ) : null}

          {next ? (
            <View style={{ gap: t.spacing.sm }}>
              <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                {dayHeader(next.scheduledAt, today)}
              </AppText>
              <Card style={{ gap: t.spacing.md }}>
                <Pressable onPress={() => router.push({ pathname: '/hazir/[id]', params: { id: String(next.id) } })} style={{ flexDirection: 'row', gap: t.spacing.md }}>
                  <MediaThumb fileName={next.fileName} kind={next.kind} thumbFile={next.thumbFile} style={{ width: 112, height: 140, borderRadius: 12, backgroundColor: t.colors.surfaceMuted }} />
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <AppText variant="heading">{next.name}</AppText>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name="calendar" size={15} color={t.colors.textSecondary} strokeWidth={2} />
                      <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                        Bildirim {timeOf(next.scheduledAt)}
                        {socialNote(next) || (platforms ? ` · ${platforms}` : '')}
                      </AppText>
                    </View>
                    {tagNote(next) ? (
                      <AppText variant="caption" color="warning">
                        {tagNote(next).replace(/^ · /, '')}
                      </AppText>
                    ) : null}
                    <AppText variant="caption" numberOfLines={5}>
                      {next.body || 'Metin yok — detaydan ekleyebilirsiniz.'}
                    </AppText>
                  </View>
                </Pressable>
                <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
                  <Button title={copied === next.id ? 'Kopyalandı' : 'Kopyala'} variant="secondary" icon={copied === next.id ? 'check' : undefined} onPress={() => copy(next)} />
                  <Button title="Paylaş" icon="share" flex onPress={() => share(next)} />
                </View>
                <AppText variant="caption" color="textSecondary">
                  Paylaş'a basınca metin ve etiketler panoya kopyalanır. Instagram'da açıklama kutusuna basılı tutup Yapıştır'ı seçin.
                </AppText>
              </Card>
            </View>
          ) : null}

          {later.length > 0 ? (
            <View style={{ gap: t.spacing.sm }}>
              <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                Sonra
              </AppText>
              <Card padded={false} style={{ overflow: 'hidden' }}>
                {later.map((p, i) => row(p, i, later.length))}
              </Card>
            </View>
          ) : null}

          {shared.length > 0 ? (
            <View style={{ gap: t.spacing.sm }}>
              <Pressable
                onPress={toggleShared}
                accessibilityRole="button"
                accessibilityState={{ expanded: sharedOpen }}
                accessibilityLabel={`Paylaşılanlar, ${shared.length} içerik`}
                hitSlop={8}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs, paddingHorizontal: t.spacing.xs, paddingVertical: t.spacing.xs, opacity: pressed ? 0.6 : 1 })}
              >
                <AppText variant="overline" color="textSecondary" style={{ flex: 1 }}>
                  Paylaşılanlar ({shared.length})
                </AppText>
                <Icon name={sharedOpen ? 'chevronUp' : 'chevronDown'} size={18} color={t.colors.textSecondary} strokeWidth={2} />
              </Pressable>
              {sharedOpen ? (
                <Card padded={false} style={{ overflow: 'hidden' }}>
                  {shared.map((p, i) => row(p, i, shared.length, true))}
                </Card>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    </>
  );
}
