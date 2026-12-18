import { NotFound } from '@/components';
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { findSection } from '@/features/profile/sections';
import { goBack } from '@/lib/goBack';

export default function SettingsSectionScreen() {
  const { section: id } = useLocalSearchParams<{ section: string }>();
  const router = useRouter();
  const section = findSection(id, 'ayarlar');
  if (!section) return <NotFound message="Bu ayar bölümü bulunamadı." />;

  return (
    <>
      <Stack.Screen options={{ title: section.title }} />
      {section.render({ mode: 'settings', onDone: () => goBack() })}
    </>
  );
}
