import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  message: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, message, action }: EmptyStateProps) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: t.spacing.huge, paddingHorizontal: t.spacing.xl, gap: t.spacing.md }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: t.radius.xl,
          backgroundColor: t.colors.infoSoft,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: t.spacing.xs,
        }}
      >
        <Icon name={icon} size={30} color={t.colors.info} />
      </View>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText color="textSecondary" align="center" style={{ maxWidth: 300 }}>
        {message}
      </AppText>
      {action ? <View style={{ marginTop: t.spacing.sm }}>{action}</View> : null}
    </View>
  );
}
