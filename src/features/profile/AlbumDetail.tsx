import React, { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Dimensions, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, EmptyState, Screen } from '@/components';
import {
  addAlbumPhotos,
  deleteAlbum,
  deleteAlbumPhoto,
  getAlbumPhotos,
  getAlbums,
  renameAlbum,
  type AlbumPhoto,
} from '@/db/repositories';
import { deleteMedia, mediaUri, pickAlbumPhotos } from '@/lib/media';
import { useTheme } from '@/theme';
import { PrivacyNotice } from './PrivacyNotice';

const COLUMNS = 3;

export function AlbumDetail({ albumId }: { albumId: number }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [name, setName] = useState('');
  const [photos, setPhotos] = useState<AlbumPhoto[] | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const albums = await getAlbums(db);
    const album = albums.find((a) => a.id === albumId);
    if (!album) {
      router.back();
      return;
    }
    setName(album.name);
    setPhotos(await getAlbumPhotos(db, albumId));
  }, [db, albumId, router]);

  useEffect(() => {
    load();
  }, [load]);

  const addPhotos = async () => {
    setAdding(true);
    try {
      const res = await pickAlbumPhotos();
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Fotoğraf eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      await addAlbumPhotos(db, albumId, res.fileNames);
      await load();
    } finally {
      setAdding(false);
    }
  };

  const removePhoto = (photo: AlbumPhoto) => {
    Alert.alert('Fotoğraf kaldırılsın mı?', 'Fotoğraf albümden ve uygulamadan silinir. Telefonunuzun galerisindeki aslı silinmez.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          deleteMedia(await deleteAlbumPhoto(db, photo.id));
          load();
        },
      },
    ]);
  };

  const rename = () => {
    if (Platform.OS !== 'ios') return;
    Alert.prompt(
      'Albüm adı',
      undefined,
      async (text) => {
        const n = text?.trim();
        if (!n) return;
        await renameAlbum(db, albumId, n);
        load();
      },
      'plain-text',
      name,
    );
  };

  const confirmDelete = () => {
    Alert.alert(`"${name}" silinsin mi?`, 'Albümdeki tüm fotoğraflar uygulamadan silinir.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Albümü sil',
        style: 'destructive',
        onPress: async () => {
          const files = await deleteAlbum(db, albumId);
          files.forEach(deleteMedia);
          router.back();
        },
      },
    ]);
  };

  const openMenu = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Vazgeç', 'Yeniden adlandır', 'Albümü sil'], cancelButtonIndex: 0, destructiveButtonIndex: 2 },
        (i) => {
          if (i === 1) rename();
          if (i === 2) confirmDelete();
        },
      );
    } else {
      confirmDelete();
    }
  };

  const gap = t.spacing.xs;
  const width = Dimensions.get('window').width - t.sizes.screenPadding * 2;
  const tile = (width - gap * (COLUMNS - 1)) / COLUMNS;

  return (
    <>
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => <Button title="Düzenle" size="small" variant="ghost" onPress={openMenu} />,
        }}
      />
      <Screen
        hasNativeHeader
        footer={<Button title="Fotoğraf ekle" icon="plus" onPress={addPhotos} loading={adding} />}
      >
        <View style={{ gap: t.spacing.xl }}>
          <PrivacyNotice />
          {photos && photos.length === 0 ? (
            <EmptyState icon="image" title="Albüm boş" message="Galerinizden bir veya birden fazla fotoğraf seçerek ekleyin." />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
              {photos?.map((p) => (
                <Pressable
                  key={p.id}
                  onLongPress={() => removePhoto(p)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel="Albüm fotoğrafı"
                  accessibilityHint="Kaldırmak için basılı tutun"
                  style={{ width: tile, height: tile, borderRadius: t.radius.sm, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted }}
                >
                  <Image source={{ uri: mediaUri(p.fileName) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </Screen>
    </>
  );
}
