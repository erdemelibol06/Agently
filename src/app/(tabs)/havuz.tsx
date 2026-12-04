import React from 'react';
import { EmptyState, Screen } from '@/components';

export default function PoolScreen() {
  return (
    <Screen title="İçerik Havuzu" subtitle="Her özel gün için 3 alternatif" hasTabBar>
      <EmptyState
        icon="grid"
        title="Havuz şimdilik boş"
        message="Görsel üretimi başladığında her özel gün için üç alternatif burada seçiminizi bekleyecek."
      />
    </Screen>
  );
}
