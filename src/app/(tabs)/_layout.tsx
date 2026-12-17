import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Tabs } from 'expo-router';
import { Icon, SIDEBAR_WIDTH, useLayout, type IconName } from '@/components';
import { usePoolData } from '@/features/pool/usePoolData';
import { useTheme } from '@/theme';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Anasayfa', icon: 'home' },
  { name: 'havuz', title: 'Havuz', icon: 'grid' },
  { name: 'studyo', title: 'İçerik', icon: 'studio' },
  { name: 'ayarlar', title: 'Ayarlar', icon: 'settings' },
];

const WEB_TAB_BAR = { height: 'calc(68px + env(safe-area-inset-bottom))', paddingTop: 4, paddingBottom: 'calc(4px + env(safe-area-inset-bottom))' };

export default function TabsLayout() {
  const t = useTheme();
  // Bilgisayarda sekmeler solda menü olur.
  const { wide } = useLayout();
  // Havuz simgesinde seçim bekleyen içerik sayısı.
  const { entries } = usePoolData();
  const waiting = (entries ?? []).filter((e) => !e.post && e.items.length > 0).length;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.primary,
        tabBarInactiveTintColor: t.colors.textSecondary,
        ...(wide
          ? {
              tabBarPosition: 'left' as const,
              tabBarVariant: 'material' as const,
              tabBarLabelPosition: 'beside-icon' as const,
              tabBarStyle: {
                width: SIDEBAR_WIDTH,
                backgroundColor: t.colors.surface,
                borderRightColor: t.colors.border,
                borderRightWidth: StyleSheet.hairlineWidth,
                paddingTop: t.spacing.xl,
              },
              tabBarItemStyle: { borderRadius: t.radius.md, marginHorizontal: t.spacing.sm, marginVertical: 2 },
              tabBarActiveBackgroundColor: t.colors.infoSoft,
              tabBarLabelStyle: { fontFamily: t.fonts.semibold, fontSize: 15 },
            }
          : {
              tabBarStyle: {
                backgroundColor: t.colors.surface,
                borderTopColor: t.colors.border,
                borderTopWidth: StyleSheet.hairlineWidth,
                // Web (iPhone ana ekran uygulaması): yazılar kesilmesin, alttaki ev çizgisinin altında kalmasın.
                ...(Platform.OS === 'web' ? (WEB_TAB_BAR as object) : null),
              },
              tabBarLabelStyle: { fontFamily: t.fonts.medium, fontSize: 11, ...(Platform.OS === 'web' ? { lineHeight: 14, marginTop: 2 } : null) },
            }),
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
