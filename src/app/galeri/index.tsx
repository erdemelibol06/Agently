import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, Icon, Screen, SegmentedControl, useLayout } from '@/components';
import { deleteRejectedGalleryItems, getGalleryItems, type GalleryFilter, type GalleryItem } from '@/db/galleryRepository';
import { findOccurrence } from '@/features/calendar/occurrences';
import { addGalleryItemToDay, addUploadsToGallery, backfillGallery } from '@/features/gallery/galleryService';
import { importGalleryInbox } from '@/features/gallery/inbox';
import { MediaThumb } from '@/features/media/MediaThumb';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { deleteMedia, makeVideoThumb, pickGalleryMedia } from '@/lib/media';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

const COLUMNS = 3;

const FILTERS: { value: GalleryFilter; label: string }[] = [
  { value: 'all', label: 'Tümü' },
  { value: 'uploaded', label: 'Yüklenen' },
  { value: 'generated', label: 'Oluşturulan' },
];

/**
 * Galeri: yüklenen ve yapay zekâ/stoktan oluşturulan tüm görsel ve videolar.
 * id/start parametreleriyle açılırsa seçim modundadır: dokunulan görsel o güne eklenir.
 */
export default function GalleryScreen() {
  const { id, start } = useLocalSearchParams<{ id?: string; start?: string }>();
  const pickMode = !!id && !!start;
  const db = useSQLiteContext();
  const t = useTheme();
  const { width: layoutWidth } = useLayout();
  const router = useRouter();
  const engine = usePoolEngine();
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [items, setItems] = useState<GalleryItem[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    await backfillGallery(db).catch(() => {});
    setItems(await getGalleryItems(db, filter));
    // Sunucudan gönderilen dosyalar (ör. toplu 3D videolar) arka planda eklenir.
    importGalleryInbox(db)
      .then(async (n) => {
        if (n > 0) setItems(await getGalleryItems(db, filter));
      })
      .catch(() => {});
  }, [db, filter]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const upload = async () => {
    setAdding(true);
    try {
      const res = await pickGalleryMedia();
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Galeriye eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      const files = [];
      for (const f of res.files) files.push({ ...f, thumbFile: f.kind === 'video' ? await makeVideoThumb(f.fileName) : null });
      await addUploadsToGallery(db, files);
      if (filter === 'generated') setFilter('uploaded');
      else await load();
    } finally {
      setAdding(false);
    }
  };

  const open = async (g: GalleryItem) => {
    if (!pickMode) {
      router.push({ pathname: '/galeri/[id]', params: { id: String(g.id) } });
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const o = await findOccurrence(db, id!, start!);
      if (!o) {
        Alert.alert('Gün bulunamadı', 'Bu günün tarihi değişmiş ya da gün kapatılmış olabilir. Havuz\'dan yeniden açın.');
        return;
      }
      await addGalleryItemToDay(db, g.id, o);
      engine.touch();
      // Galeri ve "Dışarıdan görsel" ekranları kapanıp Havuz'a dönülür.
      if (router.canDismiss()) router.dismiss(2);
      else goBack();
    } finally {
      setBusy(false);
    }
  };

  const rejected = items?.filter((i) => i.note).length ?? 0;
  const clearRejected = () => {
    Alert.alert('Konuya uymayanlar silinsin mi?', `Denetimde konusuna uymadığı için Havuz'a alınmayan ${rejected} görsel Galeri'den silinir.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          deleteMedia(await deleteRejectedGalleryItems(db));
          load();
        },
      },
    ]);
  };

  const gap = t.spacing.xs;
  const width = layoutWidth - t.sizes.screenPadding * 2;
  const tile = (width - gap * (COLUMNS - 1)) / COLUMNS;

  const emptyText =
    filter === 'uploaded'
      ? 'Fotoğraflar\'dan yüklediğiniz ya da günlere eklediğiniz görsel ve videolar burada görünür.'
      : filter === 'generated'
        ? 'Yapay zekâ ya da stok fotoğraf hizmetlerinden gelen görseller burada saklanır; yeniden üretmeden başka konularda kullanabilirsiniz.'
        : 'Yüklediğiniz ve üretilen tüm görsel ve videolar burada saklanır.';

  return (
    <Screen
      title={pickMode ? 'Galeriden seç' : 'Galeri'}
      subtitle={pickMode ? 'Dokunduğunuz görsel bu günün alternatiflerine eklenir.' : 'Yüklediğiniz ve oluşturulan görseller, videolar'}
      hasNativeHeader
      footer={pickMode ? undefined : <Button title="Fotoğraflar'dan ekle" icon="plus" loading={adding} onPress={upload} />}
    >
      <View style={{ gap: t.spacing.lg }}>
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} accessibilityLabel="Galeri filtresi" />

        {!pickMode && filter !== 'uploaded' && rejected > 0 ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}>
            <Icon name="info" size={20} color={t.colors.warning} />
            <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
              {rejected} görsel ilk konusuna uymadığı için Havuz'a alınmadı; başka bir konuda kullanabilirsiniz.
            </AppText>
            <Button title="Sil" size="small" variant="ghost" onPress={clearRejected} />
          </Card>
        ) : null}

        {items === null ? (
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.xl }} />
        ) : items.length === 0 ? (
          <EmptyState icon="image" title="Galeri boş" message={emptyText} />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {items.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => open(g)}
                disabled={busy}
                accessibilityRole="imagebutton"
                accessibilityLabel={`${g.kind === 'video' ? 'Video' : 'Görsel'}${g.topic ? `: ${g.topic}` : ''}`}
                accessibilityHint={pickMode ? 'Bu güne ekler' : 'Ayrıntıları açar'}
                style={{ width: tile, height: tile * 1.25, borderRadius: t.radius.sm, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted }}
              >
                <MediaThumb fileName={g.fileName} kind={g.kind} thumbFile={g.thumbFile} style={{ width: tile, height: tile * 1.25 }} />
                <View
                  style={{
                    position: 'absolute',
                    left: 4,
                    top: 4,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 6,
                    backgroundColor: g.note ? t.colors.warning : 'rgba(0,0,0,0.5)',
                  }}
                >
                  <AppText variant="caption" style={{ color: '#FFFFFF', fontSize: 10, lineHeight: 13 }}>
                    {g.origin === 'uploaded' ? 'Yüklendi' : g.note ? 'Uymadı' : 'Oluşturuldu'}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}
