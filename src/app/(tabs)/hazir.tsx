import React from 'react';
import { EmptyState, Screen } from '@/components';

export default function ReadyScreen() {
  return (
    <Screen title="Paylaşıma Hazır" subtitle="Onayladığınız içerikler" hasTabBar>
      <EmptyState
        icon="check"
        title="Onaylanmış içerik yok"
        message="Havuzdan onayladığınız içerikler tarihi gelene kadar burada bekler; zamanı gelince bildirim alırsınız."
      />
    </Screen>
  );
}
