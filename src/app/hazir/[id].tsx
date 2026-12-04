import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, Screen } from '@/components';
import { getPost, type Post } from '@/db/contentRepository';
import { mediaUri } from '@/lib/media';
import { useTheme } from '@/theme';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const [post, setPost] = useState<Post | null>(null);

  useFocusEffect(
    useCallback(() => {
      getPost(db, Number(id)).then(setPost);
    }, [db, id]),
  );

  if (!post) return null;
  return (
    <Screen title={post.name} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Image source={{ uri: mediaUri(post.fileName) }} style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.lg }} contentFit="cover" />
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="callout">{post.body || 'Metin yok.'}</AppText>
          <AppText variant="caption" color="primary">
            {post.hashtags}
          </AppText>
        </Card>
      </View>
    </Screen>
  );
}
