import React from 'react';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { Screen } from './Screen';

/** Eksik ya da geçersiz bağlantıyla açılan ekran (ör. eski bildirim): boş ekran ya da çökme yerine. */
export function NotFound({ message = 'Bu içerik bulunamadı. Silinmiş ya da bağlantı eksik olabilir.' }: { message?: string }) {
  const router = useRouter();
  return (
    <Screen hasNativeHeader>
      <EmptyState
        icon="info"
        title="Bulunamadı"
        message={message}
        action={<Button title="Geri dön" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      />
    </Screen>
  );
}
