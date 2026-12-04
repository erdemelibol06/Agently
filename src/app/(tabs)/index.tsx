import React from 'react';
import { EmptyState, Screen } from '@/components';

export default function UpcomingScreen() {
  return (
    <Screen title="Yaklaşan Paylaşımlar" subtitle="Önümüzdeki 30 gün" hasTabBar>
      <EmptyState
        icon="calendar"
        title="Takvim hazırlanıyor"
        message="Önemli gün, hafta ve bayram listesi bir sonraki geliştirme adımında burada görünecek."
      />
    </Screen>
  );
}
