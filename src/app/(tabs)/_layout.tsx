import React from 'react';
import { StyleSheet } from 'react-native';
import { Tabs } from 'expo-router';
import { Icon, type IconName } from '@/components';
import { usePoolData } from '@/features/pool/usePoolData';
import { useTheme } from '@/theme';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Anasayfa', icon: 'home' },
  { name: 'havuz', title: 'Havuz', icon: 'grid' },
  { name: 'studyo', title: 'Stüdyo', icon: 'studio' },
  { name: 'ayarlar', title: 'Ayarlar', icon: 'settings' },
];

export default function TabsLayout() {
  const t = useTheme();
  // Havuz simgesinde seçim bekleyen içerik sayısı.
  const { entries } = usePoolData();
  const waiting = (entries ?? []).filter((e) => !e.post && e.items.length > 0).length;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.primary,
        tabBarInactiveTintColor: t.colors.textSecondary,
        tabBarStyle: {
          backgroundColor: t.colors.surface,
          borderTopColor: t.colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: { fontFamily: t.fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: t.colors.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarBadge: tab.name === 'havuz' && waiting > 0 ? (waiting > 99 ? '99+' : waiting) : undefined,
            tabBarBadgeStyle: { backgroundColor: t.colors.warning, color: '#FFFFFF', fontFamily: t.fonts.semibold, fontSize: 11 },
            tabBarAccessibilityLabel: tab.name === 'havuz' && waiting > 0 ? `Havuz, ${waiting} seçim bekliyor` : tab.title,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} color={String(color)} size={24} />,
          }}
        />
      ))}
    </Tabs>
  );
}
