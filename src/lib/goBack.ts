import { router } from 'expo-router';

/** Geri gider; geçmiş yoksa (web'de bağlantıyla açılmış sayfa) ana sayfaya döner. */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
