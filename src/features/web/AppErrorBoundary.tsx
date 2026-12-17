import React, { useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { reportError } from '@/lib/errorLog';

const STALE = /AsyncRequireError|Loading module .* failed|ChunkLoadError|Importing a module script failed|dynamically imported module/i;

/**
 * Ekran çizilirken hata olursa: uygulama güncellendiği için eski sürümün parçası bulunamadıysa sayfa bir kez yenilenir;
 * diğer hatalar Durum ekranındaki "Son hatalar"a kaydedilir ve "Tekrar dene" / "Anasayfa" seçenekleri gösterilir.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const stale = STALE.test(String(error?.message ?? error));
  useEffect(() => {
    if (stale && Platform.OS === 'web') {
      const last = Number(sessionStorage.getItem('agently_chunk_reload') || 0);
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem('agently_chunk_reload', String(Date.now()));
        location.reload();
        return;
      }
    }
    reportError('Ekran', error);
  }, [error, stale]);

  const home = () => {
    if (Platform.OS === 'web') location.assign('/');
    else retry();
  };
  const btn = { paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center' as const };
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#F5F6F8' }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: '#0F1B2D' }}>{stale ? 'Uygulama güncellendi' : 'Bu ekran açılamadı'}</Text>
      <Text style={{ fontSize: 16, color: '#4A5568', lineHeight: 22 }}>
        {stale
          ? 'Yeni sürüm yükleniyor. Sayfa kendiliğinden yenilenmezse aşağıdan yenileyin.'
          : 'Beklenmeyen bir hata oldu ve kaydedildi (Ayarlar > Durum ve sorun giderme). Tekrar deneyebilir ya da anasayfaya dönebilirsiniz.'}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => (stale && Platform.OS === 'web' ? location.reload() : retry())} style={{ ...btn, backgroundColor: '#2B59C3' }}>
        <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '600' }}>{stale ? 'Sayfayı yenile' : 'Tekrar dene'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={home} style={{ ...btn, backgroundColor: '#E2E8F0' }}>
        <Text style={{ color: '#0F1B2D', fontSize: 16, fontWeight: '600' }}>Anasayfa</Text>
      </Pressable>
    </View>
  );
}
