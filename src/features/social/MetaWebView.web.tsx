import React from 'react';
import { View } from 'react-native';
import { AppText } from '@/components';
import type { MetaWebViewProps } from './MetaWebView';

/** Web önizlemesinde uygulama içi tarayıcı yoktur; yalnızca açılacak adres gösterilir. */
export function MetaWebView({ url }: MetaWebViewProps) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <AppText variant="caption" color="textSecondary" align="center">
        Uygulama içi tarayıcı (iPhone): {url}
      </AppText>
    </View>
  );
}
