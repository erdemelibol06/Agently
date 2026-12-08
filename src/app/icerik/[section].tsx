import { NotFound } from '@/components';
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { findSection } from '@/features/profile/sections';

/** İçerik sekmesindeki ayar formları: Şablonlar, Hashtagler, Metin tonu, Sözlük serisi. */
export default function ContentSectionScreen() {
  const { section: id } = useLocalSearchParams<{ section: string }>();
  const router = useRouter();
  const section = findSection(id, 'icerik');
  if (!section) return <NotFound message="Bu bölüm bulunamadı." />;

  return (
    <>
      <Stack.Screen options={{ title: section.title }} />
      {section.render({ mode: 'settings', onDone: () => router.back() })}
    </>
  );
}
