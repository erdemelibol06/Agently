import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, EmptyState, Icon, Screen, SegmentedControl } from '@/components';
import { historyState, listPastPosts, repairFacebookDuplicates, syncPastPosts, type PastPost } from '@/features/social/historyService';
import { getMetaConfig } from '@/features/social/metaService';
import { OnThisDayCard } from '@/features/social/OnThisDayCard';
import { mediaUri } from '@/lib/media';
import type { MetaConfig } from '@/lib/social/meta';
import { pastDate } from '@/lib/social/history';
import { useTheme } from '@/theme';

type Filter = 'all' | 'instagram' | 'facebook';

/** İçerik > Geçmiş paylaşımlar: Facebook Sayfası ve Instagram'daki eski gönderiler (görsel, metin, hashtag). */
export default function PastPostsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<PastPost[] | null>(null);
  const [dayOpen, setDayOpen] = useState(true);
  const [meta, setMeta] = useState<MetaConfig | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<'new' | 'older' | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [canOlder, setCanOlder] = useState(false);

  const load = useCallback(async () => {
    const [list, m, st] = await Promise.all([listPastPosts(db), getMetaConfig(db), historyState(db)]);
    setItems(list);
    setMeta(m);
    setCanOlder(st.canLoadOlder);
  }, [db]);

  // Eski sürümün çift indirdiği Facebook görsellerini bir kez temizler (bağlantı varsa).
  useEffect(() => {
    repairFacebookDuplicates(db)
      .then((n) => (n > 0 ? load() : undefined))
      .catch(() => {});
  }, [db, load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const sync = async (mode: 'new' | 'older') => {
    setBusy(mode);
    setMessage(null);
    setProgress(mode === 'new' ? 'Paylaşımlar alınıyor…' : 'Daha eski paylaşımlar alınıyor…');
    try {
      const r = await syncPastPosts(db, mode, (n) => setProgress(`${n} paylaşım alındı…`));
      const text = r.added > 0 ? `${r.added} paylaşım eklendi.` : mode === 'new' ? 'Yeni paylaşım yok.' : 'Daha eski paylaşım bulunamadı.';
      setMessage(r.errors.length > 0 ? { text: `${r.added > 0 ? `${text}\n` : ''}${r.errors.join('\n')}`, error: true } : { text, error: false });
      await load();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const shown = (items ?? []).filter((p) => filter === 'all' || p.platform === filter);
  const gap = t.spacing.md;
  const colW = (width - t.sizes.screenPadding * 2 - gap) / 2;

  return (
    <Screen title="Geçmiş paylaşımlar" subtitle="Facebook ve Instagram'daki eski gönderileriniz" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        {!meta?.pageId ? (
          <EmptyState
            icon="share"
            title="Facebook bağlı değil"
            message="Geçmiş paylaşımlarınızı getirmek için önce Facebook Sayfanızı (ve Instagram işletme hesabınızı) bağlayın."
            action={<Button title="Hesabı bağla" onPress={() => router.push('/sosyal')} />}
          />
        ) : (
          <>
            <Card style={{ gap: t.spacing.md }}>
              <AppText variant="callout">
                {meta.igId
                  ? `${meta.pageName} Sayfası ve @${meta.igUsername ?? ''} hesabındaki gönderiler; görselleri, metinleri ve hashtagleriyle.`
                  : `${meta.pageName} Sayfasındaki gönderiler; görselleri, metinleri ve hashtagleriyle. (Instagram işletme hesabı bağlı değil.)`}
              </AppText>
              <Button title={items && items.length > 0 ? 'Yeni paylaşımları getir' : 'Paylaşımları getir'} icon="download" loading={busy === 'new'} disabled={busy !== null} onPress={() => sync('new')} />
              {progress ? (
                <AppText variant="caption" color="textSecondary">
                  {progress}
                </AppText>
              ) : null}
              {message ? (
                <AppText variant="caption" color={message.error ? 'danger' : 'textSecondary'}>
                  {message.text}
                </AppText>
              ) : null}
              <AppText variant="caption" color="textTertiary">
                Yalnızca gönderilerin kendisi alınır; yorumlar ve kişi bilgileri alınmaz. Görseller telefona kaydedilir.
              </AppText>
            </Card>

            <OnThisDayCard open={dayOpen} onToggle={() => setDayOpen((v) => !v)} showAll={false} />
            {items && items.length > 0 ? (
              <>
                <SegmentedControl
                  options={[
                    { value: 'all', label: `Tümü (${items.length})` },
                    { value: 'instagram', label: 'Instagram' },
                    { value: 'facebook', label: 'Facebook' },
                  ]}
                  value={filter}
                  onChange={setFilter}
                  accessibilityLabel="Hesap"
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
                  {shown.map((p) => (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.platform === 'instagram' ? 'Instagram' : 'Facebook'} paylaşımı, ${pastDate(p.createdAt)}`}
                      onPress={() => router.push({ pathname: '/gecmis/[id]', params: { id: p.id } })}
                      style={({ pressed }) => ({ width: colW, opacity: pressed ? 0.85 : 1 })}
                    >
                      <View style={{ width: colW, aspectRatio: 4 / 5, borderRadius: t.radius.md, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
                        {p.files[0] ? (
                          <Image source={{ uri: mediaUri(p.files[0]) }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} contentFit="cover" />
                        ) : (
                          <AppText variant="caption" color="textSecondary" style={{ padding: t.spacing.md }} numberOfLines={6}>
                            {p.body || 'Görselsiz gönderi'}
                          </AppText>
                        )}
                        {p.isVideo ? (
                          <View style={{ position: 'absolute', right: 8, top: 8, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, padding: 6 }}>
                            <Icon name="play" size={14} color="#FFFFFF" strokeWidth={2} />
                          </View>
                        ) : p.files.length > 1 ? (
                          <View style={{ position: 'absolute', right: 8, top: 8, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
                            <AppText variant="caption" style={{ color: '#FFFFFF' }}>
                              1/{p.files.length}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: t.spacing.xs, gap: t.spacing.xs }}>
                        <AppText variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
                          {pastDate(p.createdAt, true)}
                        </AppText>
                        <Badge label={p.platform === 'instagram' ? 'Instagram' : 'Facebook'} tone={p.platform === 'instagram' ? 'warning' : 'info'} />
                      </View>
                    </Pressable>
                  ))}
                </View>
                {canOlder ? (
                  <Button title="Daha eski paylaşımları getir" variant="secondary" loading={busy === 'older'} disabled={busy !== null} onPress={() => sync('older')} />
                ) : null}
              </>
            ) : items ? (
              <EmptyState icon="image" title="Henüz paylaşım yok" message={'"Paylaşımları getir"e basın; son paylaşımlarınız buraya gelir.'} />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}
