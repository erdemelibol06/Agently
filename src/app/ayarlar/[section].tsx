import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { findSection } from '@/features/profile/sections';

export default function SettingsSectionScreen() {
  const { section: id } = useLocalSearchParams<{ section: string }>();
  const router = useRouter();
  const section = findSection(id, 'ayarlar');
  if (!section) return null;

  return (
    <>
      <Stack.Screen options={{ title: section.title }} />
      {section.render({ mode: 'settings', onDone: () => router.back() })}
    </>
  );
}
