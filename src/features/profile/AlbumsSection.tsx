import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, TextField } from '@/components';
import { createAlbum, getAlbums, type Album } from '@/db/repositories';
import { mediaUri } from '@/lib/media';
import { useTheme } from '@/theme';
import { PrivacyNotice } from './PrivacyNotice';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

const SUGGESTIONS = ['Ofis fotoğrafları', 'Personel fotoğrafları', 'Admin fotoğrafları'];

export function AlbumsSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [name, setName] = useState('');

  const load = useCallback(() => {
    getAlbums(db).then(setAlbums);
  }, [db]);

  useFocusEffect(load);

  const add = async (albumName: string) => {
    const n = albumName.trim();
    if (!n) return;
    if (albums?.some((a) => a.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) {
      Alert.alert('Bu albüm zaten var', `"${n}" adında bir albüm bulunuyor.`);
      return;
    }
    await createAlbum(db, n);
    setName('');
    load();
  };

  if (!albums) return null;
  const remaining = SUGGESTIONS.filter((s) => !albums.some((a) => a.name === s));

  return (
    <SectionScaffold
      chrome={chrome}
      title="Fotoğraf albümleri"
      subtitle="İçerik üretirken kullanılabilecek kendi fotoğraflarınız. “Atatürk ve Milli Günler” albümüne eklediğiniz gerçek fotoğraflar 10 Kasım, 29 Ekim, 19 Mayıs gibi günlerde ilk alternatif olarak kullanılır."
      onSubmit={() => true}
    >
      <PrivacyNotice />

      {albums.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
          {albums.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => router.push({ pathname: '/album/[id]', params: { id: String(a.id) } })}
              accessibilityRole="button"
              accessibilityLabel={`${a.name}, ${a.photoCount} fotoğraf`}
              style={({ pressed }) => ({ width: '48%', opacity: pressed ? 0.85 : 1, gap: t.spacing.sm })}
            >
              <View
                style={{
                  aspectRatio: 1,
                  borderRadius: t.radius.lg,
                  backgroundColor: t.colors.surfaceMuted,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: StyleSheet.hairlineWidth * 2,
                  borderColor: t.colors.border,
                }}
              >
                {a.coverFile ? (
                  <Image source={{ uri: mediaUri(a.coverFile) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                ) : (
                  <Icon name="folder" size={30} color={t.colors.textTertiary} />
                )}
              </View>
              <View>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {a.name}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {a.photoCount} fotoğraf
                </AppText>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Card style={{ gap: t.spacing.lg }}>
        <TextField
          label="Yeni albüm"
          value={name}
          onChangeText={setName}
          placeholder="Albüm adı"
          returnKeyType="done"
          onSubmitEditing={() => add(name)}
        />
        <Button title="Albüm oluştur" icon="plus" variant="secondary" onPress={() => add(name)} disabled={!name.trim()} />
        {remaining.length > 0 ? (
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="caption" color="textSecondary">
              Hızlı ekle
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
              {remaining.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => add(s)}
                  accessibilityRole="button"
                  accessibilityLabel={`${s} albümünü ekle`}
                  style={({ pressed }) => ({
                    minHeight: 36,
                    paddingHorizontal: t.spacing.md,
                    borderRadius: t.radius.pill,
                    justifyContent: 'center',
                    backgroundColor: pressed ? t.colors.infoSoft : t.colors.surfaceMuted,
                  })}
                >
                  <AppText variant="label" color="info">
                    + {s}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </Card>
    </SectionScaffold>
  );
}
