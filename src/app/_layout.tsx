import React, { useState } from 'react';
import { installWeb } from '@/lib/web/installWeb';
import { StatsAutoRefresh } from '@/features/social/StatsAutoRefresh';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform } from 'react-native';
import { ActionMenuHost } from '@/components';
import { DATABASE_NAME, migrateDatabase } from '@/db/migrations';
import { LaunchOverlay } from '@/features/launch/LaunchOverlay';
import { NotificationBridge } from '@/features/notifications/NotificationBridge';
import { SyncBridge } from '@/features/sync/SyncBridge';
import { PwaBridge } from '@/features/web/PwaBridge';
import { WebBack } from '@/features/web/WebBack';
import { AppErrorBoundary } from '@/features/web/AppErrorBoundary';

/** Ekran hatası: eski sürüm parçasıysa sayfa yenilenir, değilse kaydedilip seçenek sunulur. */
export const ErrorBoundary = AppErrorBoundary;
import { PoolProvider } from '@/features/pool/PoolContext';
import { SetupProvider, useSetup } from '@/features/setup/SetupContext';
import { ExportProvider } from '@/features/templates/ExportProvider';
import { ThemeProvider, useTheme } from '@/theme';

// Web sürümü: dış bağlantılar sunucu aracısından geçer (telefonda bir şey yapmaz).
installWeb();

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const t = useTheme();
  const { ready, setupDone } = useSetup();
  // Sistem açılış ekranı, acente logolu açılış ekranı çizilmeye hazır olunca kapanır.
  const [launching, setLaunching] = useState(true);

  if (!ready) return null;

  return (
    <>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <SyncBridge />
      <PwaBridge />
      {setupDone ? <NotificationBridge /> : null}
      {setupDone ? <StatsAutoRefresh /> : null}
      {Platform.OS !== 'ios' ? <ActionMenuHost /> : null}
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: t.colors.background },
          headerTintColor: t.colors.primary,
          headerTitleStyle: { fontFamily: t.fonts.semibold, color: t.colors.text, fontSize: 17 },
          headerBackTitle: 'Geri',
          contentStyle: { backgroundColor: t.colors.background },
          animation: 'default',
          ...(Platform.OS === 'web' ? { headerLeft: () => <WebBack /> } : null),
        }}
      >
        <Stack.Protected guard={!setupDone}>
          <Stack.Screen name="setup" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={setupDone}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="ayarlar/[section]" options={{ title: '' }} />
          <Stack.Screen name="gunler" options={{ title: 'Önemli günler' }} />
          <Stack.Screen name="esitleme" options={{ title: '' }} />
          <Stack.Screen name="bildirimler" options={{ title: '' }} />
          <Stack.Screen name="durum" options={{ title: '' }} />
          <Stack.Screen name="yardim" options={{ title: '' }} />
          <Stack.Screen name="haftalik-hikaye" options={{ title: '' }} />
          <Stack.Screen name="gun/[id]" options={{ title: '' }} />
          <Stack.Screen name="gun/yeni" options={{ title: 'Özel gün ekle', presentation: 'modal' }} />
          <Stack.Screen name="disaridan-gorsel" options={{ title: '' }} />
          <Stack.Screen name="metin-duzenle" options={{ title: '', presentation: 'modal' }} />
          <Stack.Screen name="hazir/[id]" options={{ title: '' }} />
          <Stack.Screen name="havuz/[key]" options={{ title: '' }} />
          <Stack.Screen name="video" options={{ title: '' }} />
          <Stack.Screen name="video-modelleri" options={{ title: '' }} />
          <Stack.Screen name="gundem" options={{ title: '' }} />
          <Stack.Screen name="urunler/index" options={{ title: '' }} />
          <Stack.Screen name="urunler/[id]" options={{ title: '' }} />
          <Stack.Screen name="kampanya/[id]" options={{ title: '' }} />
          <Stack.Screen name="sablon-ekle" options={{ title: '' }} />
          <Stack.Screen name="urunler/duzenle" options={{ title: '' }} />
          <Stack.Screen name="sozluk/duzenle" options={{ title: '' }} />
          <Stack.Screen name="galeri/index" options={{ title: '' }} />
          <Stack.Screen name="galeri/[id]" options={{ title: '' }} />
          <Stack.Screen name="sosyal/index" options={{ title: '' }} />
          <Stack.Screen name="sosyal/[platform]" options={{ title: '' }} />
          <Stack.Screen name="reklamlar/index" options={{ title: '' }} />
          <Stack.Screen name="reklamlar/[id]" options={{ title: '' }} />
          <Stack.Screen name="reklamlar/istemler" options={{ title: '' }} />
          <Stack.Screen name="gecmis/index" options={{ title: '' }} />
          <Stack.Screen name="gecmis/[id]" options={{ title: '' }} />
          <Stack.Screen name="gecmis/paylas" options={{ title: '' }} />
          <Stack.Screen name="sosyal/meta-kurulum" options={{ title: 'Kolay kurulum' }} />
          <Stack.Screen name="icerik/[section]" options={{ title: '' }} />
          <Stack.Screen name="yedekleme" options={{ title: '' }} />
          <Stack.Screen name="toplu-hazirla" options={{ title: '' }} />
          <Stack.Screen name="takvim" options={{ title: '' }} />
          <Stack.Screen name="performans" options={{ title: '' }} />
          <Stack.Screen name="ornekler" options={{ title: '' }} />
          <Stack.Screen name="istemler/index" options={{ title: '' }} />
          <Stack.Screen name="istemler/[id]" options={{ title: '' }} />
        </Stack.Protected>
        <Stack.Screen name="ai/[provider]" options={{ title: '' }} />
        <Stack.Screen name="ai/deneme" options={{ title: '' }} />
        <Stack.Screen name="sozluk/index" options={{ title: '' }} />
        <Stack.Screen name="sozluk/[id]" options={{ title: '' }} />
      </Stack>
      {launching ? <LaunchOverlay onReady={() => SplashScreen.hideAsync().catch(() => {})} onDone={() => setLaunching(false)} /> : null}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
          <SetupProvider>
            <PoolProvider>
              <ExportProvider>
                <RootNavigator />
              </ExportProvider>
            </PoolProvider>
          </SetupProvider>
        </SQLiteProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
