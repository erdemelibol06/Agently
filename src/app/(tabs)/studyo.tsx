import React from 'react';
import { View } from 'react-native';
import { AppText, Card, ListRow, Screen } from '@/components';
import { useTheme } from '@/theme';

export default function StudioScreen() {
  const t = useTheme();
  return (
    <Screen title="Stüdyo" subtitle="Şablonlar ve introlar" hasTabBar>
      <View style={{ gap: t.spacing.md }}>
        <Card padded={false}>
          <ListRow icon="studio" title="Şablonlar" subtitle="Kare, hikâye ve Reels yerleşimleri" disabled />
          <ListRow icon="sparkle" title="Intro" subtitle="Videolar için kısa girişler" disabled last />
        </Card>
        <AppText variant="caption" color="textSecondary">
          Bu bölümler ilerleyen geliştirme adımlarında açılacak.
        </AppText>
      </View>
    </Screen>
  );
}
